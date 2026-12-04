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
          <span className="font-semibold">Module 5 Active:</span>{" "}
          <span className="text-vault-body">
            Deny-by-default zero-trust authorization, permission engine, security audit logging, and private MinIO storage enforcement are active. Expiring public share links arrive in Module 6.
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
