import { createServer as createViteServer } from 'vite';
import { createApp } from '../server/src/app.js';
import { createTestPgDb } from '../server/tests/testDb.js';

const API_PORT = Number(process.env.E2E_API_PORT || 4100);
const WEB_PORT = Number(process.env.E2E_WEB_PORT || 5174);

export default async function globalSetup() {
  const db = await createTestPgDb();
  const config = {
    nodeEnv: 'test',
    isProd: false,
    isTest: true,
    port: API_PORT,
    sessionSecret: 'e2e-session-secret-that-is-at-least-32-chars',
    sessionTtlHours: 24,
    cookieSecure: false,
    clientOrigin: `http://localhost:${WEB_PORT}`,
  };

  const app = createApp(db, config);
  const apiServer = await new Promise((resolve) => {
    const srv = app.listen(API_PORT, () => resolve(srv));
  });

  const viteServer = await createViteServer({
    server: {
      port: WEB_PORT,
      strictPort: true,
      proxy: {
        '/api': {
          target: `http://localhost:${API_PORT}`,
          changeOrigin: true,
        },
      },
    },
  });
  await viteServer.listen();

  return async function globalTeardown() {
    await viteServer.close();
    apiServer.closeAllConnections?.();
    await new Promise((resolve) => apiServer.close(resolve));
    await db.close();
  };
}
