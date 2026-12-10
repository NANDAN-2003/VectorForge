# VectorForge Database Schema & Migrations

Migrations live in `server/src/db/migrations/` and are tracked in `schema_migrations`.

## Tables (`0001_initial.sql`)

### `users`
- `id` (`UUID`, PK)
- `email` (`TEXT`, `UNIQUE NOT NULL`)
- `display_name` (`TEXT`, `NOT NULL`)
- `password_hash` (`TEXT`, `NOT NULL` — Argon2id)
- `email_verified` (`BOOLEAN`, default `FALSE`)
- `created_at`, `updated_at` (`TIMESTAMPTZ`)

### `sessions`
- `id` (`UUID`, PK)
- `user_id` (`UUID`, FK -> `users(id)` `ON DELETE CASCADE`)
- `token_hash` (`TEXT`, `UNIQUE NOT NULL` — SHA-256 of cookie secret)
- `csrf_secret` (`TEXT`, `NOT NULL`)
- `expires_at`, `revoked_at`, `created_at` (`TIMESTAMPTZ`)
- Indexes: `idx_sessions_user_id`, `idx_sessions_expires_at`

### `auth_tokens`
- `id` (`UUID`, PK)
- `user_id` (`UUID`, FK -> `users(id)` `ON DELETE CASCADE`)
- `purpose` (`TEXT` — `'password_reset' | 'email_verify'`)
- `token_hash` (`TEXT`, `UNIQUE NOT NULL`)
- `expires_at`, `used_at`, `created_at` (`TIMESTAMPTZ`)
- Index: `idx_auth_tokens_user_id`

### `projects`
- `id` (`UUID`, PK)
- `user_id` (`UUID`, FK -> `users(id)` `ON DELETE CASCADE`)
- `name` (`TEXT`, `NOT NULL`)
- `document_data` (`JSONB`, `NOT NULL`)
- `revision` (`INTEGER`, `NOT NULL DEFAULT 1` — optimistic concurrency guard)
- `deleted_at` (`TIMESTAMPTZ` — soft delete)
- `created_at`, `updated_at` (`TIMESTAMPTZ`)
- Partial Index: `idx_projects_user_updated (user_id, updated_at DESC) WHERE deleted_at IS NULL`

### `project_versions`
- `id` (`UUID`, PK)
- `project_id` (`UUID`, FK -> `projects(id)` `ON DELETE CASCADE`)
- `version_number` (`INTEGER`, `NOT NULL`)
- `label` (`TEXT`, `NOT NULL`)
- `document_data` (`JSONB`, `NOT NULL`)
- `created_by` (`UUID`, FK -> `users(id)` `ON DELETE SET NULL`)
- `created_at` (`TIMESTAMPTZ`)
- Unique constraint: `UNIQUE (project_id, version_number)`
- Index: `idx_project_versions_project (project_id, version_number DESC)`

### `audit_events`
- `id` (`UUID`, PK)
- `user_id` (`UUID`, FK -> `users(id)` `ON DELETE SET NULL`)
- `event_type` (`TEXT`, `NOT NULL`)
- `resource_type` (`TEXT`, `NOT NULL`)
- `resource_id` (`UUID`)
- `metadata` (`JSONB`, `NOT NULL DEFAULT '{}'`)
- `ip_address` (`TEXT`)
- `created_at` (`TIMESTAMPTZ`)
- Indexes: `idx_audit_events_user_created`, `idx_audit_events_resource`
