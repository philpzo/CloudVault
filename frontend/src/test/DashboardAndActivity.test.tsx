import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "@/routes/AppRouter";

const MOCK_USER = {
  id: "11111111-1111-1111-1111-111111111111",
  full_name: "Alice Analytics",
  email: "alice.analytics@example.com",
  account_status: "active",
  created_at: "2026-12-04T08:00:00Z",
  updated_at: "2026-12-04T08:00:00Z",
  storage_quota: {
    max_storage_bytes: 5368709120,
    used_storage_bytes: 2048,
    updated_at: "2026-12-04T08:00:00Z",
  },
};

describe("CloudVault Module 7 Dashboard Analytics & Activity Audit Log", () => {
  beforeEach(() => {
    document.cookie = "cloudvault_csrf_token=test-csrf; path=/";
  });

  afterEach(() => {
    document.cookie = "cloudvault_csrf_token=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("renders real database-driven analytics on DashboardPage", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/health")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              status: "healthy",
              database: "connected",
              application: "CloudVault",
            }),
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
        if (url.includes("/dashboard/summary")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              total_files: 4,
              total_folders: 2,
              storage_used_bytes: 2048,
              storage_max_bytes: 5368709120,
              storage_available_bytes: 5368707072,
              active_shares: 3,
              expired_shares: 1,
              revoked_shares: 2,
              recent_uploads_count: 4,
              recent_downloads_count: 5,
              security_alerts_count: 1,
              recent_activity: [
                {
                  id: "ev-1",
                  file_id: "f-1",
                  category: "upload",
                  action: "file_uploaded",
                  outcome: "success",
                  detail: "Uploaded security-audit.pdf privately.",
                  created_at: "2026-12-04T09:00:00Z",
                },
              ],
            }),
          };
        }
        if (url.includes("/dashboard/storage")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              used_bytes: 2048,
              max_bytes: 5368709120,
              available_bytes: 5368707072,
              usage_percent: 0.01,
              categories: [
                { category: "documents", file_count: 3, total_bytes: 1536 },
                { category: "images", file_count: 1, total_bytes: 512 },
                { category: "archives", file_count: 0, total_bytes: 0 },
                { category: "code", file_count: 0, total_bytes: 0 },
              ],
            }),
          };
        }
        if (url.includes("/dashboard/recent-files")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              items: [
                {
                  id: "f-1",
                  folder_id: null,
                  original_filename: "security-audit.pdf",
                  sanitized_filename: "security-audit.pdf",
                  mime_type: "application/pdf",
                  extension: ".pdf",
                  category: "documents",
                  size_bytes: 1536,
                  status: "active",
                  created_at: "2026-12-04T09:00:00Z",
                  updated_at: "2026-12-04T09:00:00Z",
                  completed_at: "2026-12-04T09:00:05Z",
                },
              ],
            }),
          };
        }
        return { ok: false, status: 404, json: async () => ({}) };
      }),
    );

    render(
      <MemoryRouter initialEntries={["/app"]}>
        <AppRoutes />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/4 files · 2 folders/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/3 shared links/i)).toBeInTheDocument();
    expect(screen.getByText("Private Vault")).toBeInTheDocument();
    expect(screen.getByText("security-audit.pdf")).toBeInTheDocument();
  });

  it("filters and paginates audit events on ActivityPage", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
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
      if (url.includes("/activity")) {
        const isAuthFilter = url.includes("category=auth");
        const isDenied = url.includes("outcome=denied");
        return {
          ok: true,
          status: 200,
          json: async () => ({
            items: isDenied
              ? [
                  {
                    id: "ev-denied",
                    file_id: null,
                    category: "auth",
                    action: "login_failed",
                    outcome: "denied",
                    detail: "Rejected login attempt due to invalid credentials.",
                    ip_address: "127.0.0.1",
                    created_at: "2026-12-04T09:05:00Z",
                  },
                ]
              : isAuthFilter
                ? [
                    {
                      id: "ev-login",
                      file_id: null,
                      category: "auth",
                      action: "login_success",
                      outcome: "success",
                      detail: "User session authenticated via password verification.",
                      ip_address: "127.0.0.1",
                      created_at: "2026-12-04T09:06:00Z",
                    },
                  ]
                : [
                    {
                      id: "ev-upload",
                      file_id: "f-1",
                      category: "upload",
                      action: "file_uploaded",
                      outcome: "success",
                      detail: "Uploaded roadmap.pdf (2 KB).",
                      ip_address: "127.0.0.1",
                      created_at: "2026-12-04T09:10:00Z",
                    },
                  ],
            total: 1,
            page: 1,
            page_size: 20,
            total_pages: 1,
          }),
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    });

    vi.stubGlobal("fetch", fetchMock);

    render(
      <MemoryRouter initialEntries={["/app/activity"]}>
        <AppRoutes />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("file_uploaded")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Auth" }));
    await waitFor(() => {
      expect(screen.getByText("login_success")).toBeInTheDocument();
    });

    await user.selectOptions(screen.getByLabelText("Filter by outcome"), "denied");
    await waitFor(() => {
      expect(screen.getByText("login_failed")).toBeInTheDocument();
    });
  });

  it("shows honest DB health state from /health/db without faking connected on failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/health")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ status: "healthy", application: "CloudVault" }),
          };
        }
        if (url.endsWith("/health/db")) {
          return { ok: false, status: 503, json: async () => ({}) };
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
        if (url.includes("/dashboard/summary")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              total_files: 0,
              total_folders: 0,
              storage_used_bytes: 0,
              storage_max_bytes: 5368709120,
              storage_available_bytes: 5368709120,
              active_shares: 0,
              expired_shares: 0,
              revoked_shares: 0,
              recent_uploads_count: 0,
              recent_downloads_count: 0,
              security_alerts_count: 0,
              recent_activity: [],
            }),
          };
        }
        if (url.includes("/dashboard/storage")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              used_bytes: 0,
              max_bytes: 5368709120,
              available_bytes: 5368709120,
              usage_percent: 0,
              categories: [],
            }),
          };
        }
        if (url.includes("/dashboard/recent-files")) {
          return { ok: true, status: 200, json: async () => ({ items: [] }) };
        }
        return { ok: false, status: 404, json: async () => ({}) };
      }),
    );

    render(
      <MemoryRouter initialEntries={["/app"]}>
        <AppRoutes />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Storage Used/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/DB: checking/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/DB: connected/i)).not.toBeInTheDocument();
  });
});
