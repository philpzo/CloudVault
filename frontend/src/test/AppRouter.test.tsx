import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "@/routes/AppRouter";

function renderAtRoute(initialPath: string) {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <AppRoutes />
    </MemoryRouter>,
  );
}

describe("CloudVault Module 1 UI Routes & Components", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          status: "healthy",
          application: "CloudVault",
        }),
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("renders the landing page with official title, tagline, and live API status", async () => {
    renderAtRoute("/");

    expect(
      screen.getByRole("heading", {
        name: /CloudVault — A Serverless, Zero-Trust Cloud File Storage and Sharing System/i,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText(/Your Files\. Your Control\. Your Secure Cloud\./i).length,
    ).toBeGreaterThan(0);

    await waitFor(() => {
      expect(screen.getByText(/Backend Online/i)).toBeInTheDocument();
    });
  });

  it("navigates across all workspace shell pages", async () => {
    const user = userEvent.setup();
    renderAtRoute("/app");

    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    expect(screen.getByText(/No files stored yet/i)).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Files" }));
    expect(screen.getByRole("heading", { name: "Files" })).toBeInTheDocument();
    expect(screen.getByText(/Your file vault is empty/i)).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Folders" }));
    expect(screen.getByRole("heading", { name: "Folders" })).toBeInTheDocument();
    expect(screen.getByText(/No folders created yet/i)).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Sharing" }));
    expect(screen.getByRole("heading", { name: "Sharing" })).toBeInTheDocument();
    expect(screen.getByText(/No active share links/i)).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Activity" }));
    expect(screen.getByRole("heading", { name: "Activity" })).toBeInTheDocument();
    expect(screen.getByText(/No audit activity recorded yet/i)).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Security" }));
    expect(screen.getByRole("heading", { name: "Security" })).toBeInTheDocument();
    expect(screen.getByText(/Zero-Trust Security Overview/i)).toBeInTheDocument();
  });

  it("supports sample layout inspection, search, category filter, and grid/list toggle on Files page", async () => {
    const user = userEvent.setup();
    renderAtRoute("/app/files");

    await user.click(
      screen.getByRole("button", { name: /Inspect Sample Layout Data/i }),
    );

    expect(
      screen.getByText("zero-trust-threat-model-v2.pdf"),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /List view/i }));
    expect(screen.getByRole("table")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Search files"), "topology");
    expect(screen.getByText("architecture-topology.png")).toBeInTheDocument();
    expect(
      screen.queryByText("zero-trust-threat-model-v2.pdf"),
    ).not.toBeInTheDocument();
  });

  it("opens an informative Module 1 dialog instead of pretending upload works", async () => {
    const user = userEvent.setup();
    renderAtRoute("/app/files");

    const uploadButtons = screen.getAllByRole("button", { name: /Upload File/i });
    await user.click(uploadButtons[0]);

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(
      screen.getByText(/Upload File — Available in Module 3/i),
    ).toBeInTheDocument();
  });

  it("renders NotFoundPage for unknown routes", () => {
    renderAtRoute("/nonexistent-route");
    expect(screen.getByRole("heading", { name: /Page not found/i })).toBeInTheDocument();
  });
});
