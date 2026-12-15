"""Server-side protected preview rendering, caching, OOXML extraction, and watermarking."""

from __future__ import annotations

from collections import OrderedDict
from dataclasses import dataclass
from datetime import datetime, timezone
import io
import json
from threading import Lock
import time
import zipfile
from xml.etree import ElementTree as ET

from fastapi import HTTPException, status
from PIL import Image, ImageDraw, ImageFont, ImageOps

from app.adapters.storage import StorageAdapter
from app.models.file_record import FileRecord

MAX_TEXT_PREVIEW_BYTES = 1 * 1024 * 1024
MAX_IMAGE_WATERMARK_BYTES = 15 * 1024 * 1024
MAX_OFFICE_PREVIEW_BYTES = 15 * 1024 * 1024
PREVIEW_MAX_DIMENSION = 1280

_IMAGE_MIME_TYPES = {"image/png", "image/jpeg", "image/webp"}
_VIDEO_MIME_TYPES = {"video/mp4", "video/webm"}
_TEXT_MIME_TYPES = {"text/plain", "text/csv", "application/json", "text/markdown"}
_DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
_XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
_PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation"

_CACHE_LOCK = Lock()
_BASE_PREVIEW_CACHE: OrderedDict[str, bytes] = OrderedDict()
_WATERMARKED_PREVIEW_CACHE: OrderedDict[str, tuple[float, bytes]] = OrderedDict()
_MAX_BASE_CACHE_ITEMS = 24
_MAX_WATERMARK_CACHE_ITEMS = 32
_WATERMARK_CACHE_TTL_SECONDS = 55.0


@dataclass(slots=True)
class PreviewDescriptor:
    """Metadata and extracted non-binary preview content returned to the viewer."""

    kind: str
    filename: str
    mime_type: str
    size_bytes: int
    watermark_text: str
    supports_inline_stream: bool
    text_content: str | None = None
    sections: list[dict] | None = None
    unsupported_reason: str | None = None


def build_watermark_text(viewer_label: str, accessed_at: datetime | None = None) -> str:
    """Format recipient-specific watermark string with UTC timestamp."""
    ts = (accessed_at or datetime.now(timezone.utc)).strftime("%Y-%m-%d %H:%M UTC")
    clean_label = (viewer_label or "Authorized Recipient").strip()[:120]
    return f"CloudVault Protected | {clean_label} | {ts}"


def _read_bounded_object_bytes(
    storage: StorageAdapter,
    object_key: str,
    max_bytes: int,
) -> bytes:
    """Read object bytes safely up to max_bytes to protect backend memory."""
    buf = io.BytesIO()
    total = 0
    for chunk in storage.iter_object_chunks(object_key, chunk_size=65536):
        total += len(chunk)
        if total > max_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                detail="File is too large for inline protected preview rendering.",
            )
        buf.write(chunk)
    return buf.getvalue()


def _base_cache_key(record: FileRecord) -> str:
    stamp = record.etag or (record.updated_at.isoformat() if record.updated_at else "0")
    return f"{record.id}:{stamp}"


def _get_or_build_base_jpeg(
    *,
    storage: StorageAdapter,
    record: FileRecord,
) -> bytes:
    """Load precomputed preview or normalized <=1280px JPEG with bounded in-memory LRU cache."""
    cache_key = _base_cache_key(record)
    with _CACHE_LOCK:
        cached = _BASE_PREVIEW_CACHE.get(cache_key)
        if cached is not None:
            _BASE_PREVIEW_CACHE.move_to_end(cache_key)
            return cached

    raw_bytes: bytes | None = None
    if record.preview_object_key:
        try:
            raw_bytes = _read_bounded_object_bytes(
                storage, record.preview_object_key, MAX_IMAGE_WATERMARK_BYTES
            )
        except Exception:
            raw_bytes = None

    if raw_bytes is None:
        raw_bytes = _read_bounded_object_bytes(
            storage, record.object_key, MAX_IMAGE_WATERMARK_BYTES
        )

    try:
        with Image.open(io.BytesIO(raw_bytes)) as src_img:
            if src_img.format == "JPEG" and max(src_img.size) <= PREVIEW_MAX_DIMENSION and record.preview_object_key:
                # Already normalized fast web preview JPEG generated asynchronously by Celery
                jpeg_bytes = raw_bytes
            else:
                if src_img.format == "JPEG":
                    src_img.draft("RGB", (PREVIEW_MAX_DIMENSION, PREVIEW_MAX_DIMENSION))
                img = ImageOps.exif_transpose(src_img).convert("RGB")
                if max(img.size) > PREVIEW_MAX_DIMENSION:
                    img.thumbnail(
                        (PREVIEW_MAX_DIMENSION, PREVIEW_MAX_DIMENSION),
                        Image.Resampling.BILINEAR,
                    )
                out = io.BytesIO()
                img.save(out, format="JPEG", quality=85)
                jpeg_bytes = out.getvalue()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Unable to decode image for protected preview.",
        ) from exc

    with _CACHE_LOCK:
        _BASE_PREVIEW_CACHE[cache_key] = jpeg_bytes
        _BASE_PREVIEW_CACHE.move_to_end(cache_key)
        while len(_BASE_PREVIEW_CACHE) > _MAX_BASE_CACHE_ITEMS:
            _BASE_PREVIEW_CACHE.popitem(last=False)

    return jpeg_bytes


def render_fast_image_preview(
    *,
    storage: StorageAdapter,
    record: FileRecord,
    watermark_text: str,
    apply_watermark: bool = True,
) -> tuple[bytes, str]:
    """Render optimized JPEG preview (with lightweight recipient watermark for View Only)."""
    cache_key = _base_cache_key(record)
    if not apply_watermark:
        return _get_or_build_base_jpeg(storage=storage, record=record), "image/jpeg"

    wm_cache_key = f"{cache_key}:{watermark_text}"
    now_mono = time.monotonic()
    with _CACHE_LOCK:
        entry = _WATERMARKED_PREVIEW_CACHE.get(wm_cache_key)
        if entry is not None and (now_mono - entry[0]) < _WATERMARK_CACHE_TTL_SECONDS:
            _WATERMARKED_PREVIEW_CACHE.move_to_end(wm_cache_key)
            return entry[1], "image/jpeg"

    base_jpeg = _get_or_build_base_jpeg(storage=storage, record=record)
    with Image.open(io.BytesIO(base_jpeg)) as base_img:
        rgb_img = base_img.convert("RGBA")
        width, height = rgb_img.size

    overlay = Image.new("RGBA", (width, height), (255, 255, 255, 0))
    draw = ImageDraw.Draw(overlay)
    font = ImageFont.load_default()

    # Stamp staggered watermark grid cleanly across the frame without heavy giant-canvas rotation
    rows = 4
    cols = 2
    step_y = max(90, height // rows)
    step_x = max(240, width // cols)
    for row_idx in range(rows):
        y = int((row_idx + 0.4) * step_y)
        x_offset = (row_idx % 2) * (step_x // 3)
        for col_idx in range(cols):
            x = max(16, int(col_idx * step_x + x_offset + 24)) % max(width - 120, 40)
            draw.text((x + 1, y + 1), watermark_text, fill=(0, 0, 0, 95), font=font)
            draw.text((x, y), watermark_text, fill=(255, 255, 255, 130), font=font)

    # Bottom protection ribbon
    draw.rectangle([(0, max(0, height - 26)), (width, height)], fill=(15, 23, 42, 175))
    draw.text((12, max(4, height - 20)), watermark_text, fill=(248, 250, 252, 230), font=font)

    combined = Image.alpha_composite(rgb_img, overlay).convert("RGB")
    out = io.BytesIO()
    combined.save(out, format="JPEG", quality=82)
    result_bytes = out.getvalue()

    with _CACHE_LOCK:
        _WATERMARKED_PREVIEW_CACHE[wm_cache_key] = (now_mono, result_bytes)
        _WATERMARKED_PREVIEW_CACHE.move_to_end(wm_cache_key)
        while len(_WATERMARKED_PREVIEW_CACHE) > _MAX_WATERMARK_CACHE_ITEMS:
            _WATERMARKED_PREVIEW_CACHE.popitem(last=False)

    return result_bytes, "image/jpeg"


def render_watermarked_image_png(
    *,
    storage: StorageAdapter,
    record: FileRecord,
    watermark_text: str,
) -> bytes:
    """Backward-compatible wrapper returning fast watermarked JPEG preview bytes."""
    data, _ = render_fast_image_preview(
        storage=storage,
        record=record,
        watermark_text=watermark_text,
        apply_watermark=True,
    )
    return data


def _extract_docx_sections(raw_bytes: bytes) -> list[dict]:
    paragraphs: list[str] = []
    with zipfile.ZipFile(io.BytesIO(raw_bytes)) as archive:
        if "word/document.xml" not in archive.namelist():
            return [{"title": "Document", "items": ["Document body could not be read."]}]
        root = ET.fromstring(archive.read("word/document.xml"))
    ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
    for para in root.findall(".//w:p", ns):
        texts = [node.text for node in para.findall(".//w:t", ns) if node.text]
        line = "".join(texts).strip()
        if line:
            paragraphs.append(line)
        if len(paragraphs) >= 500:
            break
    if not paragraphs:
        paragraphs.append("(Empty document)")
    return [{"title": "Document Content", "items": paragraphs}]


def _extract_xlsx_sections(raw_bytes: bytes) -> list[dict]:
    sections: list[dict] = []
    with zipfile.ZipFile(io.BytesIO(raw_bytes)) as archive:
        shared_strings: list[str] = []
        if "xl/sharedStrings.xml" in archive.namelist():
            ss_root = ET.fromstring(archive.read("xl/sharedStrings.xml"))
            ns_main = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
            for si in ss_root.findall(f".//{ns_main}si"):
                parts = [t.text or "" for t in si.findall(f".//{ns_main}t")]
                shared_strings.append("".join(parts))

        sheet_names = sorted(
            name
            for name in archive.namelist()
            if name.startswith("xl/worksheets/sheet") and name.endswith(".xml")
        )[:10]

        ns_main = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
        for idx, sheet_path in enumerate(sheet_names, start=1):
            sheet_root = ET.fromstring(archive.read(sheet_path))
            rows: list[list[str]] = []
            for row_el in sheet_root.findall(f".//{ns_main}row")[:200]:
                row_vals: list[str] = []
                for cell in row_el.findall(f"{ns_main}c")[:30]:
                    cell_type = cell.attrib.get("t")
                    val_el = cell.find(f"{ns_main}v")
                    inline_el = cell.find(f"{ns_main}is")
                    val = ""
                    if cell_type == "s" and val_el is not None and val_el.text is not None:
                        try:
                            val = shared_strings[int(val_el.text)]
                        except (ValueError, IndexError):
                            val = val_el.text
                    elif cell_type == "inlineStr" and inline_el is not None:
                        val = "".join(
                            t.text or "" for t in inline_el.findall(f".//{ns_main}t")
                        )
                    elif val_el is not None and val_el.text is not None:
                        val = val_el.text
                    row_vals.append(val)
                if any(v.strip() for v in row_vals):
                    rows.append(row_vals)
            sections.append({"title": f"Sheet {idx}", "rows": rows})
    return sections or [{"title": "Sheet 1", "rows": []}]


def _extract_pptx_sections(raw_bytes: bytes) -> list[dict]:
    sections: list[dict] = []
    with zipfile.ZipFile(io.BytesIO(raw_bytes)) as archive:
        slide_names = sorted(
            name
            for name in archive.namelist()
            if name.startswith("ppt/slides/slide") and name.endswith(".xml")
        )[:100]
        ns_a = "{http://schemas.openxmlformats.org/drawingml/2006/main}"
        for idx, slide_path in enumerate(slide_names, start=1):
            slide_root = ET.fromstring(archive.read(slide_path))
            lines: list[str] = []
            for para in slide_root.findall(f".//{ns_a}p"):
                text = "".join(t.text or "" for t in para.findall(f".//{ns_a}t")).strip()
                if text:
                    lines.append(text)
            sections.append(
                {
                    "title": f"Slide {idx}",
                    "items": lines or ["(No text elements on this slide)"],
                }
            )
    return sections or [{"title": "Presentation", "items": ["No slides found."]}]


def build_preview_descriptor(
    *,
    storage: StorageAdapter,
    record: FileRecord,
    viewer_label: str,
) -> PreviewDescriptor:
    """Produce structured preview metadata without redundant B2 round-trips on binary streams."""
    size_bytes = (
        record.actual_size_bytes
        if record.actual_size_bytes is not None
        else record.declared_size_bytes
    )
    watermark = build_watermark_text(viewer_label)
    mime = (record.mime_type or "").lower()

    if mime in _IMAGE_MIME_TYPES:
        return PreviewDescriptor(
            kind="image",
            filename=record.original_filename,
            mime_type="image/jpeg",
            size_bytes=size_bytes,
            watermark_text=watermark,
            supports_inline_stream=True,
        )

    if mime == "application/pdf":
        return PreviewDescriptor(
            kind="pdf",
            filename=record.original_filename,
            mime_type=mime,
            size_bytes=size_bytes,
            watermark_text=watermark,
            supports_inline_stream=True,
        )

    if mime in _VIDEO_MIME_TYPES:
        return PreviewDescriptor(
            kind="video",
            filename=record.original_filename,
            mime_type=mime,
            size_bytes=size_bytes,
            watermark_text=watermark,
            supports_inline_stream=True,
        )

    if not storage.object_exists(record.object_key):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Shared object is unavailable in private storage.",
        )

    if mime in _TEXT_MIME_TYPES:
        raw_bytes = _read_bounded_object_bytes(
            storage, record.object_key, MAX_TEXT_PREVIEW_BYTES
        )
        text = raw_bytes.decode("utf-8", errors="replace")
        if mime == "application/json":
            try:
                text = json.dumps(json.loads(text), indent=2, ensure_ascii=False)
            except Exception:
                pass
        return PreviewDescriptor(
            kind="text",
            filename=record.original_filename,
            mime_type=mime,
            size_bytes=size_bytes,
            watermark_text=watermark,
            supports_inline_stream=False,
            text_content=text,
        )

    if mime == _DOCX_MIME or mime == _XLSX_MIME or mime == _PPTX_MIME:
        raw_bytes = _read_bounded_object_bytes(
            storage, record.object_key, MAX_OFFICE_PREVIEW_BYTES
        )
        try:
            if mime == _DOCX_MIME:
                return PreviewDescriptor(
                    kind="document",
                    filename=record.original_filename,
                    mime_type=mime,
                    size_bytes=size_bytes,
                    watermark_text=watermark,
                    supports_inline_stream=False,
                    sections=_extract_docx_sections(raw_bytes),
                )
            if mime == _XLSX_MIME:
                return PreviewDescriptor(
                    kind="spreadsheet",
                    filename=record.original_filename,
                    mime_type=mime,
                    size_bytes=size_bytes,
                    watermark_text=watermark,
                    supports_inline_stream=False,
                    sections=_extract_xlsx_sections(raw_bytes),
                )
            return PreviewDescriptor(
                kind="presentation",
                filename=record.original_filename,
                mime_type=mime,
                size_bytes=size_bytes,
                watermark_text=watermark,
                supports_inline_stream=False,
                sections=_extract_pptx_sections(raw_bytes),
            )
        except zipfile.BadZipFile:
            pass

    return PreviewDescriptor(
        kind="unsupported",
        filename=record.original_filename,
        mime_type=mime,
        size_bytes=size_bytes,
        watermark_text=watermark,
        supports_inline_stream=False,
        unsupported_reason=(
            f"Protected in-browser preview is not available for '{record.extension}' files. "
            "If View Only is active, downloads remain disabled."
        ),
    )
