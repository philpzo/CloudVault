import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ScreenTypeSelector } from "@/components/common/ScreenTypeSelector";
import { TopNav } from "@/components/layout/TopNav";
import {
  SCREEN_TYPE_STORAGE_KEY,
  ThemeProvider,
} from "@/context/ThemeContext";
import { AppRoutes } from "@/routes/AppRouter";

function mockMatchMedia(initialDark: boolean) {
  let matches = initialDark;
  const listeners = new Set<(event: MediaQueryListEvent) => void>();

  const mql = {
    get matches() {
      return matches;
    },
    media: "(prefers-color-scheme: dark)",
    onchange: null,
    addEventListener: (_event: string, cb: (event: MediaQueryListEvent) => void) => {
      listeners.add(cb);
    },
    removeEventListener: (_event: string, cb: (event: MediaQueryListEvent) => void) => {
      listeners.delete(cb);
    },
    addListener: (cb: (event: MediaQueryListEvent) => void) => {
      listeners.add(cb);
    },
    removeListener: (cb: (event: MediaQueryListEvent) => void) => {
      listeners.delete(cb);
    },
    dispatchEvent: () => true,
  };

  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => mql),
  );

  return {
    setDark(next: boolean) {
      matches = next;
      const evt = { matches: next } as MediaQueryListEvent;
      for (const listener of listeners) {
        listener(evt);
      }
    },
  };
}

function installMemoryStorage(): Record<string, string> {
  const store: Record<string, string> = {};
  const storageMock: Storage = {
    get length() {
      return Object.keys(store).length;
    },
    clear: () => {
      for (const k of Object.keys(store)) delete store[k];
    },
    getItem: (key: string) => (key in store ? store[key] : null),
    key: (index: number) => Object.keys(store)[index] ?? null,
    removeItem: (key: string) => {
      delete store[key];
    },
    setItem: (key: string, value: string) => {
      store[key] = String(value);
    },
  };
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: storageMock,
  });
  return store;
}

describe("CloudVault Screen Type (Light / Dark / System Default) & Mobile Navigation", () => {
  beforeEach(() => {
    installMemoryStorage();
    document.documentElement.classList.remove("dark");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 401,
        json: async () => ({ error: { code: "HTTP_401", message: "Unauthorized" } }),
      })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.documentElement.classList.remove("dark");
  });

  it("supports Light, Dark, and System Default screen types and persists selection", async () => {
    const media = mockMatchMedia(true);
    const user = userEvent.setup();

    render(
      <ThemeProvider>
        <ScreenTypeSelector variant="cards" />
      </ThemeProvider>,
    );

    // Defaults to System Default -> follows mocked OS dark mode
    const systemRadio = screen.getByRole("radio", { name: /System Default/i });
    expect(systemRadio).toHaveAttribute("aria-checked", "true");
    expect(document.documentElement.classList.contains("dark")).toBe(true);

    // Switch to Light
    await user.click(screen.getByRole("radio", { name: /Light/i }));
    expect(window.localStorage.getItem(SCREEN_TYPE_STORAGE_KEY)).toBe("light");
    expect(document.documentElement.classList.contains("dark")).toBe(false);

    // Switch to Dark
    await user.click(screen.getByRole("radio", { name: /Dark/i }));
    expect(window.localStorage.getItem(SCREEN_TYPE_STORAGE_KEY)).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);

    // Switch back to System Default and react to live OS theme change
    await user.click(systemRadio);
    expect(window.localStorage.getItem(SCREEN_TYPE_STORAGE_KEY)).toBe("system");
    expect(document.documentElement.classList.contains("dark")).toBe(true);

    act(() => {
      media.setDark(false);
    });
    await waitFor(() => {
      expect(document.documentElement.classList.contains("dark")).toBe(false);
    });
  });

  it("opens the landing mobile navigation menu with screen type controls", async () => {
    mockMatchMedia(false);
    const user = userEvent.setup();

    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={["/"]}>
          <AppRoutes />
        </MemoryRouter>
      </ThemeProvider>,
    );

    const mobileToggle = screen.getByRole("button", { name: /Open navigation menu/i });
    await user.click(mobileToggle);

    expect(screen.getByRole("navigation", { name: /Mobile navigation/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Dark$/i }));
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });

  it("toggles and submits mobile file search inside TopNav", async () => {
    mockMatchMedia(false);
    const user = userEvent.setup();
    const onSearch = vi.fn();

    render(
      <ThemeProvider>
        <TopNav
          pageTitle="My Files"
          pageSubtitle="Private files"
          user={{
            id: "u1",
            full_name: "Sujan S",
            email: "sujan@example.com",
            account_status: "active",
            created_at: "2026-12-01T00:00:00Z",
            updated_at: "2026-12-01T00:00:00Z",
            storage_quota: {
              max_storage_bytes: 5368709120,
              used_storage_bytes: 0,
              updated_at: "2026-12-01T00:00:00Z",
            },
          }}
          onOpenMobileMenu={() => undefined}
          onOpenProfileModal={() => undefined}
          onGlobalSearch={onSearch}
          onLogout={() => undefined}
        />
      </ThemeProvider>,
    );

    await user.click(screen.getByRole("button", { name: /^Search files$/i }));
    const mobileInput = screen.getByLabelText("Mobile file search");
    await user.type(mobileInput, "proposal");
    await user.click(screen.getByRole("button", { name: /^Go$/i }));

    expect(onSearch).toHaveBeenCalledWith("proposal");
  });
});
