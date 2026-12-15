import { Link } from "react-router-dom";
import { Download, FolderOpen, Lock, ShieldCheck, Upload } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";

const HELP_TOPICS = [
  {
    icon: Upload,
    title: "Uploading & Organizing Files",
    body: "Open My Files or My Folders and drag files directly into the upload area. Files are stored privately and never exposed via public web listings.",
  },
  {
    icon: Lock,
    title: "View Only (15-Minute Protected Window)",
    body: "Each invited recipient gets an independent 15-minute viewing window starting only when they first open the resource. Downloads are disabled and protected views display the recipient watermark.",
  },
  {
    icon: Download,
    title: "View & Download Sharing",
    body: "Authorized recipients can open Shared With Me and download original files cleanly. Links stay active until you revoke them, unless you opt to set an expiration date.",
  },
  {
    icon: FolderOpen,
    title: "Folder Sharing & Pending Invitations",
    body: "When you share a folder, newly added files inside it automatically inherit the same protection. Unregistered recipients see the invitation once they create an account and verify their email.",
  },
] as const;

export function HelpSupportPage() {
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>CloudVault Help &amp; Support</CardTitle>
          <CardDescription>
            Quick answers for uploading files, folder organization, and controlled sharing
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          {HELP_TOPICS.map((topic) => {
            const Icon = topic.icon;
            return (
              <div
                key={topic.title}
                className="rounded-xl border border-vault-border bg-porcelain-50 p-4"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-navy-900 dark:text-slate-100">
                  <Icon className="h-4 w-4 text-philpzo-burgundy dark:text-philpzo-gold" />
                  {topic.title}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-vault-body">{topic.body}</p>
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-6">
          <div className="space-y-1">
            <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-navy-900 dark:text-slate-100">
              <ShieldCheck className="h-4 w-4 text-philpzo-burgundy dark:text-philpzo-gold" />
              CloudVault — A product by PHILPZO
            </p>
            <p className="text-xs text-vault-muted">
              THINK BEYOND. CREATE BEYOND. · Founded &amp; Owned by Sujan S
            </p>
          </div>
          <div className="flex flex-wrap gap-3 text-xs font-medium text-philpzo-burgundy dark:text-[#E5A4BC]">
            <Link to="/app/files" className="hover:underline">
              Go to My Files
            </Link>
            <Link to="/app/shared-with-me" className="hover:underline">
              Open Shared With Me
            </Link>
            <Link to="/app/settings" className="hover:underline">
              Account Settings
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
