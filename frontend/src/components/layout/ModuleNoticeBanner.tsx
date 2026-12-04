import { Info } from "lucide-react";

interface ModuleNoticeBannerProps {
  showPreviewData: boolean;
  onTogglePreviewData: () => void;
}

export function ModuleNoticeBanner({
  showPreviewData,
  onTogglePreviewData,
}: ModuleNoticeBannerProps) {
  return (
    <div className="mb-6 flex flex-col gap-3 rounded-xl border border-electric-100 bg-electric-50/70 px-4 py-3 text-xs text-navy-900 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-2.5">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-electric-600" />
        <div>
          <span className="font-semibold">Module 1 Foundation Shell:</span>{" "}
          <span className="text-vault-body">
            Backend health checks (<code className="font-mono text-[11px]">GET /api/v1/health</code>) are live. Authentication, file storage, and sharing links are not yet active.
          </span>
        </div>
      </div>
      <button
        type="button"
        onClick={onTogglePreviewData}
        className="inline-flex shrink-0 items-center justify-center rounded-lg border border-electric-200 bg-white px-3 py-1.5 text-xs font-medium text-navy-900 transition-colors hover:bg-porcelain-50"
      >
        {showPreviewData ? "Switch to Empty States" : "Inspect Sample Layout Data"}
      </button>
    </div>
  );
}
