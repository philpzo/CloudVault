import { ShieldCheck } from "lucide-react";

interface ModuleNoticeBannerProps {
  showPreviewData?: boolean;
  onTogglePreviewData?: () => void;
}

export function ModuleNoticeBanner(_props: ModuleNoticeBannerProps) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-electric-100 bg-electric-50/70 px-4 py-3 text-xs text-navy-900">
      <div className="flex items-start gap-2.5">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-electric-600" />
        <div>
          <span className="font-semibold">CloudVault Local Release v1.0:</span>{" "}
          <span className="text-vault-body">
            PostgreSQL metadata, private MinIO object storage, Argon2id/JWT auth, zero-trust ACLs, revocable sharing, live analytics, audit trails, and Celery background jobs active.
          </span>
        </div>
      </div>
    </div>
  );
}
