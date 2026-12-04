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
        name: /CloudVault — A Serverless, Zero-Trust Cloud File Storage and Sharing System/i,
      }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Sign In/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: /Create Account/i }).length).toBeGreaterThan(0);

    await waitFor(() => {
      expect(screen.getByText(/Backend Online/i)).toBeInTheDocument();
    });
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
      expect(screen.getByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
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
      expect(screen.getByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("link", { name: "Files" }));
    expect(screen.getByRole("heading", { name: "Files" })).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Security" }));
    expect(screen.getByRole("heading", { name: "Security" })).toBeInTheDocument();
    expect(screen.getByText("alice@example.com")).toBeInTheDocument();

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
