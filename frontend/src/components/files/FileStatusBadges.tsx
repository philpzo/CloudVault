import { Badge } from "@/components/ui/Badge";

export function ProcessingStatusBadge({
  status,
  attempts = 0,
}: {
  status?: string;
  attempts?: number;
}) {
  const normalized = (status ?? "queued").toLowerCase();
  const suffix = attempts > 1 ? ` (${attempts}x)` : "";

  switch (normalized) {
    case "completed":
      return <Badge variant="success">Processed{suffix}</Badge>;
    case "processing":
      return <Badge variant="accent">Processing{suffix}</Badge>;
    case "queued":
      return <Badge variant="neutral">Queued{suffix}</Badge>;
    case "failed":
      return <Badge variant="danger">Processing Failed{suffix}</Badge>;
    case "unavailable":
      return <Badge variant="warning">Worker Offline</Badge>;
    default:
      return <Badge variant="neutral">{normalized}</Badge>;
  }
}

export function ScanStatusBadge({
  scanStatus,
  fileStatus,
}: {
  scanStatus?: string;
  fileStatus?: string;
}) {
  if (fileStatus === "quarantined" || scanStatus === "infected") {
    return <Badge variant="danger">Quarantined (Infected)</Badge>;
  }

  const normalized = (scanStatus ?? "pending").toLowerCase();
  switch (normalized) {
    case "clean":
      return <Badge variant="success">Scan Clean</Badge>;
    case "scanning":
      return <Badge variant="accent">Scanning...</Badge>;
    case "pending":
      return <Badge variant="warning">Scan Pending</Badge>;
    case "unavailable":
      return <Badge variant="warning">Scan Unavailable</Badge>;
    case "failed":
      return <Badge variant="danger">Scan Failed</Badge>;
    default:
      return <Badge variant="neutral">{normalized}</Badge>;
  }
}
