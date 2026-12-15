import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "@/routes/AppRouter";

const MOCK_USER = {
  id: "11111111-1111-1111-1111-111111111111",
  full_name: "Alice Manager",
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

describe("CloudVault Module 4 File Manager & Folders", () => {
  beforeEach(() => {
    document.cookie = "cloudvault_csrf_token=test-csrf; path=/";
  });

  afterEach(() => {
    document.cookie = "cloudvault_csrf_token=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("supports file rename, download, and delete confirmation on FilesPage", async () => {
    const user = userEvent.setup();
    let files = [
      {
        id: "f1",
        folder_id: null,
        original_filename: "quarterly.pdf",
        sanitized_filename: "quarterly.pdf",
        mime_type: "application/pdf",
        extension: ".pdf",
        category: "documents" as const,
        size_bytes: 1024,
        status: "active",
        created_at: "2026-12-04T09:00:00Z",
        updated_at: "2026-12-04T09:00:00Z",
        completed_at: "2026-12-04T09:00:01Z",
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
        if (url.endsWith("/auth/me")) {
          return { ok: true, status: 200, json: async () => MOCK_USER };
        }
        if (url.includes("/files/f1") && method === "PATCH") {
          files = [{ ...files[0], original_filename: "q4-final.pdf" }];
          return { ok: true, status: 200, json: async () => files[0] };
        }
        if (url.includes("/files/f1") && method === "DELETE") {
          files = [];
          return {
            ok: true,
            status: 200,
            json: async () => ({ file_id: "f1", status: "deleted", message: "Deleted" }),
          };
        }
        if (url.includes("/files")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              items: files,
              total: files.length,
              page: 1,
              page_size: 12,
              total_pages: 1,
            }),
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
      <MemoryRouter initialEntries={["/app/files"]}>
        <AppRoutes />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("quarterly.pdf")).toBeInTheDocument();
    });

    await user.click(screen.getByLabelText("Actions for quarterly.pdf"));
    await user.click(screen.getByRole("menuitem", { name: /Rename/i }));
    const input = screen.getByLabelText("New filename");
    await user.clear(input);
    await user.type(input, "q4-final.pdf");
    await user.click(screen.getByRole("button", { name: /Save Name/i }));

    await waitFor(() => {
      expect(screen.getByText("q4-final.pdf")).toBeInTheDocument();
    });

    await user.click(screen.getByLabelText("Actions for q4-final.pdf"));
    await user.click(screen.getByRole("menuitem", { name: /Delete/i }));
    await user.click(screen.getByRole("button", { name: /Delete Permanently/i }));

    await waitFor(() => {
      expect(screen.getByText(/Your private vault is empty/i)).toBeInTheDocument();
    });
  });

  it("creates folders and navigates breadcrumbs on FoldersPage", async () => {
    const user = userEvent.setup();
    const folders = [
      {
        id: "dir-1",
        parent_id: null,
        name: "Engineering",
        subfolder_count: 0,
        file_count: 0,
        created_at: "2026-12-04T09:00:00Z",
        updated_at: "2026-12-04T09:00:00Z",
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
        if (url.endsWith("/folders") && method === "POST") {
          const created = {
            id: "dir-2",
            parent_id: null,
            name: "Security",
            subfolder_count: 0,
            file_count: 0,
            created_at: "2026-12-04T09:05:00Z",
            updated_at: "2026-12-04T09:05:00Z",
          };
          folders.push(created);
          return { ok: true, status: 201, json: async () => created };
        }
        if (url.endsWith("/folders/dir-1")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              folder: folders[0],
              breadcrumbs: [{ id: "dir-1", name: "Engineering" }],
              subfolders: [],
              files: [],
            }),
          };
        }
        if (url.includes("/folders")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ items: folders, total: folders.length }),
          };
        }
        if (url.includes("/files")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              items: [],
              total: 0,
              page: 1,
              page_size: 100,
              total_pages: 1,
            }),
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
      <MemoryRouter initialEntries={["/app/folders"]}>
        <AppRoutes />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Engineering")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /New Folder/i }));
    await user.type(screen.getByLabelText("Folder name"), "Security");
    await user.click(screen.getByRole("button", { name: /^Create Folder$/i }));

    await waitFor(() => {
      expect(within(screen.getByRole("main")).getByText("Security")).toBeInTheDocument();
    });

    await user.click(screen.getByText("Engineering"));
    await waitFor(() => {
      expect(screen.getByText(/This folder is empty/i)).toBeInTheDocument();
    });
  });

  it("navigates from global TopNav search to FilesPage filtered results", async () => {
    const user = userEvent.setup();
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
          return {
            ok: true,
            status: 200,
            json: async () => ({ status: "healthy", database: "connected" }),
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
              total_files: 1,
              total_folders: 0,
              storage_used_bytes: 1024,
              storage_max_bytes: 5368709120,
              storage_available_bytes: 5368708096,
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
              used_bytes: 1024,
              max_bytes: 5368709120,
              available_bytes: 5368708096,
              usage_percent: 0,
              categories: [],
            }),
          };
        }
        if (url.includes("/dashboard/recent-files")) {
          return { ok: true, status: 200, json: async () => ({ items: [] }) };
        }
        if (url.endsWith("/jobs/worker-status")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              celery_broker_configured: false,
              celery_worker_online: false,
              celery_workers: [],
              clamav_enabled: false,
              clamav_installed: false,
              clamav_reachable: false,
              clamav_mode: "none",
              clamav_detail: "Disabled",
            }),
          };
        }
        if (url.includes("/files")) {
          const hasSearch = url.includes("search=contract");
          return {
            ok: true,
            status: 200,
            json: async () => ({
              items: hasSearch
                ? [
                    {
                      id: "f-match",
                      folder_id: null,
                      original_filename: "contract-v2.pdf",
                      sanitized_filename: "contract-v2.pdf",
                      mime_type: "application/pdf",
                      extension: ".pdf",
                      category: "documents",
                      size_bytes: 1024,
                      status: "active",
                      processing_status: "completed",
                      scan_status: "unavailable",
                      created_at: "2026-12-04T09:00:00Z",
                      updated_at: "2026-12-04T09:00:00Z",
                      completed_at: "2026-12-04T09:00:00Z",
                    },
                  ]
                : [],
              total: hasSearch ? 1 : 0,
              page: 1,
              page_size: 12,
              total_pages: 1,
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
      expect(screen.getByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    });

    const globalSearch = screen.getByLabelText("Global file search");
    await user.type(globalSearch, "contract{Enter}");

    await waitFor(() => {
      expect(screen.getByText("contract-v2.pdf")).toBeInTheDocument();
    });
  });
});
