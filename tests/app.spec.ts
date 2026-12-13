import { expect, Page, test } from '@playwright/test';

const user = {
  id: '019acdd2-3f45-7000-8000-000000000001',
  username: 'river.ops',
  first_name: 'River',
  last_name: 'Morgan',
  email: 'river@example.com',
  phone_number: '+12025550142',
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
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill('correct-horse-battery-staple');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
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
  await page.getByLabel('First name', { exact: true }).fill('River');
  await page.getByLabel('Last name').fill('Morgan');
  await page.getByLabel('Username').fill('river.ops');
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Phone').fill('12345');
}

test('signs in without sending a password breach check', async ({ page }) => {
  let checks = 0;
  await page.route('**/api/v1/auth/password-check', async (route) => {
    checks += 1;
    await route.fulfill({ json: { compromised: true } });
  });
  await page.goto('/login');
  await page.getByLabel('Email').fill(user.email);
  await page.clock.install();
  await page.getByLabel('Password', { exact: true }).fill('test-login-only');
  await page.clock.runFor(600);
  await expect(page.getByText(/was found in a known data breach/)).toBeHidden();
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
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
  const password = page.getByLabel('Password', { exact: true });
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
  await expect(page.getByText(/was found in a known data breach/)).toBeVisible();
  expect(checked.length).toBe(1);
  expect(checked[0] === 'test-settled').toBe(true);

  await page.getByRole('button', { name: 'Show password', exact: true }).click();
  await expect(password).toHaveAttribute('type', 'text');
  await expect(password).toHaveValue('test-settled');
  await page.getByRole('button', { name: 'Hide password', exact: true }).click();
  await expect(password).toHaveAttribute('type', 'password');

  await page.getByLabel('Confirm password').fill('test-settled');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page).toHaveURL(/\/login\?registered=true$/);
});

test('lets users dismiss the warning until the password changes', async ({ page }) => {
  await page.route('**/api/v1/auth/password-check', (route) =>
    route.fulfill({ json: { compromised: true } }),
  );
  await openRegistration(page);
  const password = page.getByLabel('Password', { exact: true });
  const warning = page.getByText(/was found in a known data breach/);
  const closeWarning = page.getByRole('button', { name: 'Close password warning' });

  await password.fill('test-dismissed');
  await expect(warning).toBeVisible();
  await closeWarning.click();
  await expect(warning).toBeHidden();
  await expect(password).toBeFocused();
  await expect(password).not.toHaveAttribute('aria-describedby', 'password-breach-warning');

  await page.getByLabel('Last name').fill('Parker');
  await expect(warning).toBeHidden();

  await password.fill('test-next-password');
  await expect(warning).toBeVisible();
  await closeWarning.click();
  await page.getByLabel('Confirm password').fill('test-next-password');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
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
    const password = page.getByLabel('Password', { exact: true });
    await password.fill('test-stale');
    await started.promise;
    await password.fill('test-current');
    await currentStarted.promise;
    releaseStale.resolve();
    await staleFinished.promise;
    await expect(page.getByText(/was found in a known data breach/)).toBeHidden();

    await page.getByLabel('Confirm password').fill('test-current');
    await page.getByRole('button', { name: 'Create account', exact: true }).click();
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
  await page.getByLabel('Password', { exact: true }).fill('test-unavailable');
  await failedCheck;
  await expect(page.getByText(/was found in a known data breach/)).toBeHidden();
  await page.getByLabel('Confirm password').fill('test-unavailable');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page).toHaveURL(/\/login\?registered=true$/);
});

test('submits the invitation code and shows API validation errors on its field', async ({
  page,
}) => {
  const codes: string[] = [];
  await openRegistration(page);
  await page.route('**/api/v1/auth/register', async (route) => {
    codes.push(route.request().postDataJSON().invitation_code);
    if (codes.length === 1) {
      await route.fulfill({
        status: 422,
        json: { detail: [{ loc: ['body', 'invitation_code'], msg: 'Invalid invitation code' }] },
      });
      return;
    }
    await route.fulfill({ status: 201, json: user });
  });
  await page.getByLabel('Password', { exact: true }).fill('test-registration');
  await page.getByLabel('Confirm password').fill('test-registration');
  const invitation = page.getByLabel('Invitation code', { exact: true });
  const submit = page.getByRole('button', { name: 'Create account', exact: true });
  await invitation.fill('  Bad-Code  ');
  await submit.click();
  await expect(invitation).toHaveAccessibleDescription(
    'The service rejected this value. Check this field.',
  );
  await expect(invitation).toHaveAttribute('aria-invalid', 'true');
  await expect(page).toHaveURL(/\/register$/);
  await invitation.fill('Valid-Code');
  await submit.click();
  await expect(page).toHaveURL(/\/login\?registered=true$/);
  expect(codes).toEqual(['Bad-Code', 'Valid-Code']);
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
  await page.getByLabel('First name', { exact: true }).fill('   ');
  await page.getByLabel('Last name').fill('Morgan');
  await page.getByLabel('Username').fill('river.ops');
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Phone').fill('12345');
  const password = page.getByLabel('Password', { exact: true });
  const repeat = page.getByLabel('Confirm password');
  await password.fill('river.ops-demo');
  await repeat.fill('test-mismatch');
  const submit = page.getByRole('button', { name: 'Create account', exact: true });
  await submit.click();
  await expect(page.getByText('This field is required.')).toBeVisible();
  await expect(page.getByText('Your password cannot contain your username.')).toBeVisible();
  await expect(page.getByText('Passwords do not match.')).toBeVisible();
  expect(submissions).toBe(0);

  await page.getByLabel('First name', { exact: true }).fill('River');
  await password.fill('test-mismatch');
  await expect(page.getByText('Passwords do not match.')).toBeHidden();
  await page.getByRole('button', { name: 'Show password confirmation' }).click();
  await expect(repeat).toHaveAttribute('type', 'text');

  await submit.click();
  await expect(page.locator('#phone-number-error')).toBeVisible();
  await page.getByLabel('Phone').fill('123456');
  await submit.click();
  await expect(page).toHaveURL(/\/login\?registered=true$/);
  expect(submissions).toBe(2);
});

test('keeps the session in the current tab and clears it on sign-out', async ({ page }) => {
  await signIn(page);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
  expect(await page.evaluate(() => sessionStorage.length)).toBe(1);
  expect(await page.evaluate(() => sessionStorage.getItem('dispatch.access_token'))).toBeTruthy();

  await page.reload();
  await expect(page).toHaveURL(/\/notifications$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();

  const menuButton = page.getByRole('button', { name: 'Menu' });
  if (await menuButton.isVisible()) {
    await menuButton.click();
  }
  await page.getByRole('button', { name: 'Sign out' }).click();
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
  await page.locator('main').getByRole('link', { name: 'New' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'New notification' })).toBeVisible();
  const submit = page.getByRole('button', { name: 'Send', exact: true });
  await page.getByLabel('Title').fill('   ');
  await page.getByRole('textbox', { name: 'Message', exact: true }).fill('x'.repeat(1001));
  await submit.click();
  await expect(page.locator('#notification-title-error')).toHaveText('This field is required.');
  await expect(page.locator('#notification-content-error')).toHaveText(
    'Use at most 1000 characters.',
  );
  await page.getByText('SMS', { exact: true }).click();
  await expect(page.getByRole('radio', { name: /SMS/ })).toBeChecked();
  await page.getByLabel('Title').fill('Arrival window');
  await page
    .getByRole('textbox', { name: 'Message', exact: true })
    .fill('The loading bay is available from 2:20 to 3:05 p.m.');
  await submit.click();
  await expect(page.getByText('Add at least one recipient.')).toBeVisible();
  await page.getByRole('textbox', { name: 'Phone', exact: true }).fill('+1 202 555 0142');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await submit.click();

  await expect(page).toHaveURL(/\/notifications$/);
  const deliveryToast = page.getByText('1 delivery completed.');
  await expect(deliveryToast).toBeVisible();
  await page.getByRole('button', { name: 'Close notification' }).click();
  await expect(deliveryToast).toBeHidden();
});

test('pastes and edits 1,000 email recipient tags without sending until requested', async ({
  page,
}) => {
  const attempts: unknown[] = [];
  await page.route('**/api/v1/notifications', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.fallback();
      return;
    }
    attempts.push(route.request().postDataJSON());
    await route.fulfill({
      status: 429,
      headers: { 'Retry-After': '60' },
      json: { detail: 'Recipient quota exceeded' },
    });
  });
  await signIn(page);
  await page.locator('main').getByRole('link', { name: 'New' }).click();
  await page.getByLabel('Title').fill('  Arrival window  ');
  await page.getByRole('textbox', { name: 'Message', exact: true }).fill('  A test message.  ');
  const input = page.getByRole('textbox', { name: 'Email', exact: true });
  const send = page.getByRole('button', { name: 'Send', exact: true });
  const add = page.getByRole('button', { name: 'Add', exact: true });
  const recipients = page.getByRole('list', { name: 'Recipients' });
  const addresses = Array.from({ length: 1000 }, (_, index) => `recipient${index}@example.test`);
  const remove = (email: string) =>
    recipients.getByRole('button', { name: `Remove ${email}`, exact: true });

  await input.fill('malformed-draft');
  await input.evaluate(
    (element, text) => {
      const clipboardData = new DataTransfer();
      clipboardData.setData('text/plain', text);
      element.dispatchEvent(
        new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }),
      );
    },
    ` , ${addresses.join(',\n ')}, ${addresses[0].toUpperCase()}, not-an-email, ,`,
  );

  await expect(recipients.getByRole('listitem')).toHaveCount(1000);
  await expect(input).toHaveAttribute('autocomplete', 'off');
  await expect(page.getByText('1000 recipients', { exact: true })).toBeVisible();
  await expect(page.getByText('1 duplicate skipped.', { exact: true })).toBeVisible();
  await expect(
    page.getByText('2 invalid email addresses. Correct or remove them.', { exact: true }),
  ).toBeVisible();
  await expect(input).toHaveValue('malformed-draft, not-an-email');
  expect(await recipients.evaluate((list) => list.scrollHeight > list.clientHeight)).toBe(true);
  expect(attempts).toEqual([]);
  await send.click();
  await expect(input).toHaveValue('malformed-draft, not-an-email');
  await expect(recipients.getByRole('listitem')).toHaveCount(1000);
  expect(attempts).toEqual([]);

  await expect(remove(addresses[0])).toHaveText('×');
  await remove(addresses[0]).focus();
  await remove(addresses[0]).press('Enter');
  await expect(remove(addresses[0])).toHaveCount(0);
  await expect(input).toBeFocused();
  await expect(page.getByText('999 recipients', { exact: true })).toBeVisible();
  await input.fill('fixed@example.test, RECIPIENT1@EXAMPLE.TEST');
  await add.click();
  await expect(input).toHaveValue('');
  await expect(page.getByText('1 duplicate skipped.', { exact: true })).toBeVisible();
  await expect(page.getByText('1000 recipients', { exact: true })).toBeVisible();
  expect(attempts).toEqual([]);

  await send.click();
  await expect(page.getByRole('alert')).toHaveText(
    'Recipient quota exceeded. Try again in 1 minute.',
  );
  expect(attempts).toEqual([
    {
      title: 'Arrival window',
      content: 'A test message.',
      channel: 'EMAIL',
      destinations: [...addresses.slice(1), 'fixed@example.test'],
    },
  ]);
  await expect(recipients.getByRole('listitem')).toHaveCount(1000);
  await expect(remove('fixed@example.test')).toBeAttached();
  await expect(page.getByText('1000 recipients', { exact: true })).toBeVisible();
});

test('adds single email recipient tags with Enter and comma', async ({ page }) => {
  const attempts: unknown[] = [];
  page.on('request', (request) => {
    if (
      new URL(request.url()).pathname === '/api/v1/notifications' &&
      request.method() === 'POST'
    ) {
      attempts.push(request.postDataJSON());
    }
  });
  await signIn(page);
  await page.locator('main').getByRole('link', { name: 'New' }).click();
  await page.getByLabel('Title').fill('Arrival window');
  await page.getByRole('textbox', { name: 'Message', exact: true }).fill('A test message.');
  const input = page.getByRole('textbox', { name: 'Email', exact: true });
  await input.fill('not-an-email');
  await input.press('Enter');
  await expect(page.getByText('Enter a valid email address.', { exact: true })).toBeVisible();
  await expect(input).toHaveValue('not-an-email');
  await expect(page.getByText('0 recipients', { exact: true })).toBeVisible();
  await input.fill('  one@example.test  ');
  await input.press('Enter');
  await expect(page.getByText('1 recipient', { exact: true })).toBeVisible();
  await expect(input).toHaveValue('');
  await input.fill('two@example.test');
  await input.press(',');
  await expect(input).toHaveValue('');
  await expect(page.getByText('2 recipients', { exact: true })).toBeVisible();
  const recipients = page.getByRole('list', { name: 'Recipients' });
  await expect(recipients.getByRole('listitem')).toHaveText([
    'one@example.test ×',
    'two@example.test ×',
  ]);
  expect(attempts).toEqual([]);
});

for (const { selection, draft, start, pasted, expected } of [
  {
    selection: 'entire',
    draft: 'not-an-email',
    start: 0,
    pasted: 'one@example.test, two@example.test',
    expected: ['one@example.test ×', 'two@example.test ×'],
  },
  {
    selection: 'partial',
    draft: 'alice@old.test',
    start: 'alice@'.length,
    pasted: 'example.test, bob@example.test',
    expected: ['alice@example.test ×', 'bob@example.test ×'],
  },
]) {
  test(`replaces the ${selection} draft selection when pasting email recipient tags`, async ({
    page,
  }) => {
    await signIn(page);
    await page.locator('main').getByRole('link', { name: 'New' }).click();
    const input = page.getByRole('textbox', { name: 'Email', exact: true });
    await input.fill(draft);
    await input.evaluate(
      (element: HTMLInputElement, { start, pasted }) => {
        element.setSelectionRange(start, element.value.length);
        const clipboardData = new DataTransfer();
        clipboardData.setData('text/plain', pasted);
        element.dispatchEvent(
          new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }),
        );
      },
      { start, pasted },
    );

    await expect(input).toHaveValue('');
    await expect(page.getByRole('list', { name: 'Recipients' }).getByRole('listitem')).toHaveText(
      expected,
    );
    await expect(page.getByText('Enter a valid email address.')).toBeHidden();
  });
}

test('preserves single-entry validation and removal for Push recipients', async ({ page }) => {
  await signIn(page);
  await page.locator('main').getByRole('link', { name: 'New' }).click();
  await page.getByText('Push', { exact: true }).click();
  const input = page.getByRole('textbox', { name: 'Device token', exact: true });
  await input.fill('short');
  await input.press(',');
  await expect(input).toHaveValue('short,');
  await input.press('Enter');
  await expect(
    page.getByText('The device token must be at least 32 characters long.'),
  ).toBeVisible();
  const token = 'x'.repeat(32);
  await input.fill(token);
  await input.press('Enter');
  await expect(input).toHaveValue('');
  const remove = page.getByRole('button', { name: `Remove ${token}` });
  await expect(remove).toHaveText('Remove');
  await remove.click();
  await expect(remove).toHaveCount(0);
});

test('validates and trims notification edits before saving', async ({ page }) => {
  const notification = {
    id: '019acdd2-3f45-7000-8000-000000000021',
    title: 'Previous notice',
    content: 'Original message',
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
    expect(input).toEqual({ title: 'Updated notice', content: 'Original message' });
    await route.fulfill({ json: { ...notification, ...input } });
  });
  await signIn(page);

  const edit = page.getByRole('button', { name: 'Edit', exact: true });
  await edit.focus();
  await edit.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Edit notification' });
  const title = dialog.getByLabel('Title');
  await expect(title).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(edit).toBeFocused();
  await edit.press('Enter');
  await title.fill('x'.repeat(101));
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog.getByText('Use at most 100 characters.')).toBeVisible();
  expect(updates).toBe(0);

  await title.fill('  Updated notice  ');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Updated notice', { exact: true })).toBeVisible();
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

  const phone = page.getByLabel('Phone');
  const save = page.getByRole('button', { name: 'Save changes' });
  await phone.fill(' 123 ');
  await save.click();
  await expect(page.getByText('Use 5 to 30 characters.')).toBeVisible();
  expect(updates).toBe(0);
  await phone.fill(' 12345 ');
  await save.click();
  await expect(page.getByText('Profile updated.')).toBeVisible();
  await expect(save).toBeDisabled();
  expect(updates).toBe(1);

  await page.getByRole('button', { name: 'Deactivate account', exact: true }).click();
  const confirmation = page.getByLabel(/to confirm/);
  const remove = page.getByRole('button', { name: 'Deactivate', exact: true });
  await confirmation.fill('another-user');
  await remove.click();
  await expect(page.getByText('The username does not match.')).toBeVisible();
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
    destination: `+1202555${String(index).padStart(5, '0')}`,
    delivery_status: index % 10 === 0 ? 'FAILED' : index % 4 === 0 ? 'PENDING' : 'SENT',
  }));
  const notification = {
    id: '019acdd2-3f45-7000-8000-000000000020',
    title: 'Operations notice',
    content: 'Message for multiple recipients.',
    channel: 'SMS',
    created_by: { id: user.id, username: user.username },
    created_at: '2026-11-24T18:00:00Z',
    updated_at: '2026-11-24T18:00:00Z',
    deliveries,
  };

  await page.unroute('**/api/**');
  await mockApi(page, [notification]);
  await signIn(page);

  await expect(page.getByText('120 deliveries')).toBeVisible();
  const viewDeliveries = page.getByRole('button', { name: 'View deliveries' });
  await viewDeliveries.focus();
  await viewDeliveries.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Deliveries for “Operations notice”' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Close' })).toBeFocused();
  await expect(dialog.locator('.delivery-detail-row')).toHaveCount(50);
  await expect(dialog.getByText('1–50 of 120')).toBeVisible();
  await expect(dialog.getByText(deliveries[0].destination)).toBeVisible();
  await expect(dialog.getByText(deliveries[0].id)).toBeVisible();

  await dialog.getByRole('button', { name: 'Next' }).click();
  await expect(dialog.getByText('51–100 of 120')).toBeVisible();
  await expect(dialog.getByText(deliveries[50].destination)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(viewDeliveries).toBeFocused();

  const remove = page.getByRole('button', { name: 'Delete', exact: true });
  await remove.focus();
  await remove.press('Enter');
  const confirmation = page.getByRole('alertdialog');
  await expect(confirmation.getByRole('button', { name: 'Keep' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(confirmation).toBeHidden();
  await expect(remove).toBeFocused();
});

test('retries the failed notification page', async ({ page }) => {
  const notification = {
    id: '019acdd2-3f45-7000-8000-000000000020',
    title: 'First page',
    content: 'Test message',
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
        items: [{ ...notification, title: offset === 8 ? 'Second page' : notification.title }],
      },
    });
  });
  await signIn(page);
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByText('Second page', { exact: true })).toBeVisible();
  expect(secondPageAttempts).toBe(2);
});
