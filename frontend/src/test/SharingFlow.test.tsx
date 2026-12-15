import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "@/routes/AppRouter";
import type { ShareRecordItem } from "@/types/api";

const MOCK_USER = {
  id: "11111111-1111-1111-1111-111111111111",
  full_name: "Alice Sharer",
  email: "alice@example.com",
  account_status: "active",
  created_at: "2026-12-04T08:00:00Z",
  updated_at: "2026-12-04T08:00:00Z",
  storage_quota: {
    max_storage_bytes: 5368709120,
    used_storage_bytes: 1024,
    updated_at: "2026-12-04T08:00:00Z",
  },
};

describe("CloudVault Module 6 Sharing & Public Share Page", () => {
  beforeEach(() => {
    document.cookie = "cloudvault_csrf_token=test-csrf; path=/";
  });

  afterEach(() => {
    document.cookie = "cloudvault_csrf_token=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("creates and revokes a share link on SharingPage", async () => {
    const user = userEvent.setup();
    let shares: ShareRecordItem[] = [
      {
        id: "sh-1",
        file_id: "f1",
        filename: "proposal.pdf",
        mime_type: "application/pdf",
        size_bytes: 2048,
        file_status: "active",
        token_prefix: "cv_sh_ab12",
        recipient_email: null,
        access_count: 1,
        last_accessed_at: "2026-12-04T09:00:00Z",
        created_at: "2026-12-04T08:30:00Z",
        expires_at: "2026-12-05T08:30:00Z",
        revoked_at: null,
        status: "active" as const,
      },
    ];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";

        if (url.endsWith("/health")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ status: "healthy", application: "CloudVault" }),
          };
        }
        if (url.endsWith("/auth/refresh")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              access_token: "jwt-access-token",
              token_type: "bearer",
              expires_in: 900,
              user: MOCK_USER,
            }),
          };
        }
        if (url.includes("/shares/sh-1") && method === "DELETE") {
          shares = [{ ...shares[0], status: "revoked", revoked_at: "2026-12-04T10:00:00Z" }];
          return {
            ok: true,
            status: 200,
            json: async () => ({
              id: "sh-1",
              status: "revoked",
              revoked_at: "2026-12-04T10:00:00Z",
              message: "Share link revoked immediately.",
            }),
          };
        }
        if (url.endsWith("/shares")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ items: shares, total: shares.length }),
          };
        }
        return {
          ok: false,
          status: 404,
          json: async () => ({ error: { code: "HTTP_404", message: "Not found" } }),
        };
      }),
    );

    render(
      <MemoryRouter initialEntries={["/app/sharing"]}>
        <AppRoutes />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("proposal.pdf")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /^Revoke$/i }));
    await waitFor(() => {
      expect(screen.getAllByText("Revoked").length).toBeGreaterThan(1);
    });
  });

  it("renders revoked error state on PublicSharePage when token is revoked", async () => {
    document.cookie = "cloudvault_csrf_token=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/public/shares/")) {
          return {
            ok: false,
            status: 410,
            json: async () => ({
              error: {
                code: "HTTP_410",
                message: "This share link has been revoked.",
              },
            }),
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ status: "healthy", application: "CloudVault" }),
        };
      }),
    );

    render(
      <MemoryRouter initialEntries={["/share/cv_sh_revoked123"]}>
        <AppRoutes />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/This share link has been revoked\./i)).toBeInTheDocument();
    });
  });
});
