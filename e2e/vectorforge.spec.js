import { Buffer } from 'node:buffer';
import { expect, test } from '@playwright/test';

test.describe('VectorForge Full-Stack End-to-End Suite', () => {
  test('covers registration, login, project CRUD, drawing, editing, undo/redo, persistence, SVG security, export, IDOR, version restore, and autosave failure', async ({
    page,
    browser,
  }) => {
    const email = `e2e_${Date.now()}@vectorforge.test`;
    const password = 'Password123';

    // 1. Register an account
    await page.goto('/');
    await page.getByRole('button', { name: 'Sign In' }).click();
    await page.getByRole('button', { name: /Need an account\? Register/i }).click();
    await page.getByLabel('Display Name').fill('E2E Designer');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Create Account' }).click();

    await expect(page.getByRole('button', { name: 'E2E Designer' })).toBeVisible();
    await expect(page.getByText('Synced to cloud')).toBeVisible();

    // Sign out and 2. Log back in
    await page.getByRole('button', { name: 'E2E Designer' }).click();
    await page.getByRole('button', { name: 'Sign Out', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Sign In' })).toBeVisible();

    await page.getByRole('button', { name: 'Sign In' }).click();
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(password);
    await page.locator('.vf-auth-form').getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByRole('button', { name: 'E2E Designer' })).toBeVisible();

    // 3. Create a project
    await page.getByRole('button', { name: 'Projects' }).click();
    await page.getByLabel('New design name').fill('E2E Architecture');
    await page.getByRole('button', { name: '+ New Design' }).click();
    await expect(page.getByRole('button', { name: 'E2E Architecture' })).toBeVisible();

    // Grab project ID via API for IDOR verification later
    const projListRes = await page.request.get('/api/projects');
    const projListJson = await projListRes.json();
    const createdProjectId = projListJson.items.find((p) => p.name === 'E2E Architecture').id;

    // 4. Draw objects (Rectangle on canvas)
    await page.getByRole('button', { name: 'Rectangle', exact: true }).click();
    const canvasBox = await page.locator('#svg-canvas').boundingBox();
    expect(canvasBox).toBeTruthy();

    await page.mouse.move(canvasBox.x + 120, canvasBox.y + 120);
    await page.mouse.down();
    await page.mouse.move(canvasBox.x + 260, canvasBox.y + 210);
    await page.mouse.up();

    await expect(page.getByRole('tab', { name: /Layers \(1\)/ })).toBeVisible();

    // 5. Edit object in Properties inspector
    const widthInput = page.locator('.vf-inspector-section input[type="number"]').nth(2);
    await widthInput.fill('200');
    await expect(page.locator('#svg-canvas rect[fill="#3b82f6"]').last()).toHaveAttribute('width', '200');

    // 6. Undo and Redo
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.locator('#svg-canvas rect[fill="#3b82f6"]').last()).not.toHaveAttribute('width', '200');
    await page.getByRole('button', { name: 'Redo' }).click();
    await expect(page.locator('#svg-canvas rect[fill="#3b82f6"]').last()).toHaveAttribute('width', '200');

    // 7. Wait for cloud autosave, 8. Refresh browser, 9. Verify saved state
    await expect(page.getByText('Synced to cloud')).toBeVisible({ timeout: 6000 });
    await page.reload();
    await expect(page.getByRole('button', { name: 'E2E Designer' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'E2E Architecture' })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Layers \(1\)/ })).toBeVisible();

    // 15. Save a version snapshot, add a second shape, then restore v2 snapshot
    await page.getByRole('tab', { name: 'History' }).click();
    await page.getByLabel('Snapshot label').fill('Baseline 1 rect');
    await page.locator('.vf-snapshot-form').getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText(/Baseline 1 rect/)).toBeVisible();

    await page.getByRole('button', { name: 'Circle', exact: true }).click();
    await page.mouse.move(canvasBox.x + 320, canvasBox.y + 160);
    await page.mouse.down();
    await page.mouse.move(canvasBox.x + 390, canvasBox.y + 230);
    await page.mouse.up();
    await expect(page.getByRole('tab', { name: /Layers \(2\)/ })).toBeVisible();
    await expect(page.getByText('Synced to cloud')).toBeVisible({ timeout: 6000 });

    const baselineRow = page.locator('.vf-version-item', { hasText: 'Baseline 1 rect' });
    await baselineRow.getByRole('button', { name: 'Restore' }).click();
    await page.getByRole('button', { name: 'Restore Version' }).click();
    await expect(page.getByRole('tab', { name: /Layers \(1\)/ })).toBeVisible();

    // 10. Import valid SVG
    const fileInput = page.locator('input[aria-label="Import SVG file"]');
    await fileInput.setInputFiles({
      name: 'valid.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 200"><circle cx="80" cy="80" r="30" fill="#10b981" /></svg>',
      ),
    });
    await expect(page.getByText(/Imported 1 vector element/i)).toBeVisible();
    await expect(page.getByRole('tab', { name: /Layers \(2\)/ })).toBeVisible();

    // 11. Reject malicious SVG
    await fileInput.setInputFiles({
      name: 'evil.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>window.__xss=1</script></svg>'),
    });
    await expect(page.locator('.vf-toast.is-error')).toBeVisible();
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();

    // 12. Export the design
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export SVG' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toContain('.svg');

    // 13. Verify unauthorized project access is denied (unauthenticated & second user)
    const unauthContext = await browser.newContext();
    const unauthRes = await unauthContext.request.get(`http://localhost:5174/api/projects/${createdProjectId}`);
    expect(unauthRes.status()).toBe(401);

    const bobReg = await unauthContext.request.post('http://localhost:5174/api/auth/register', {
      data: { email: `bob_${Date.now()}@vectorforge.test`, password: 'Password123' },
    });
    expect(bobReg.status()).toBe(201);
    const idorRes = await unauthContext.request.get(`http://localhost:5174/api/projects/${createdProjectId}`);
    expect(idorRes.status()).toBe(404);
    await unauthContext.close();

    // 16. Verify autosave failure handling & recovery retry
    await page.route(`**/api/projects/${createdProjectId}`, (route) => {
      if (route.request().method() === 'PUT') {
        route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'TEST_FAILURE', message: 'Simulated outage' } }),
        });
      } else {
        route.continue();
      }
    });

    await page.getByRole('button', { name: 'Square', exact: true }).click();
    await page.mouse.move(canvasBox.x + 80, canvasBox.y + 300);
    await page.mouse.down();
    await page.mouse.move(canvasBox.x + 140, canvasBox.y + 360);
    await page.mouse.up();

    await expect(page.getByText('Save failed')).toBeVisible({ timeout: 10000 });
    await page.unroute(`**/api/projects/${createdProjectId}`);
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByText('Synced to cloud')).toBeVisible({ timeout: 6000 });

    // 14. Verify project deletion
    await page.getByRole('button', { name: 'Projects' }).click();
    const card = page.locator('.vf-project-card', { hasText: 'E2E Architecture' });
    await card.getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('button', { name: 'Delete Project' }).click();
    await expect(page.locator('.vf-project-card', { hasText: 'E2E Architecture' })).toHaveCount(0);
  });
});
