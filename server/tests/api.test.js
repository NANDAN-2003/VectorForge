import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { withTransaction } from '../src/db/database.js';
import { formatErrorMessage } from '../src/utils/errors.js';
import { createTestPgDb } from './testDb.js';

const testConfig = {
  nodeEnv: 'test',
  isProd: false,
  isTest: true,
  port: 0,
  sessionSecret: 'test-session-secret-that-is-at-least-32-chars',
  sessionTtlHours: 24,
  cookieSecure: false,
  clientOrigin: 'http://localhost:5173',
};

describe('VectorForge Backend API, Auth, Persistence & SVG Security', () => {
  let db;
  let app;

  beforeAll(async () => {
    db = await createTestPgDb();
    app = createApp(db, testConfig);
  }, 30000);

  afterAll(async () => {
    await db?.close();
  });

  it('GET /api/health confirms PostgreSQL connectivity', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('connected');
  });

  it('rejects weak passwords and registers + authenticates users with Argon2id + HttpOnly cookies + CSRF', async () => {
    const weakRes = await request(app)
      .post('/api/auth/register')
      .send({ email: 'alice@example.com', password: 'short' });
    expect(weakRes.status).toBe(400);

    const agent = request.agent(app);
    const regRes = await agent
      .post('/api/auth/register')
      .send({ email: 'Alice@Example.com', password: 'Password123', displayName: 'Alice' });
    expect(regRes.status).toBe(201);
    expect(regRes.body.user.email).toBe('alice@example.com');
    expect(regRes.body.user.password_hash).toBeUndefined();
    const csrf = regRes.body.csrfToken;
    expect(csrf).toBeTruthy();

    // Verify HttpOnly session cookie was issued
    const setCookies = regRes.headers['set-cookie'] || [];
    expect(setCookies.some((c) => c.startsWith('vf_sid=') && c.includes('HttpOnly'))).toBe(true);

    // Duplicate registration returns 409
    const dupRes = await request(app)
      .post('/api/auth/register')
      .send({ email: 'alice@example.com', password: 'Password123' });
    expect(dupRes.status).toBe(409);

    // State-changing request without CSRF header is blocked
    const noCsrfRes = await agent.post('/api/projects').send({ name: 'Blocked' });
    expect(noCsrfRes.status).toBe(403);

    // State-changing request WITH CSRF header succeeds
    const okProj = await agent
      .post('/api/projects')
      .set('x-csrf-token', csrf)
      .send({ name: 'Alice Logo' });
    expect(okProj.status).toBe(201);
    expect(okProj.body.project.name).toBe('Alice Logo');

    // Logout revokes session
    const logoutRes = await agent.post('/api/auth/logout').set('x-csrf-token', csrf);
    expect(logoutRes.status).toBe(200);

    const afterLogout = await agent.get('/api/auth/me');
    expect(afterLogout.status).toBe(401);
  });

  it('enforces project ownership (prevents IDOR), optimistic concurrency, version history & safe deletion', async () => {
    const alice = request.agent(app);
    const bob = request.agent(app);

    const aReg = await alice
      .post('/api/auth/register')
      .send({ email: 'owner@example.com', password: 'Password123' });
    const aCsrf = aReg.body.csrfToken;

    const bReg = await bob
      .post('/api/auth/register')
      .send({ email: 'attacker@example.com', password: 'Password123' });
    const bCsrf = bReg.body.csrfToken;

    // Alice creates project
    const createRes = await alice
      .post('/api/projects')
      .set('x-csrf-token', aCsrf)
      .send({
        name: 'Vector Poster',
        documentData: {
          schemaVersion: 1,
          name: 'Vector Poster',
          canvas: { width: 960, height: 640, background: '#ffffff' },
          shapes: [{ id: 'rect_1', type: 'rectangle', x: 10, y: 20, width: 100, height: 50 }],
        },
      });
    expect(createRes.status).toBe(201);
    const projectId = createRes.body.project.id;
    expect(createRes.body.project.revision).toBe(1);

    // Bob cannot read, modify, duplicate, or delete Alice's project
    expect((await bob.get(`/api/projects/${projectId}`)).status).toBe(404);
    expect(
      (await bob.put(`/api/projects/${projectId}`).set('x-csrf-token', bCsrf).send({ name: 'Hacked' })).status,
    ).toBe(404);
    expect(
      (await bob.delete(`/api/projects/${projectId}`).set('x-csrf-token', bCsrf)).status,
    ).toBe(404);
    expect((await bob.get(`/api/projects/${projectId}/versions`)).status).toBe(404);

    // Alice updates project with optimistic concurrency check
    const updateRes = await alice
      .put(`/api/projects/${projectId}`)
      .set('x-csrf-token', aCsrf)
      .send({
        expectedRevision: 1,
        createSnapshot: true,
        snapshotLabel: 'Added circle',
        documentData: {
          schemaVersion: 1,
          name: 'Vector Poster',
          canvas: { width: 960, height: 640, background: '#ffffff' },
          shapes: [
            { id: 'rect_1', type: 'rectangle', x: 10, y: 20, width: 100, height: 50 },
            { id: 'circle_1', type: 'circle', cx: 200, cy: 200, r: 40 },
          ],
        },
      });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.project.revision).toBe(2);

    // Stale revision update returns 409 Conflict
    const staleRes = await alice
      .put(`/api/projects/${projectId}`)
      .set('x-csrf-token', aCsrf)
      .send({ expectedRevision: 1, name: 'Stale' });
    expect(staleRes.status).toBe(409);

    // Inspect version history & restore v1
    const versionsRes = await alice.get(`/api/projects/${projectId}/versions`);
    expect(versionsRes.status).toBe(200);
    expect(versionsRes.body.versions.length).toBe(2);
    const v1 = versionsRes.body.versions.find((v) => v.version_number === 1);
    expect(v1).toBeTruthy();

    const restoreRes = await alice
      .post(`/api/projects/${projectId}/versions/${v1.id}/restore`)
      .set('x-csrf-token', aCsrf);
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.project.document_data.shapes).toHaveLength(1);

    // Verify auto-backup snapshot was created during restore
    const versionsAfterRestore = await alice.get(`/api/projects/${projectId}/versions`);
    expect(versionsAfterRestore.body.versions.length).toBe(3);

    // Delete project and verify 404 afterward
    const delRes = await alice.delete(`/api/projects/${projectId}`).set('x-csrf-token', aCsrf);
    expect(delRes.status).toBe(200);
    expect((await alice.get(`/api/projects/${projectId}`)).status).toBe(404);
  });

  it('sanitizes valid SVGs and rejects malicious SVG payloads (XSS, XXE, foreignObject, unsafe URIs)', async () => {
    const agent = request.agent(app);
    const reg = await agent
      .post('/api/auth/register')
      .send({ email: 'svgsec@example.com', password: 'Password123' });
    const csrf = reg.body.csrfToken;

    const proj = await agent
      .post('/api/projects')
      .set('x-csrf-token', csrf)
      .send({ name: 'SVG Security Test' });
    const pid = proj.body.project.id;

    // Valid SVG succeeds
    const validRes = await agent
      .post(`/api/projects/${pid}/import-svg`)
      .set('x-csrf-token', csrf)
      .send({
        svgText: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="10" y="10" width="50" height="50" fill="#2563eb" /></svg>',
      });
    expect(validRes.status).toBe(200);
    expect(validRes.body.sanitizedSvg).toContain('<rect');

    const maliciousSamples = [
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect width="10" height="10"/></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg" onload=alert(1)><rect width="10" height="10"/></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><circle cx="10" cy="10" r="5" onclick="fetch(\'https://evil.test\')" /></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><body onload="alert(1)"></body></foreignObject></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><a href="javascript:alert(1)"><rect width="10" height="10"/></a></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><use href="https://evil.test/x.svg#y" /></svg>',
      '<!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><svg>&xxe;</svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><rect style="fill:url(javascript:alert(1))" width="10" height="10"/></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><iframe src="https://evil.test"></iframe></svg>',
    ];

    for (const badSvg of maliciousSamples) {
      const res = await agent
        .post(`/api/projects/${pid}/import-svg`)
        .set('x-csrf-token', csrf)
        .send({ svgText: badSvg });
      expect(res.status).toBe(400);
    }

    // Check audit log recorded rejected SVG attempts
    const auditRes = await agent.get('/api/users/me/audit');
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.events.some((e) => e.event_type === 'svg.import_rejected')).toBe(true);
    expect(auditRes.body.events.some((e) => e.event_type === 'svg.import_success')).toBe(true);
  });

  it('supports password change and non-enumerating forgot-password flow', async () => {
    const agent = request.agent(app);
    const reg = await agent
      .post('/api/auth/register')
      .send({ email: 'pwchange@example.com', password: 'OldPassword1' });
    const csrf = reg.body.csrfToken;

    const changeRes = await agent
      .post('/api/auth/change-password')
      .set('x-csrf-token', csrf)
      .send({ currentPassword: 'OldPassword1', newPassword: 'NewPassword2' });
    expect(changeRes.status).toBe(200);

    // Old password no longer works
    const oldLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'pwchange@example.com', password: 'OldPassword1' });
    expect(oldLogin.status).toBe(401);

    // New password works
    const newLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'pwchange@example.com', password: 'NewPassword2' });
    expect(newLogin.status).toBe(200);

    // Forgot password returns identical message for existing & non-existing emails
    const fpExisting = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'pwchange@example.com' });
    const fpMissing = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'nobody@example.com' });
    expect(fpExisting.status).toBe(200);
    expect(fpMissing.status).toBe(200);
    expect(fpExisting.body.message).toBe(fpMissing.body.message);
  });

  it('formats AggregateError without empty message and serializes concurrent PGlite transactions', async () => {
    const agg = new AggregateError(
      [new Error('connect ECONNREFUSED ::1:5432'), new Error('connect ETIMEDOUT 127.0.0.1:5432')],
      '',
    );
    agg.code = 'ECONNREFUSED';
    expect(formatErrorMessage(agg)).toBe(
      'ECONNREFUSED: connect ECONNREFUSED ::1:5432; connect ETIMEDOUT 127.0.0.1:5432',
    );

    const results = await Promise.all([
      withTransaction(db, async (client) => (await client.query('SELECT 1 AS n')).rows[0].n),
      withTransaction(db, async (client) => (await client.query('SELECT 2 AS n')).rows[0].n),
    ]);
    expect(results).toEqual([1, 2]);
  });
});
