import { expect, Page, test } from '@playwright/test';

const user = {
  id: '019acdd2-3f45-7000-8000-000000000001',
  username: 'river.ops',
  first_name: 'River',
  last_name: 'Mora',
  email: 'river@example.com',
  phone_number: '+593987654321',
  is_active: true,
};

function accessToken(expiresInSeconds = 1800): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({ sub: user.id, exp: Math.floor(Date.now() / 1000) + expiresInSeconds }),
  ).toString('base64url');
  return `${header}.${payload}.test-signature`;
}

async function mockApi(
  page: Page,
  notifications: readonly Record<string, unknown>[] = [],
): Promise<void> {
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;

    if (path === '/api/v1/auth/token' && request.method() === 'POST') {
      await route.fulfill({ json: { access_token: accessToken(), token_type: 'bearer' } });
      return;
    }
    if (path === '/api/v1/auth/password-check') {
      await route.fulfill({ json: { compromised: false } });
      return;
    }
    if (path === '/api/v1/users/me') {
      await route.fulfill({ json: user });
      return;
    }
    if (path === '/api/v1/notifications' && request.method() === 'GET') {
      await route.fulfill({
        json: { total: notifications.length, limit: 8, offset: 0, items: notifications },
      });
      return;
    }
    if (path === '/api/v1/notifications' && request.method() === 'POST') {
      const input = request.postDataJSON() as {
        title: string;
        content: string;
        channel: string;
        destinations: string[];
      };
      await route.fulfill({
        status: 201,
        json: {
          id: '019acdd2-3f45-7000-8000-000000000010',
          ...input,
          created_by: { id: user.id, username: user.username },
          created_at: '2026-11-24T18:00:00Z',
          updated_at: '2026-11-24T18:00:00Z',
          deliveries: input.destinations.map((destination, index) => ({
            id: `019acdd2-3f45-7000-8000-00000000001${index + 1}`,
            destination,
            delivery_status: 'SENT',
          })),
        },
      });
      return;
    }
    await route.fulfill({ status: 404, json: { detail: 'Not found' } });
  });
}

async function signIn(page: Page): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(user.email);
  await page.getByLabel('Contraseña', { exact: true }).fill('correct-horse-battery-staple');
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
  await expect(page).toHaveURL(/\/notifications$/);
}

test.beforeEach(async ({ page }) => {
  await mockApi(page);
});

async function openRegistration(page: Page): Promise<void> {
  await page.route('**/api/v1/auth/register', (route) =>
    route.fulfill({ status: 201, json: user }),
  );
  await page.goto('/register');
  await page.getByLabel('Nombre', { exact: true }).fill('River');
  await page.getByLabel('Apellido').fill('Mora');
  await page.getByLabel('Usuario').fill('river.ops');
  await page.getByLabel('Correo').fill(user.email);
  await page.getByLabel('Teléfono').fill('12345');
}

test('signs in without sending a password breach check', async ({ page }) => {
  let checks = 0;
  await page.route('**/api/v1/auth/password-check', async (route) => {
    checks += 1;
    await route.fulfill({ json: { compromised: true } });
  });
  await page.goto('/login');
  await page.getByLabel('Correo').fill(user.email);
  await page.clock.install();
  await page.getByLabel('Contraseña', { exact: true }).fill('test-login-only');
  await page.clock.runFor(600);
  await expect(page.getByText(/apareció en una filtración/)).toBeHidden();
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
  await expect(page).toHaveURL(/\/notifications$/);
  expect(checks).toBe(0);
});

test('checks the settled registration password and warns without blocking account creation', async ({
  page,
}) => {
  const checked: string[] = [];
  await page.route('**/api/v1/auth/password-check', async (route) => {
    checked.push(route.request().postDataJSON().password);
    expect(route.request().headers()['authorization']).toBeUndefined();
    await route.fulfill({ json: { compromised: true } });
  });
  await openRegistration(page);
  const password = page.getByLabel('Contraseña', { exact: true });
  await expect(password).toBeVisible();
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 1_000));

  const enterPassword = (value: string) =>
    password.evaluate((input: HTMLInputElement, value) => {
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, value);

  await enterPassword('x'.repeat(129));
  await page.clock.runFor(450);
  expect(checked.length).toBe(0);
  await enterPassword('test-first');
  await page.clock.runFor(250);
  await enterPassword('test-settled');
  await page.clock.runFor(350);
  expect(checked.length).toBe(0);
  await page.clock.runFor(150);
  await page.clock.resume();
  await expect(page.getByText(/apareció en una filtración/)).toBeVisible();
  expect(checked.length).toBe(1);
  expect(checked[0] === 'test-settled').toBe(true);

  await page.getByRole('button', { name: 'Mostrar contraseña' }).click();
  await expect(password).toHaveAttribute('type', 'text');
  await expect(password).toHaveValue('test-settled');
  await page.getByRole('button', { name: 'Ocultar contraseña' }).click();
  await expect(password).toHaveAttribute('type', 'password');

  await page.getByLabel('Repite la contraseña').fill('test-settled');
  await page.getByRole('button', { name: 'Crear cuenta', exact: true }).click();
  await expect(page).toHaveURL(/\/login\?registered=true$/);
});

test('ignores a stale breach response and permits account creation while the current check is pending', async ({
  page,
}) => {
  const started = Promise.withResolvers<void>();
  const releaseStale = Promise.withResolvers<void>();
  const staleFinished = Promise.withResolvers<void>();
  const currentStarted = Promise.withResolvers<void>();
  const releaseCurrent = Promise.withResolvers<void>();

  await page.route('**/api/v1/auth/password-check', async (route) => {
    if (route.request().postDataJSON().password === 'test-stale') {
      started.resolve();
      await releaseStale.promise;
      try {
        await route.fulfill({ json: { compromised: true } });
      } catch {
        // Cancellation may close the intercepted request before it can be fulfilled.
      } finally {
        staleFinished.resolve();
      }
      return;
    }
    currentStarted.resolve();
    await releaseCurrent.promise;
    await route.fulfill({ status: 503 }).catch(() => undefined);
  });

  try {
    await openRegistration(page);
    const password = page.getByLabel('Contraseña', { exact: true });
    await password.fill('test-stale');
    await started.promise;
    await password.fill('test-current');
    await currentStarted.promise;
    releaseStale.resolve();
    await staleFinished.promise;
    await expect(page.getByText(/apareció en una filtración/)).toBeHidden();

    await page.getByLabel('Repite la contraseña').fill('test-current');
    await page.getByRole('button', { name: 'Crear cuenta', exact: true }).click();
    await expect(page).toHaveURL(/\/login\?registered=true$/);
  } finally {
    releaseStale.resolve();
    releaseCurrent.resolve();
  }
});

test('allows account creation when the password check fails', async ({ page }) => {
  await page.route('**/api/v1/auth/password-check', (route) => route.fulfill({ status: 503 }));
  await openRegistration(page);
  const failedCheck = page.waitForResponse(
    (response) => response.url().endsWith('/auth/password-check') && response.status() === 503,
  );
  await page.getByLabel('Contraseña', { exact: true }).fill('test-unavailable');
  await failedCheck;
  await expect(page.getByText(/apareció en una filtración/)).toBeHidden();
  await page.getByLabel('Repite la contraseña').fill('test-unavailable');
  await page.getByRole('button', { name: 'Crear cuenta', exact: true }).click();
  await expect(page).toHaveURL(/\/login\?registered=true$/);
});

test('validates registration confirmation and maps API errors back to the form', async ({
  page,
}) => {
  let submissions = 0;
  await page.route('**/api/v1/auth/register', async (route) => {
    submissions += 1;
    const payload = route.request().postDataJSON();
    expect(Object.keys(payload).sort()).toEqual([
      'email',
      'first_name',
      'is_active',
      'last_name',
      'password',
      'phone_number',
      'username',
    ]);
    if (submissions === 1) {
      await route.fulfill({
        status: 422,
        json: { detail: [{ loc: ['body', 'phone_number'], msg: 'Invalid phone number' }] },
      });
      return;
    }
    await route.fulfill({ status: 201, json: user });
  });
  await page.goto('/register');
  await page.getByLabel('Nombre', { exact: true }).fill('   ');
  await page.getByLabel('Apellido').fill('Mora');
  await page.getByLabel('Usuario').fill('river.ops');
  await page.getByLabel('Correo').fill(user.email);
  await page.getByLabel('Teléfono').fill('12345');
  const password = page.getByLabel('Contraseña', { exact: true });
  const repeat = page.getByLabel('Repite la contraseña');
  await password.fill('river.ops-demo');
  await repeat.fill('test-mismatch');
  const submit = page.getByRole('button', { name: 'Crear cuenta', exact: true });
  await submit.click();
  await expect(page.getByText('Completa este campo.')).toBeVisible();
  await expect(page.getByText('La contraseña no puede contener tu usuario.')).toBeVisible();
  await expect(page.getByText('Las contraseñas no coinciden.')).toBeVisible();
  expect(submissions).toBe(0);

  await page.getByLabel('Nombre', { exact: true }).fill('River');
  await password.fill('test-mismatch');
  await expect(page.getByText('Las contraseñas no coinciden.')).toBeHidden();
  await page.getByRole('button', { name: 'Mostrar confirmación' }).click();
  await expect(repeat).toHaveAttribute('type', 'text');

  await submit.click();
  await expect(page.locator('#phone-number-error')).toBeVisible();
  await page.getByLabel('Teléfono').fill('123456');
  await submit.click();
  await expect(page).toHaveURL(/\/login\?registered=true$/);
  expect(submissions).toBe(2);
});

test('keeps the session in the current tab and clears it on sign-out', async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'Notificaciones' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
  expect(await page.evaluate(() => sessionStorage.length)).toBe(1);
  expect(await page.evaluate(() => sessionStorage.getItem('dispatch.access_token'))).toBeTruthy();

  await page.reload();
  await expect(page).toHaveURL(/\/notifications$/);
  await expect(page.getByRole('heading', { name: 'Notificaciones' })).toBeVisible();

  const menuButton = page.getByRole('button', { name: 'Menú' });
  if (await menuButton.isVisible()) {
    await menuButton.click();
  }
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
});

test('rejects an expired token restored from session storage', async ({ page }) => {
  const expiredToken = accessToken(-60);
  await page.addInitScript(({ storageKey, token }) => sessionStorage.setItem(storageKey, token), {
    storageKey: 'dispatch.access_token',
    token: expiredToken,
  });

  await page.goto('/notifications');
  await expect(page).toHaveURL(/\/login\?redirect=%2Fnotifications$/);
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
});

test('creates a notification with a validated destination', async ({ page }) => {
  await signIn(page);
  await page.locator('main').getByRole('link', { name: 'Nueva' }).click();
  const submit = page.getByRole('button', { name: 'Enviar', exact: true });
  await page.getByLabel('Título').fill('   ');
  await page.getByRole('textbox', { name: 'Mensaje', exact: true }).fill('x'.repeat(1001));
  await submit.click();
  await expect(page.locator('#notification-title-error')).toHaveText('Completa este campo.');
  await expect(page.locator('#notification-content-error')).toHaveText('Máximo 1000 caracteres.');
  await page.getByText('SMS', { exact: true }).click();
  await expect(page.getByRole('radio', { name: /SMS/ })).toBeChecked();
  await page.getByLabel('Título').fill('Ventana de llegada');
  await page
    .getByRole('textbox', { name: 'Mensaje', exact: true })
    .fill('El área de carga está disponible de 14:20 a 15:05.');
  await submit.click();
  await expect(page.getByText('Agrega al menos un destinatario.')).toBeVisible();
  await page.getByRole('textbox', { name: 'Teléfono', exact: true }).fill('+593 98 765 4321');
  await page.getByRole('button', { name: 'Agregar', exact: true }).click();
  await submit.click();

  await expect(page).toHaveURL(/\/notifications$/);
  await expect(page.getByText('1 entrega completada.')).toBeVisible();
});

test('validates and trims notification edits before saving', async ({ page }) => {
  const notification = {
    id: '019acdd2-3f45-7000-8000-000000000021',
    title: 'Aviso anterior',
    content: 'Mensaje original',
    channel: 'EMAIL',
    created_by: { id: user.id, username: user.username },
    created_at: '2026-11-24T18:00:00Z',
    updated_at: '2026-11-24T18:00:00Z',
    deliveries: [],
  };
  await mockApi(page, [notification]);
  let updates = 0;
  await page.route(`**/api/v1/notifications/${notification.id}`, async (route) => {
    updates += 1;
    const input = route.request().postDataJSON();
    expect(input).toEqual({ title: 'Aviso actualizado', content: 'Mensaje original' });
    await route.fulfill({ json: { ...notification, ...input } });
  });
  await signIn(page);

  const edit = page.getByRole('button', { name: 'Editar', exact: true });
  await edit.focus();
  await edit.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Actualizar mensaje' });
  const title = dialog.getByLabel('Título');
  await expect(title).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(edit).toBeFocused();
  await edit.press('Enter');
  await title.fill('x'.repeat(101));
  await dialog.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(dialog.getByText('Máximo 100 caracteres.')).toBeVisible();
  expect(updates).toBe(0);

  await title.fill('  Aviso actualizado  ');
  await dialog.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Aviso actualizado', { exact: true })).toBeVisible();
  expect(updates).toBe(1);
});

test('validates profile updates and requires exact confirmation to remove the account', async ({
  page,
}) => {
  let updates = 0;
  let deletes = 0;
  await page.route(`**/api/v1/users/${user.id}`, async (route) => {
    if (route.request().method() === 'PATCH') {
      updates += 1;
      const input = route.request().postDataJSON();
      expect(input.phone_number === '12345').toBe(true);
      await route.fulfill({ json: { ...user, ...input } });
      return;
    }
    expect(route.request().method()).toBe('DELETE');
    deletes += 1;
    await route.fulfill({ status: 204 });
  });
  await signIn(page);
  await page.goto('/profile');

  const phone = page.getByLabel('Teléfono');
  const save = page.getByRole('button', { name: 'Guardar cambios' });
  await phone.fill(' 123 ');
  await save.click();
  await expect(page.getByText('De 5 a 30 caracteres.')).toBeVisible();
  expect(updates).toBe(0);
  await phone.fill(' 12345 ');
  await save.click();
  await expect(page.getByText('Perfil actualizado.')).toBeVisible();
  await expect(save).toBeDisabled();
  expect(updates).toBe(1);

  await page.getByRole('button', { name: 'Eliminar cuenta', exact: true }).click();
  const confirmation = page.getByLabel(/para confirmar/);
  const remove = page.getByRole('button', { name: 'Eliminar', exact: true });
  await confirmation.fill('otro-usuario');
  await remove.click();
  await expect(page.getByText('El usuario no coincide.')).toBeVisible();
  expect(deletes).toBe(0);
  await confirmation.fill(user.username);
  await remove.click();
  await expect(page).toHaveURL(/\/login$/);
  expect(deletes).toBe(1);
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
});

test('paginates large delivery collections and exposes every API field', async ({ page }) => {
  const deliveries = Array.from({ length: 120 }, (_, index) => ({
    id: `019acdd2-3f45-7000-8000-${String(index).padStart(12, '0')}`,
    destination: `+5939000${String(index).padStart(5, '0')}`,
    delivery_status: index % 10 === 0 ? 'FAILED' : index % 4 === 0 ? 'PENDING' : 'SENT',
  }));
  const notification = {
    id: '019acdd2-3f45-7000-8000-000000000020',
    title: 'Aviso operativo',
    content: 'Mensaje para múltiples destinatarios.',
    channel: 'SMS',
    created_by: { id: user.id, username: user.username },
    created_at: '2026-11-24T18:00:00Z',
    updated_at: '2026-11-24T18:00:00Z',
    deliveries,
  };

  await page.unroute('**/api/**');
  await mockApi(page, [notification]);
  await signIn(page);

  await expect(page.getByText('120 entregas')).toBeVisible();
  const viewDeliveries = page.getByRole('button', { name: 'Ver entregas' });
  await viewDeliveries.focus();
  await viewDeliveries.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Entregas de “Aviso operativo”' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Cerrar' })).toBeFocused();
  await expect(dialog.locator('.delivery-detail-row')).toHaveCount(50);
  await expect(dialog.getByText('1–50 de 120')).toBeVisible();
  await expect(dialog.getByText(deliveries[0].destination)).toBeVisible();
  await expect(dialog.getByText(deliveries[0].id)).toBeVisible();

  await dialog.getByRole('button', { name: 'Siguiente' }).click();
  await expect(dialog.getByText('51–100 de 120')).toBeVisible();
  await expect(dialog.getByText(deliveries[50].destination)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(viewDeliveries).toBeFocused();

  const remove = page.getByRole('button', { name: 'Eliminar', exact: true });
  await remove.focus();
  await remove.press('Enter');
  const confirmation = page.getByRole('alertdialog');
  await expect(confirmation.getByRole('button', { name: 'Conservar' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(confirmation).toBeHidden();
  await expect(remove).toBeFocused();
});

test('retries the failed notification page', async ({ page }) => {
  const notification = {
    id: '019acdd2-3f45-7000-8000-000000000020',
    title: 'Primera página',
    content: 'Mensaje de prueba',
    channel: 'EMAIL',
    created_by: { id: user.id, username: user.username },
    created_at: '2026-11-24T18:00:00Z',
    updated_at: '2026-11-24T18:00:00Z',
    deliveries: [],
  };
  let secondPageAttempts = 0;
  await page.route('**/api/v1/notifications?*', async (route) => {
    const offset = Number(new URL(route.request().url()).searchParams.get('offset'));
    if (offset === 8 && ++secondPageAttempts === 1) {
      await route.fulfill({ status: 500 });
      return;
    }
    await route.fulfill({
      json: {
        total: 9,
        limit: 8,
        offset,
        items: [{ ...notification, title: offset === 8 ? 'Segunda página' : notification.title }],
      },
    });
  });
  await signIn(page);
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.getByText('Segunda página', { exact: true })).toBeVisible();
  expect(secondPageAttempts).toBe(2);
});
