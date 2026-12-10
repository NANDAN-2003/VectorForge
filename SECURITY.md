# VectorForge Security Architecture

## 1. SVG Security Pipeline (Critical)

All imported SVG files are treated as untrusted input and processed through strict allowlist validation both on the server ([server/src/modules/svg/svgSanitizer.js](./server/src/modules/svg/svgSanitizer.js)) and in the browser ([src/utils/svgCodec.js](./src/utils/svgCodec.js)).

### Enforced Limits
- **Maximum payload size**: 2 MB (`2 * 1024 * 1024` bytes)
- **Maximum element count**: 2,000 elements
- **Maximum nesting depth**: 25 levels

### Explicitly Allowed Elements
`svg`, `g`, `rect`, `circle`, `ellipse`, `line`, `polygon`, `polyline`, `path`, `text`, `tspan`, `title`, `desc`, `defs`

### Explicitly Rejected Elements & Constructs
- **Executable / Embedded Elements**: `<script>`, `<foreignObject>`, `<iframe>`, `<object>`, `<embed>`, `<applet>`, `<audio>`, `<video>`, `<handler>`, `<listener>`, `<animate>`, `<animateMotion>`, `<animateTransform>`, `<set>`, `<style>`, `<link>`, `<meta>`, `<use>`, `<image>`, `<feImage>`, `<a>`
- **Event Handlers**: Any `on*` attribute (quoted or unquoted, e.g., `onload`, `onclick`, `onerror`, `onmouseover`)
- **External / Linked References**: `href`, `xlink:href`, `src`, `formaction`
- **Unsafe URI Schemes**: `javascript:`, `vbscript:`, `data:text/html`, `data:image/svg+xml` (detected after whitespace & control-character normalization)
- **XXE / Entity Expansion**: Any `<!ENTITY`, `<!DOCTYPE`, `<!ELEMENT`, or `<!ATTLIST` declaration
- **Unsafe CSS**: `expression(...)`, `url(...)`, `@import`, `-moz-binding` inside `style` attributes
- **Malformed XML**: Unclosed tags, mismatched closing tags, or non-`<svg>` root elements

### Safe Rendering & Export
- Canvas objects are rendered exclusively as structured React JSX SVG elements (`<rect>`, `<circle>`, `<ellipse>`, `<polygon>`, `<polyline>`, `<path>`, `<text>`, `<g>`), never via `dangerouslySetInnerHTML`.
- Exported SVG titles, text nodes, and attributes are XML-escaped (`&`, `<`, `>`, `"`, `'`).

---

## 2. Authentication & Session Security

- **Password Hashing**: `argon2id` (`memoryCost: 65536`, `timeCost: 3`, `parallelism: 1`). Plaintext passwords are never stored or logged.
- **User Enumeration Mitigation**: Login performs a dummy Argon2id verification when the email does not exist to equalize timing; forgot-password returns an identical generic response regardless of whether an account exists.
- **Session Management**: Opaque 256-bit random session tokens stored hashed (SHA-256) in the `sessions` table. Cookies are `HttpOnly`, `SameSite=Lax`, and `Secure` in production (`COOKIE_SECURE=true` or `NODE_ENV=production`).
- **Session Rotation & Invalidation**: Password changes and password resets revoke all active sessions for the user. Users can also revoke all sessions via `POST /api/auth/logout-all`.
- **CSRF Protection**: State-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) require matching `X-CSRF-Token` header and `vf_csrf` cookie verified in constant time (`crypto.timingSafeEqual`) against the server-side `session.csrf_secret`.
- **Rate Limiting**: Auth endpoints (`/register`, `/login`, `/forgot-password`, `/reset-password`) enforce `express-rate-limit` (25 requests / 15 minutes per IP in non-test environments).

---

## 3. Authorization & Application Hardening

- **IDOR Prevention**: Every project and version query enforces `user_id = $userId AND deleted_at IS NULL` server-side. Unauthorized requests return `401` (unauthenticated) or `404` (non-owner / missing) without leaking resource existence.
- **SQL Injection Prevention**: 100% parameterized queries (`$1, $2, ...`) via `pg`.
- **Input Validation**: Request bodies and UUID route parameters are validated with `zod` before reaching business logic.
- **Security Headers & CSP**: Configured via `helmet` (`default-src 'self'`, `script-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`).
- **Error Handling & Logging**: Stack traces and database internals are never returned to clients. Structured JSON logs redact sensitive keys (`password`, `token`, `secret`, `cookie`).
- **Audit Trail**: Authentication events, project creations/updates/deletions, version restores, and SVG import successes/rejections are persisted in `audit_events`.
