# VectorForge — Full-Stack Vector Graphics Platform

VectorForge is a browser-based SVG design studio built by transforming an existing React + Vite SVG editor into a secure, full-stack vector graphics platform with PostgreSQL persistence, user accounts, version history, and strict SVG sanitization.

---

## Key Features

### Vector Editor Studio
- **Canvas & Viewport**: Smooth SVG rendering, zoom-to-cursor (`Ctrl+Wheel`), pan (`Hand` tool, `Space+Drag`, middle-mouse), configurable artboard presets/dimensions, solid/transparent checkerboard backgrounds, toggleable grid, pixel rulers, and configurable grid snapping.
- **Drawing & Editing Tools**: Select (`V`), Pan (`H`), Rectangle (`R`), Square (`S`), Circle (`C`), Ellipse (`E`), Triangle (`T`), Polygon (`G`), Line (`L`), Pen Path (`P` with interactive vertex editing), Freehand Pencil (`B`), Segment-Splitting Vector Eraser (`K`), and inline Text (`X`). Both click-and-drag drawing and toolbar drag-and-drop are supported.
- **Object Manipulation**: Multi-selection (`Shift+Click` and marquee box), drag, 8-handle resize, rotation handle, grouping/ungrouping (`Ctrl+G` / `Ctrl+Shift+G`), duplicate (`Ctrl+D`), copy/cut/paste (`Ctrl+C`/`X`/`V`), lock/unlock, show/hide, z-order controls, alignment (Left/Center/Right/Top/Middle/Bottom), and distribution (H/V).
- **Layers & Inspector**: Synchronized layer hierarchy panel (rename, reorder, lock, visibility, nested groups) and contextual properties inspector.
- **Workflow & Export**: 100-step undo/redo (`Ctrl+Z` / `Ctrl+Shift+Z`), context menu, confirmation dialogs for destructive actions, sanitized SVG import, standalone SVG export (excluding editor UI handles), and 2× PNG raster export.

### Full-Stack Platform
- **Authentication**: Registration, login, logout, logout-all-sessions, password change, forgot/reset password flow, Argon2id password hashing, `HttpOnly` `SameSite=Lax` cookies, CSRF double-submit + session-bound token verification, and rate limiting.
- **Cloud Persistence & Autosave**: PostgreSQL storage (`users`, `sessions`, `auth_tokens`, `projects`, `project_versions`, `audit_events`), debounced autosave with automatic exponential retry, manual retry button, optimistic concurrency (`revision` conflict detection), and local crash-recovery drafts.
- **Version History**: Automatic milestone snapshots, manual named snapshots, version inspection, and safe restoration (creates an automatic backup snapshot before restoring).
- **SVG Security**: Dual-layer (server + client) strict allowlist SVG validation and sanitization blocking `<script>`, `on*` handlers, `<foreignObject>`, external `<use>`/`href` references, `<!ENTITY>` XXE, and unsafe CSS constructs.

---

## Architecture Overview

VectorForge uses a **Modular Monolith** architecture:
- **Frontend (`src/`)**: React 19 + Vite 6 + CSS design system (`src/styles/editor.css`), immutable reducer history (`src/model/historyReducer.js`), normalized geometry engine (`src/model/document.js`), SVG codec/sanitizer (`src/utils/svgCodec.js`), and API client (`src/api/client.js`).
- **Backend (`server/src/`)**: Express REST API organized into clear domain modules (`auth`, `users`, `projects`, `versions`, `svg`, `audit`), `zod` input validation, `helmet` security headers + CSP, and parameterized PostgreSQL queries via `pg`.
- **Database (`server/src/db/`)**: PostgreSQL 16 with versioned SQL migrations (`0001_initial.sql`).

See [ARCHITECTURE.md](./ARCHITECTURE.md) for detailed design decisions.

---

## Tech Stack

- **Frontend**: React 19, Vite 6, plain CSS (zero UI framework bloat)
- **Backend**: Node.js 20, Express 4, Argon2id (`argon2`), `zod`, `helmet`, `express-rate-limit`, `cookie-parser`
- **Database**: PostgreSQL 16 (`pg`), `@electric-sql/pglite` (in-process real PostgreSQL WASM for zero-dependency test execution)
- **Testing**: Vitest, React Testing Library, Supertest, Playwright
- **Deployment**: Docker, Docker Compose, Nginx, GitHub Actions

---

## Setup & Running Locally

### 1. Environment Configuration
Copy `.env.example` to `.env` and adjust values (required for connecting to a live PostgreSQL instance):
```bash
cp .env.example .env
```

### 2. Install Dependencies
```bash
npm install
npm --prefix server install
```

### 3. Run Database Migrations (requires running PostgreSQL)
```bash
npm --prefix server run migrate
```

### 4. Start Backend & Frontend (2 terminals)
```bash
# Terminal 1 — API server on http://localhost:4000
npm run dev:server

# Terminal 2 — Vite frontend on http://localhost:5173 (proxies /api to :4000)
npm run dev
```

> **Note**: Without a running backend or when signed out, the editor operates cleanly in local browser workspace mode (`localStorage`) so you can still test all vector editing tools immediately.

---

## Running Tests

```bash
# ESLint across frontend & backend
npm run lint

# Frontend unit & React Testing Library component tests
npm test

# Backend API, Auth, IDOR, Version History & SVG Security integration tests
# (Runs against in-process PGlite PostgreSQL using server/src/db/migrations/0001_initial.sql)
npm run test:server

# Production build check
npm run build

# Full-stack Playwright End-to-End suite (runs real Express + PGlite + Vite + browser)
npm run test:e2e
```

---

## Deployment (Docker Compose)

```bash
docker compose up --build -d
```
- Web UI: `http://localhost:8080` (Nginx serving built `dist/` and proxying `/api/` to `api:4000`)
- API Health Check: `http://localhost:4000/api/health`
- PostgreSQL: `localhost:5432` with persistent `pgdata` volume

---

## Documentation Index

- [ARCHITECTURE.md](./ARCHITECTURE.md) — System architecture & design rationale
- [SECURITY.md](./SECURITY.md) — Threat model, SVG sanitizer policy & auth controls
- [docs/API.md](./docs/API.md) — REST API reference
- [docs/DATABASE.md](./docs/DATABASE.md) — PostgreSQL schema & migrations
- [docs/DEVELOPMENT.md](./docs/DEVELOPMENT.md) — Developer workflow & troubleshooting

---

## Known Limitations

- **Email Delivery**: SMTP transport is optional (`SMTP_*` env vars). When unconfigured, password reset tokens are logged only in `NODE_ENV=development` server logs rather than sent over email, and email verification tokens are not emailed automatically.
- **Path Editing**: Pen paths support vertex placement, closing, and dragging individual straight-segment vertices; full cubic Bézier control handles (`C`/`Q` tangent handles) are planned for a future release.
- **Collaborative Live Cursors**: Concurrent edits are safely protected via optimistic locking (`409 Conflict`), not real-time CRDT multi-user cursors.
