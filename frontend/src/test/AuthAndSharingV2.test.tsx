import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CreateShareDialog } from "@/components/sharing/CreateShareDialog";
import { ProtectedViewer } from "@/components/sharing/ProtectedViewer";
import { AppRoutes } from "@/routes/AppRouter";

function renderRoute(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );
}

describe("CloudVault Auth v2 & Sharing v2 UI", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/auth/providers")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ google_enabled: true, smtp_enabled: false }),
          };
        }
        return {
          ok: false,
          status: 401,
          json: async () => ({ error: { code: "HTTP_401", message: "Unauthorized" } }),
        };
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("shows Continue with Google and Forgot password on login page", async () => {
    renderRoute("/login");
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Continue with Google/i })).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: /Forgot password\?/i })).toHaveAttribute(
      "href",
      "/forgot-password",
    );
  });

  it("renders View Only ProtectedViewer without download button and shows expiry state", () => {
    render(
      <ProtectedViewer
        preview={{
          kind: "text",
          filename: "secret.txt",
          mime_type: "text/plain",
          size_bytes: 120,
          permission_mode: "view_only",
          watermark_text: "CloudVault Protected • reader@example.com • 2026-12-15T14:00Z",
          supports_inline_stream: false,
          first_opened_at: "2026-12-15T14:00:00Z",
          view_expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
          remaining_seconds: 600,
          text_content: "Zero-trust preview line",
          sections: null,
          unsupported_reason: null,
        }}
        mediaObjectUrl={null}
        isLoading={false}
        errorMessage={null}
        allowDownload={false}
        onClose={() => undefined}
      />,
    );

    expect(screen.getByText("secret.txt")).toBeInTheDocument();
    expect(screen.getByText("Zero-trust preview line")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Download Original/i })).not.toBeInTheDocument();

    render(
      <ProtectedViewer
        preview={null}
        mediaObjectUrl={null}
        isLoading={false}
        errorMessage="This viewing session has expired."
        allowDownload={false}
        onClose={() => undefined}
      />,
    );
    expect(screen.getByText(/This viewing session has expired\./i)).toBeInTheDocument();
  });

  it("enforces clean sharing expiry behavior in CreateShareDialog", async () => {
    const user = userEvent.setup();
    render(
      <CreateShareDialog
        open
        accessToken="jwt"
        initialFile={{
          id: "f-1",
          folder_id: null,
          original_filename: "poster.png",
          sanitized_filename: "poster.png",
          mime_type: "image/png",
          extension: ".png",
          category: "images",
          size_bytes: 1024,
          status: "active",
          created_at: "2026-12-15T08:00:00Z",
          updated_at: "2026-12-15T08:00:00Z",
          completed_at: "2026-12-15T08:00:00Z",
        }}
        onClose={() => undefined}
        onShareCreated={() => undefined}
      />,
    );

    expect(screen.getByLabelText(/Recipient Email Address/i)).toBeRequired();
    expect(screen.getByText(/active until revoked/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /View Only \(15-Min Session\)/i }));
    expect(
      screen.getByText(/15 minutes per recipient starting when they first open/i),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/Optional expiration duration/i)).not.toBeInTheDocument();
  });
});
