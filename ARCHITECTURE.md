# VectorForge Architecture

## 1. System Overview

VectorForge is structured as a **Modular Monolith** inside a single repository:

```
SVG-Editor-master/
├── src/                        # React 19 + Vite 6 Frontend
│   ├── api/client.js           # Cookie + CSRF-aware fetch client
│   ├── components/             # Studio UI (TopBar, LeftToolbar, CanvasWorkspace, RightSidebar, Modals)
│   ├── model/                  # Normalized document schema, geometry math, undo/redo reducer
│   ├── styles/editor.css       # Cohesive SaaS studio design system
│   └── utils/                  # SVG/PNG codec, sanitizer, local recovery storage
├── server/                     # Node.js + Express REST API
│   └── src/
│       ├── db/                 # PostgreSQL pool, transaction wrapper, SQL migrations
│       ├── modules/
│       │   ├── auth/           # Argon2id, sessions, CSRF, rate limiting, password reset
│       │   ├── users/          # User profile & security audit log endpoints
│       │   ├── projects/       # CRUD, pagination, optimistic locking, SVG import check
│       │   ├── versions/       # Snapshots, version inspection, safe restore
│       │   ├── svg/            # Server-side strict SVG parser & allowlist sanitizer
│       │   └── audit/          # Structured security & mutation audit trail
│       └── utils/              # Config loader, redacting JSON logger, error hierarchy
├── tests/                      # Frontend Vitest + RTL tests
├── e2e/                        # Playwright E2E suite & PGlite E2E API runner
└── docs/                       # API, Database & Development documentation
```

---

## 2. Key Architectural Decisions

### Decision 1: Normalized Document JSON Model vs. Raw DOM Mutation
- **Context**: The original prototype mutated shapes inside a single component and exported `#svg-canvas` directly with `XMLSerializer`, leaking resize/rotate handles into downloaded SVGs.
- **Decision**: Store all vector objects as normalized JSON nodes (`rectangle`, `square`, `circle`, `ellipse`, `triangle`, `polygon`, `line`, `pencil`, `path`, `text`, `group`) in `present.shapes`. Render `#svg-canvas` declaratively via memoized `<ShapeNode />` components, and serialize documents cleanly via `serializeDocumentToSvg()`.
- **Benefit**: Deterministic undo/redo snapshots, clean SVG/PNG exports with zero UI chrome, accurate bounding-box math, and compact JSONB persistence in PostgreSQL.

### Decision 2: Transient Pointer Updates + Single Gesture History Commits
- **Context**: Updating undo history on every `pointermove` pixel during drag/resize/erase would exhaust memory and degrade performance.
- **Decision**: `CanvasWorkspace` stores `baselineShapes` at `pointerdown`, dispatches `SET_SHAPES_TRANSIENT` while dragging, and dispatches `COMMIT_SHAPES_SNAPSHOT` once on `pointerup`.
- **Benefit**: Smooth interactive frame rate with exact 1-step undo/redo per user gesture.

### Decision 3: Modular Monolith with Plain Parameterized PostgreSQL (`pg`)
- **Decision**: Use `pg` (`node-postgres`) with versioned `.sql` migrations (`0001_initial.sql`) rather than microservices or heavy ORM code-generation.
- **Benefit**: Transparent SQL queries, strict row-level ownership filters (`WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`), full ACID transactions for project creation/version restore, and seamless test compatibility with `@electric-sql/pglite` (in-process real PostgreSQL WASM).

### Decision 4: Optimistic Concurrency (`revision`) + Milestone Snapshots
- **Decision**: Projects carry an integer `revision` incremented on every `PUT /api/projects/:id`. Clients pass `expectedRevision` to detect stale overwrites (`409 Conflict`). Autosaves update `projects.document_data` without creating a row in `project_versions` on every keystroke; milestone snapshots are created automatically every 12 edits / 3 minutes or manually by the user.

### Decision 5: Dual-Layer SVG Sanitization
- **Decision**: Untrusted SVGs are validated and sanitized on the server (`server/src/modules/svg/svgSanitizer.js`) before cloud import and parsed through an allowlist DOM converter on the client (`src/utils/svgCodec.js`) before adding shapes to the document.
- **Benefit**: Even if a client bypasses frontend checks, the server rejects malicious payloads and logs `svg.import_rejected` audit events; even in offline/local mode, the frontend blocks unsafe SVGs.
