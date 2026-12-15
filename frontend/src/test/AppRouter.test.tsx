import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "@/routes/AppRouter";

const MOCK_USER = {
  id: "11111111-1111-1111-1111-111111111111",
  full_name: "Alice Tester",
  email: "alice@example.com",
  account_status: "active",
  created_at: "2026-12-04T08:00:00Z",
  updated_at: "2026-12-04T08:00:00Z",
  storage_quota: {
    max_storage_bytes: 5368709120,
    used_storage_bytes: 0,
    updated_at: "2026-12-04T08:00:00Z",
  },
};

function renderAtRoute(initialPath: string) {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <AppRoutes />
    </MemoryRouter>,
  );
}

describe("CloudVault Module 2 Auth, Protected Routes & UI", () => {
  beforeEach(() => {
    document.cookie = "cloudvault_csrf_token=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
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
        return {
          ok: false,
          status: 401,
          json: async () => ({
            error: { code: "HTTP_401", message: "Unauthorized" },
          }),
        };
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("renders the landing page with auth CTAs and live API status", async () => {
    renderAtRoute("/");

    expect(
      screen.getByRole("heading", {
        name: /CloudVault — Secure Cloud Storage & Controlled File Sharing/i,
      }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Sign In/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: /Get Started/i }).length).toBeGreaterThan(0);
    expect(screen.getByText(/About PHILPZO/i)).toBeInTheDocument();
    expect(screen.queryByText(/Backend Online/i)).not.toBeInTheDocument();
  });

  it("redirects unauthenticated users from protected workspace routes to /login", async () => {
    renderAtRoute("/app/files");

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: /Sign in to CloudVault/i }),
      ).toBeInTheDocument();
    });
  });

  it("validates registration client-side, surfaces server errors, and redirects to dashboard on success", async () => {
    const user = userEvent.setup();
    let attempt = 0;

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
        if (url.endsWith("/auth/register")) {
          attempt += 1;
          if (attempt === 1) {
            return {
              ok: false,
              status: 409,
              json: async () => ({
                error: {
                  code: "HTTP_409",
                  message: "An account with this email address already exists.",
                },
              }),
            };
          }
          return {
            ok: true,
            status: 201,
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
              categories: [
                { category: "documents", file_count: 0, total_bytes: 0 },
                { category: "images", file_count: 0, total_bytes: 0 },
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
            json: async () => ({ items: [] }),
          };
        }
        return {
          ok: false,
          status: 404,
          json: async () => ({ error: { code: "HTTP_404", message: "Not found" } }),
        };
      }),
    );

    renderAtRoute("/register");

    await user.type(screen.getByLabelText("Full name"), "Alice Tester");
    await user.type(screen.getByLabelText("Email address"), "alice@example.com");
    await user.type(screen.getByLabelText("Password"), "weak");
    await user.type(screen.getByLabelText("Confirm password"), "weak");
    await user.click(screen.getByRole("button", { name: /Create Account/i }));

    expect(
      screen.getByText(/Password must be at least 10 characters long\./i),
    ).toBeInTheDocument();

    await user.clear(screen.getByLabelText("Password"));
    await user.clear(screen.getByLabelText("Confirm password"));
    await user.type(screen.getByLabelText("Password"), "Vault@Strong2026!");
    await user.type(screen.getByLabelText("Confirm password"), "Vault@Strong2026!");

    await user.click(screen.getByRole("button", { name: /Create Account/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/An account with this email address already exists\./i),
      ).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Create Account/i }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Overview" })).toBeInTheDocument();
    });
    expect(screen.getAllByText("Alice Tester").length).toBeGreaterThan(0);
  });

  it("logs in, navigates protected workspace pages, and logs out back to /login", async () => {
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
        if (url.endsWith("/auth/login")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              access_token: "jwt-login-token",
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
          return {
            ok: true,
            status: 200,
            json: async () => ({ items: [] }),
          };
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
              clamav_detail: "ClamAV scanning is disabled in configuration.",
            }),
          };
        }
        if (url.includes("/activity")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              items: [],
              total: 0,
              page: 1,
              page_size: 50,
              total_pages: 1,
            }),
          };
        }
        if (url.includes("/files")) {
          if (url.endsWith("/files/activities")) {
            return {
              ok: true,
              status: 200,
              json: async () => ({ items: [] }),
            };
          }
          return {
            ok: true,
            status: 200,
            json: async () => ({
              items: [],
              total: 0,
              page: 1,
              page_size: 12,
              total_pages: 1,
            }),
          };
        }
        if (url.endsWith("/auth/logout")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ message: "Logged out successfully." }),
          };
        }
        return {
          ok: false,
          status: 401,
          json: async () => ({ error: { code: "HTTP_401", message: "Unauthorized" } }),
        };
      }),
    );

    renderAtRoute("/login");

    await user.type(screen.getByLabelText("Email address"), "alice@example.com");
    await user.type(screen.getByLabelText("Password"), "Vault@Strong2026!");
    await user.click(screen.getByRole("button", { name: /Sign In/i }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Overview" })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("link", { name: "My Files" }));
    expect(screen.getByRole("heading", { name: "My Files" })).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Security & Privacy" }));
    expect(
      screen.getByRole("heading", { name: "Security & Privacy", level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("alice@example.com").length).toBeGreaterThanOrEqual(1);

    await user.click(screen.getByRole("button", { name: /Sign out/i }));
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: /Sign in to CloudVault/i }),
      ).toBeInTheDocument();
    });
  });

  it("renders NotFoundPage for unknown routes", () => {
    renderAtRoute("/nonexistent-route");
    expect(screen.getByRole("heading", { name: /Page not found/i })).toBeInTheDocument();
  });
});
