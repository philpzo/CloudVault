interface ModuleNoticeBannerProps {
  showPreviewData?: boolean;
  onTogglePreviewData?: () => void;
}

export function ModuleNoticeBanner(_props: ModuleNoticeBannerProps) {
  // Internal platform release notices are omitted from customer workspace views.
  return null;
}
