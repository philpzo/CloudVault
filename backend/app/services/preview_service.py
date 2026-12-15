"""Server-side protected preview rendering, OOXML extraction, and watermarking."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
import io
import json
import zipfile
from xml.etree import ElementTree as ET

from fastapi import HTTPException, status
from PIL import Image, ImageDraw, ImageFont, ImageOps

from app.adapters.storage import StorageAdapter
from app.models.file_record import FileRecord

MAX_TEXT_PREVIEW_BYTES = 1 * 1024 * 1024
MAX_IMAGE_WATERMARK_BYTES = 12 * 1024 * 1024
MAX_OFFICE_PREVIEW_BYTES = 15 * 1024 * 1024

_IMAGE_MIME_TYPES = {"image/png", "image/jpeg", "image/webp"}
_VIDEO_MIME_TYPES = {"video/mp4", "video/webm"}
_TEXT_MIME_TYPES = {"text/plain", "text/csv", "application/json", "text/markdown"}
_DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
_XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
_PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation"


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


def render_watermarked_image_png(
    *,
    storage: StorageAdapter,
    record: FileRecord,
    watermark_text: str,
) -> bytes:
    """Burn a diagonal translucent recipient watermark into image bytes and output PNG."""
    raw_bytes = _read_bounded_object_bytes(
        storage, record.object_key, MAX_IMAGE_WATERMARK_BYTES
    )
    try:
        with Image.open(io.BytesIO(raw_bytes)) as src_img:
            img = ImageOps.exif_transpose(src_img).convert("RGBA")
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Unable to decode image for protected preview.",
        ) from exc

    img.thumbnail((1600, 1600), Image.Resampling.LANCZOS)
    width, height = img.size

    overlay = Image.new("RGBA", (width, height), (255, 255, 255, 0))
    draw = ImageDraw.Draw(overlay)
    font = ImageFont.load_default()

    # Create diagonal watermark tile across a square canvas so rotation fills edges.
    tile_size = max(width, height, 600)
    text_layer = Image.new("RGBA", (tile_size * 2, tile_size * 2), (255, 255, 255, 0))
    text_draw = ImageDraw.Draw(text_layer)

    step_y = max(95, height // 6)
    step_x = max(260, len(watermark_text) * 7 + 80)
    for y in range(40, tile_size * 2, step_y):
        offset = ((y // step_y) % 2) * (step_x // 2)
        for x in range(-tile_size // 2 + offset, tile_size * 2, step_x):
            text_draw.text((x + 1, y + 1), watermark_text, fill=(0, 0, 0, 75), font=font)
            text_draw.text((x, y), watermark_text, fill=(255, 255, 255, 115), font=font)

    rotated = text_layer.rotate(28, resample=Image.Resampling.BICUBIC)
    crop_left = (rotated.width - width) // 2
    crop_top = (rotated.height - height) // 2
    overlay.alpha_composite(
        rotated.crop((crop_left, crop_top, crop_left + width, crop_top + height))
    )

    combined = Image.alpha_composite(img, overlay).convert("RGB")
    out = io.BytesIO()
    combined.save(out, format="PNG", optimize=True)
    return out.getvalue()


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
                texts = [t.text or "" for t in para.findall(f".//{ns_a}t")]
                joined = "".join(texts).strip()
                if joined:
                    lines.append(joined)
            sections.append(
                {
                    "title": f"Slide {idx}",
                    "items": lines or ["(No extractable text on this slide)"],
                }
            )
    return sections or [{"title": "Presentation", "items": ["No slides found."]}]


def build_preview_descriptor(
    *,
    storage: StorageAdapter,
    record: FileRecord,
    viewer_label: str,
) -> PreviewDescriptor:
    """Build safe structured preview descriptor without leaking storage URLs."""
    watermark_text = build_watermark_text(viewer_label)
    mime = (record.mime_type or "").lower()
    ext = (record.extension or "").lower()
    size = record.actual_size_bytes or record.declared_size_bytes

    if mime in _IMAGE_MIME_TYPES:
        return PreviewDescriptor(
            kind="image",
            filename=record.original_filename,
            mime_type="image/png",
            size_bytes=size,
            watermark_text=watermark_text,
            supports_inline_stream=True,
        )

    if mime == "application/pdf" or ext == ".pdf":
        return PreviewDescriptor(
            kind="pdf",
            filename=record.original_filename,
            mime_type="application/pdf",
            size_bytes=size,
            watermark_text=watermark_text,
            supports_inline_stream=True,
        )

    if mime in _VIDEO_MIME_TYPES or ext in {".mp4", ".webm"}:
        return PreviewDescriptor(
            kind="video",
            filename=record.original_filename,
            mime_type=mime if mime in _VIDEO_MIME_TYPES else "video/mp4",
            size_bytes=size,
            watermark_text=watermark_text,
            supports_inline_stream=True,
        )

    if mime in _TEXT_MIME_TYPES or ext in {".txt", ".csv", ".json", ".md"}:
        raw_bytes = _read_bounded_object_bytes(
            storage, record.object_key, MAX_TEXT_PREVIEW_BYTES
        )
        text = raw_bytes.decode("utf-8", errors="replace")
        if mime == "application/json" or ext == ".json":
            try:
                text = json.dumps(json.loads(text), indent=2, ensure_ascii=False)
            except Exception:
                pass
        return PreviewDescriptor(
            kind="text",
            filename=record.original_filename,
            mime_type=mime or "text/plain",
            size_bytes=size,
            watermark_text=watermark_text,
            supports_inline_stream=False,
            text_content=text,
        )

    if mime == _DOCX_MIME or ext == ".docx":
        raw_bytes = _read_bounded_object_bytes(
            storage, record.object_key, MAX_OFFICE_PREVIEW_BYTES
        )
        return PreviewDescriptor(
            kind="document",
            filename=record.original_filename,
            mime_type=mime or _DOCX_MIME,
            size_bytes=size,
            watermark_text=watermark_text,
            supports_inline_stream=False,
            sections=_extract_docx_sections(raw_bytes),
        )

    if mime == _XLSX_MIME or ext == ".xlsx":
        raw_bytes = _read_bounded_object_bytes(
            storage, record.object_key, MAX_OFFICE_PREVIEW_BYTES
        )
        return PreviewDescriptor(
            kind="spreadsheet",
            filename=record.original_filename,
            mime_type=mime or _XLSX_MIME,
            size_bytes=size,
            watermark_text=watermark_text,
            supports_inline_stream=False,
            sections=_extract_xlsx_sections(raw_bytes),
        )

    if mime == _PPTX_MIME or ext == ".pptx":
        raw_bytes = _read_bounded_object_bytes(
            storage, record.object_key, MAX_OFFICE_PREVIEW_BYTES
        )
        return PreviewDescriptor(
            kind="presentation",
            filename=record.original_filename,
            mime_type=mime or _PPTX_MIME,
            size_bytes=size,
            watermark_text=watermark_text,
            supports_inline_stream=False,
            sections=_extract_pptx_sections(raw_bytes),
        )

    return PreviewDescriptor(
        kind="unsupported",
        filename=record.original_filename,
        mime_type=mime or "application/octet-stream",
        size_bytes=size,
        watermark_text=watermark_text,
        supports_inline_stream=False,
        unsupported_reason=(
            "This file format cannot be safely rendered in the protected viewer."
        ),
    )
