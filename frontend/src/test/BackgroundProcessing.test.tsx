import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "@/routes/AppRouter";
import type { FileRecordItem } from "@/types/api";

const MOCK_USER = {
  id: "11111111-1111-1111-1111-111111111111",
  full_name: "Alice Worker",
  email: "alice.worker@example.com",
  account_status: "active",
  created_at: "2026-12-04T08:00:00Z",
  updated_at: "2026-12-04T08:00:00Z",
  storage_quota: {
    max_storage_bytes: 5368709120,
    used_storage_bytes: 2048,
    updated_at: "2026-12-04T08:00:00Z",
  },
};

describe("CloudVault Module 8 Background Processing & Malware Scan Status UI", () => {
  beforeEach(() => {
    document.cookie = "cloudvault_csrf_token=test-csrf; path=/";
  });

  afterEach(() => {
    document.cookie = "cloudvault_csrf_token=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("displays processing status, scan status, error details, and retries failed jobs", async () => {
    const user = userEvent.setup();
    let filesState: FileRecordItem[] = [
      {
        id: "f-failed",
        folder_id: null,
        original_filename: "invoice.pdf",
        sanitized_filename: "invoice.pdf",
        mime_type: "application/pdf",
        extension: ".pdf",
        category: "documents",
        size_bytes: 1024,
        status: "active",
        processing_status: "failed",
        scan_status: "failed",
        processing_error: "Temporary MinIO connection timeout during background inspection.",
        processing_attempts: 3,
        last_task_id: "task-1234-abc",
        processed_at: null,
        scanned_at: null,
        thumbnail_available: false,
        image_width: null,
        image_height: null,
        sha256_checksum: null,
        created_at: "2026-12-04T09:00:00Z",
        updated_at: "2026-12-04T09:00:00Z",
        completed_at: "2026-12-04T09:00:00Z",
      },
      {
        id: "f-infected",
        folder_id: null,
        original_filename: "suspect.pdf",
        sanitized_filename: "suspect.pdf",
        mime_type: "application/pdf",
        extension: ".pdf",
        category: "documents",
        size_bytes: 512,
        status: "quarantined",
        processing_status: "completed",
        scan_status: "infected",
        processing_error: "Quarantined by clamd: Eicar-Signature",
        processing_attempts: 1,
        last_task_id: "task-5678-xyz",
        processed_at: "2026-12-04T09:05:00Z",
        scanned_at: "2026-12-04T09:05:00Z",
        thumbnail_available: false,
        image_width: null,
        image_height: null,
        sha256_checksum: "abc123",
        created_at: "2026-12-04T09:00:00Z",
        updated_at: "2026-12-04T09:05:00Z",
        completed_at: "2026-12-04T09:00:00Z",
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
        if (url.endsWith("/jobs/worker-status")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              celery_broker_configured: true,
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
        if (url.includes("/files/f-failed/reprocess") && method === "POST") {
          filesState = [
            {
              ...filesState[0],
              processing_status: "completed",
              scan_status: "unavailable",
              processing_error: null,
              processing_attempts: 4,
            },
            filesState[1],
          ];
          return {
            ok: true,
            status: 200,
            json: async () => filesState[0],
          };
        }
        if (url.includes("/files")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              items: filesState,
              total: filesState.length,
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
      <MemoryRouter initialEntries={["/app/files"]}>
        <AppRoutes />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("invoice.pdf")).toBeInTheDocument();
    });
    expect(screen.getByText("Celery Worker Offline")).toBeInTheDocument();
    expect(screen.getByText("ClamAV Scanner Unavailable")).toBeInTheDocument();
    expect(screen.getByText(/Processing Failed/i)).toBeInTheDocument();
    expect(screen.getByText(/Quarantined \(Infected\)/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Temporary MinIO connection timeout during background inspection\./i),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Retry Processing/i }));

    await waitFor(() => {
      expect(screen.getByText(/Processed \(4x\)/i)).toBeInTheDocument();
    });
  });
});
