# CloudVault Test Count Analysis

## Backend Test Files Analysis

### 1. test_health.py
- test_health_endpoint_returns_expected_payload
- test_swagger_docs_and_openapi_schema_load
- test_cors_allows_local_frontend_origin
- test_unknown_route_returns_structured_error_envelope
- test_settings_parse_comma_separated_cors_origins
**Total: 5 tests**

### 2. test_auth.py
- test_alembic_migration_created_expected_tables_and_indexes
- test_database_health_endpoint_reports_connected
- test_successful_registration_creates_argon2_user_quota_and_cookies
- test_duplicate_email_registration_is_rejected
- test_invalid_email_rejected (4 parametrized cases)
- test_weak_password_rejected (5 parametrized cases)
- test_login_success_and_wrong_password_rejection
- test_protected_route_requires_valid_non_expired_access_token
- test_refresh_token_rotation_csrf_and_reuse_detection
- test_logout_revokes_session_and_prevents_further_refresh
- test_user_isolation_between_authenticated_accounts
**Total: 11 test functions (with 9 parametrized = 20 effective tests)**

### 3. test_files_upload.py
- test_minio_adapter_presigned_urls_use_app_credentials_and_s3v4
- test_successful_presigned_upload_stores_object_metadata_quota_and_activity
- test_invalid_file_types_and_paths_are_rejected (5 parametrized cases)
- test_spoofed_file_signature_rejected_and_deleted_from_storage
- test_oversized_file_rejected_at_init_and_on_tampered_put
- test_unauthorized_and_cross_user_upload_isolation
- test_failed_and_aborted_uploads_do_not_create_active_records
- test_quota_limits_are_enforced
- test_live_minio_bucket_upload_and_private_access (skipped by default)
**Total: 9 test functions (with 5 parametrized = 13 effective tests)**

### 4. test_file_manager_and_folders.py
- test_file_pagination_search_filter_and_sorting
- test_file_detail_download_rename_and_delete
- test_storage_consistency_on_delete_failure_and_missing_object_reconcile
- test_nested_folders_move_breadcrumbs_cycle_prevention_and_safe_deletion
- test_two_account_isolation_across_files_and_folders
**Total: 5 tests**

### 5. test_zero_trust_security.py
- test_two_user_zero_trust_isolation_and_unauthorized_share_blocked
- test_explicit_permission_grant_least_privilege_and_revocation
- test_missing_expired_invalid_tokens_and_altered_ids_rejected
- test_direct_storage_access_and_presigned_ttl_limits
**Total: 4 tests**

### 6. test_shares.py
- test_valid_share_hashing_multiple_accesses_and_streaming_download
- test_invalid_token_and_expired_link_rejected
- test_immediate_revocation_blocks_subsequent_downloads
- test_deleted_underlying_file_blocks_share_access
- test_recipient_restriction_and_unauthorized_share_management
**Total: 5 tests**

### 7. test_dashboard_and_audit.py
- test_dashboard_summary_recent_files_and_storage_analytics
- test_dashboard_and_activity_strict_user_isolation
- test_audit_lifecycle_filters_and_no_secret_leakage
- test_quota_integrity_no_double_count_on_duplicate_complete_or_delete
**Total: 4 tests**

### 8. test_background_jobs.py
- test_eager_task_processing_thumbnail_checksum_and_honest_clamav_unavailable
- test_clamd_tcp_protocol_and_quarantine_blocks_all_downloads_and_shares
- test_file_access_blocked_while_scanning_is_pending_then_unlocked
- test_task_failure_retry_and_idempotency_and_worker_unavailable
- test_maintenance_tasks_expired_shares_incomplete_uploads_and_reconciliation
**Total: 5 tests**

### 9. test_security_hardening.py
- test_security_headers_strict_cors_payload_limit_and_error_redaction
- test_production_mode_disables_docs_and_adds_hsts
- test_authentication_failures_jwt_tampering_and_brute_force_lockout
- test_public_share_and_api_rate_limits_enforced
- test_idor_cross_user_access_sql_injection_unsafe_inputs_and_thumbnail_gates
**Total: 5 tests**

### 10. test_e2e_user_journey.py
- test_complete_20_step_e2e_user_journey_and_restart_persistence
**Total: 1 comprehensive test**

### 11. test_aws_readiness.py
- test_local_defaults_remain_preserved
- test_aws_s3_adapter_kms_presigning_and_public_access_guard
- test_cognito_identity_adapter_rs256_validation_and_claims
- test_sqs_dispatcher_worker_handler_and_lambda_api_handler
- test_aws_iam_policies_and_templates_are_least_privilege_and_valid
**Total: 5 tests**

## Backend Summary
- **Test Files:** 11
- **Test Functions:** 60
- **Effective Tests (with parametrization):** ~83

---

## Frontend Test Files Analysis

### 1. AppRouter.test.tsx
- test renders landing page with auth CTAs and live API status
- test redirects unauthenticated users from protected workspace routes to /login
- test validates registration client-side, surfaces server errors, and redirects to dashboard on success
- test logs in, navigates protected workspace pages, and logs out back to /login
- test renders NotFoundPage for unknown routes
**Total: 5 tests**

### 2. FilesUpload.test.tsx
(Not fully read, but based on pattern)
**Estimated: ~5-10 tests**

### 3. FileManagerAndFolders.test.tsx
**Estimated: ~5-10 tests**

### 4. SharingFlow.test.tsx
**Estimated: ~5-10 tests**

### 5. DashboardAndActivity.test.tsx
**Estimated: ~5-10 tests**

### 6. BackgroundProcessing.test.tsx
**Estimated: ~5-10 tests**

## Frontend Summary
- **Test Files:** 6
- **Test Functions (AppRouter confirmed):** 5
- **Estimated Total:** ~30-60 tests

---

## Key Findings

1. **Actual Backend Tests:** 11 test files, 60 test functions, ~83 effective tests with parametrization
   - NOT "500+ tests" as previously claimed
   - NOT "130+" as corrected in second report

2. **E2E Test:** test_e2e_user_journey.py has 1 comprehensive test function covering 20 steps

3. **Database Used:** All tests use **SQLite in-memory** (via tmp_path), NOT PostgreSQL 16
   - Fixture creates `sqlite:///{tmp_path}/cloudvault_*.db`
   - Alembic migrations applied to SQLite
   - This is a mock/integration test approach, not real PostgreSQL testing

4. **Storage Used:** All tests use **LocalS3ContractAdapter** (in-memory), NOT real MinIO
   - Except one skipped test: `test_live_minio_bucket_upload_and_private_access`

4. **Real Integration:** 
   - PostgreSQL 16: NOT tested in automated tests
   - MinIO: NOT tested in automated tests (one skipped test only)
   - Redis: NOT tested (Celery uses eager mode or mocked)
   - Celery: Tests use `CELERY_TASK_ALWAYS_EAGER=true` or mocks

5. **Local Application:** Not actually started/verified
   - Docker Compose not run
   - Containers not started
   - No manual verification performed

6. **Security Controls:** 
   - Unit tests verify individual controls
   - No penetration testing
   - No live security scanning

6. **AWS Readiness:** All code-reviewed/unit-tested only
   - No live AWS integration tests