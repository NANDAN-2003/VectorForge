# VectorForge Development Setup Guide

## Prerequisites
- Node.js `>= 20.x` and npm `>= 10.x`
- PostgreSQL 16 (or Docker / Docker Compose) for running the live API server locally
  - *Note*: All automated tests (`npm test`, `npm run test:server`, `npm run test:e2e`) run completely self-contained using `@electric-sql/pglite` (in-process PostgreSQL WASM) without requiring an external PostgreSQL installation.

## Local Development Without Docker (Guest / Local Workspace)
```bash
npm install
npm run dev
```
Open `http://localhost:5173`. Projects and crash-recovery drafts persist in `localStorage`.

## Local Full-Stack Development With PostgreSQL
1. Start PostgreSQL and create a database named `vectorforge`.
2. Copy `.env.example` to `.env` and set `DATABASE_URL` and `SESSION_SECRET`.
3. Install dependencies and apply migrations:
   ```bash
   npm install
   npm --prefix server install
   npm --prefix server run migrate
   ```
4. Start both servers:
   ```bash
   npm run dev:server
   npm run dev
   ```

## Full-Stack With Docker Compose
```bash
docker compose up --build
```
Wait for `postgres` and `api` health checks to turn healthy, then open `http://localhost:8080`.
