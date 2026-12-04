import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "@/routes/AppRouter";

const MOCK_USER = {
  id: "11111111-1111-1111-1111-111111111111",
  full_name: "Alice Uploader",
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

const UPLOADED_RECORD = {
  id: "22222222-2222-2222-2222-222222222222",
  original_filename: "design-spec.pdf",
  sanitized_filename: "design-spec.pdf",
  mime_type: "application/pdf",
  extension: ".pdf",
  category: "documents" as const,
  size_bytes: 12,
  status: "active",
  created_at: "2026-12-04T08:30:00Z",
  completed_at: "2026-12-04T08:30:01Z",
};

describe("CloudVault Module 3 File Upload Integration", () => {
  beforeEach(() => {
    document.cookie = "cloudvault_csrf_token=test-csrf; path=/";
  });

  afterEach(() => {
    document.cookie = "cloudvault_csrf_token=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("uploads a selected file via presigned URL and updates the files list", async () => {
    const user = userEvent.setup();
    let filesList = [] as typeof UPLOADED_RECORD[];

    class MockXHR {
      upload: { onprogress?: (e: ProgressEvent) => void } = {};
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onabort: (() => void) | null = null;
      status = 200;
      open() {}
      setRequestHeader() {}
      abort() {
        this.onabort?.();
      }
      send() {
        this.upload.onprogress?.({
          lengthComputable: true,
          loaded: 12,
          total: 12,
        } as ProgressEvent);
        this.onload?.();
      }
    }

    vi.stubGlobal("XMLHttpRequest", MockXHR);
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
          return {
            ok: true,
            status: 200,
            json: async () => MOCK_USER,
          };
        }
        if (url.endsWith("/files")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ items: filesList, total: filesList.length }),
          };
        }
        if (url.endsWith("/files/upload-url")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              file_id: UPLOADED_RECORD.id,
              object_key: "users/1/2/design-spec.pdf",
              upload_url: "http://localhost:9000/cloudvault-private/users/1/2/design-spec.pdf?sig=abc",
              method: "PUT",
              required_headers: { "Content-Type": "application/pdf" },
              expires_in: 300,
            }),
          };
        }
        if (url.endsWith("/files/complete")) {
          filesList = [UPLOADED_RECORD];
          return {
            ok: true,
            status: 200,
            json: async () => UPLOADED_RECORD,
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
      expect(screen.getByText(/Your private vault is empty/i)).toBeInTheDocument();
    });

    const fileInput = screen.getByLabelText("Choose files to upload");
    const file = new File(["%PDF-1.7\n%"], "design-spec.pdf", {
      type: "application/pdf",
    });

    await user.upload(fileInput, file);

    await waitFor(() => {
      expect(
        screen.getByText(/\"design-spec\.pdf\" uploaded and verified cleanly\./i),
      ).toBeInTheDocument();
    });
    expect(screen.getAllByText("design-spec.pdf").length).toBeGreaterThan(0);
  });
});
