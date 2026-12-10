# VectorForge REST API Documentation

Base URL: `/api`

All authenticated state-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) require:
- Valid `vf_sid` HttpOnly session cookie
- Matching `vf_csrf` cookie and `X-CSRF-Token` request header

---

## Health

### `GET /api/health`
Verifies server and PostgreSQL readiness (`SELECT 1`).
- **200**: `{ "status": "ok", "database": "connected", "timestamp": "..." }`
- **503**: `{ "status": "degraded", "database": "disconnected" }`

---

## Authentication (`/api/auth`)

| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/api/auth/register` | Public (Rate-limited) | Register user `{ email, password, displayName? }` |
| `POST` | `/api/auth/login` | Public (Rate-limited) | Sign in `{ email, password }` |
| `GET` | `/api/auth/me` | Required | Return current user and CSRF token |
| `POST` | `/api/auth/logout` | Required + CSRF | Revoke current session cookie |
| `POST` | `/api/auth/logout-all` | Required + CSRF | Revoke all active sessions for user |
| `POST` | `/api/auth/change-password` | Required + CSRF | Verify current password, update hash, rotate session |
| `POST` | `/api/auth/forgot-password` | Public (Rate-limited) | Issue 30m reset token (non-enumerating response) |
| `POST` | `/api/auth/reset-password` | Public (Rate-limited) | Reset password `{ token, newPassword }`, revoke sessions |

---

## Users (`/api/users`)

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/users/me` | Required | Fetch authenticated user profile |
| `PATCH` | `/api/users/me` | Required + CSRF | Update `{ displayName }` |
| `GET` | `/api/users/me/audit` | Required | List recent security/audit events (`limit` <= 100) |

---

## Projects (`/api/projects`)

All endpoints enforce strict ownership (`user_id = req.user.id`).

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/projects` | Required | List user's projects (`q`, `sort`, `page`, `limit`) |
| `POST` | `/api/projects` | Required + CSRF | Create project + initial version `v1` |
| `GET` | `/api/projects/:id` | Required | Fetch single project by UUID |
| `PUT` | `/api/projects/:id` | Required + CSRF | Update `{ name?, documentData?, expectedRevision?, createSnapshot?, snapshotLabel? }`. Returns `409` on revision mismatch |
| `POST` | `/api/projects/:id/duplicate` | Required + CSRF | Duplicate project & create initial version |
| `DELETE` | `/api/projects/:id` | Required + CSRF | Soft-delete project (`deleted_at = NOW()`) |
| `POST` | `/api/projects/:id/import-svg` | Required + CSRF | Validate & sanitize untrusted `{ svgText }` on server |

---

## Version History (`/api/projects/:id/versions`)

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/projects/:id/versions` | Required | List up to 50 recent versions (`DESC`) |
| `POST` | `/api/projects/:id/versions` | Required + CSRF | Create manual snapshot `{ label? }` |
| `GET` | `/api/projects/:id/versions/:versionId` | Required | Inspect full `document_data` of a version |
| `POST` | `/api/projects/:id/versions/:versionId/restore` | Required + CSRF | Saves auto-backup snapshot, then restores selected version |
