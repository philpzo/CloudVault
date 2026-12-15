import { Link } from "react-router-dom";
import { ArrowLeft, ShieldQuestion } from "lucide-react";
import { Button } from "@/components/ui/Button";

export function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-porcelain-50 px-4 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-vault-border bg-white text-navy-900 shadow-subtle dark:bg-slate-900 dark:text-slate-100">
        <ShieldQuestion className="h-6 w-6 text-electric-600 dark:text-blue-400" />
      </div>
      <h1 className="mt-5 text-2xl font-bold text-navy-900 dark:text-slate-100">Page not found</h1>
      <p className="mt-2 max-w-md text-sm text-vault-muted">
        The requested CloudVault route does not exist. Return to the landing page or workspace dashboard.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link to="/">
          <Button variant="outline">
            <ArrowLeft className="h-4 w-4" />
            Landing Page
          </Button>
        </Link>
        <Link to="/app">
          <Button variant="primary">Open Dashboard</Button>
        </Link>
      </div>
    </div>
  );
}
