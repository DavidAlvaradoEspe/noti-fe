import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { vi } from 'vitest';
import { APP_CONFIG, appConfigValue } from '../config/app-config';
import { UserPrivate } from '../http/api-models';
import { authInterceptor } from './auth.interceptor';
import { AuthService } from './auth.service';

const storageKey = 'dispatch.access_token';
const base = appConfigValue.apiBaseUrl;
const profile: UserPrivate = {
  id: '019acdd2-3f45-7000-8000-000000000001',
  username: 'test-user',
  first_name: 'Test',
  last_name: 'Account',
  email: 'test@example.com',
  phone_number: '00000',
  is_active: true,
};

function encode(text: string): string {
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function token(subject = profile.id): string {
  const header = encode('{"alg":"HS256"}');
  const payload = encode(JSON.stringify({ sub: subject, exp: Date.now() / 1000 + 3600 }));
  return `${header}.${payload}.${encode('test signature')}`;
}

describe('AuthService session isolation', () => {
  let http: HttpTestingController;
  const navigate = vi.fn().mockResolvedValue(true);

  beforeEach(() => {
    sessionStorage.removeItem(storageKey);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: APP_CONFIG, useValue: appConfigValue },
        { provide: Router, useValue: { navigate } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    TestBed.inject(AuthService).logout();
    navigate.mockClear();
    http.verify();
  });

  async function signIn(auth: AuthService, accessToken: string): Promise<void> {
    const result = firstValueFrom(auth.login(profile.email, 'test-only'));
    http.expectOne(`${base}/auth/token`).flush({ access_token: accessToken });
    http.expectOne(`${base}/users/me`).flush(profile);
    await result;
  }

  it('cancels a shared restoration when a new session starts', async () => {
    sessionStorage.setItem(storageKey, token('old'));
    const auth = TestBed.inject(AuthService);
    const restoreA = firstValueFrom(auth.restoreSession());
    const restoreB = firstValueFrom(auth.restoreSession());
    const restoring = http.expectOne(`${base}/users/me`);

    await signIn(auth, token());

    expect(restoring.cancelled).toBe(true);
    expect(await restoreA).toBe(false);
    expect(await restoreB).toBe(false);
    expect(auth.isAuthenticated()).toBe(true);
  });

  it('cancels an old profile save and ignores an old request’s 401', async () => {
    const auth = TestBed.inject(AuthService);
    const accessToken = token();
    await signIn(auth, accessToken);
    const save = firstValueFrom(auth.updateProfile({ first_name: 'Changed' }), {
      defaultValue: null,
    });
    const saving = http.expectOne(`${base}/users/${profile.id}`);
    const oldRequest = firstValueFrom(TestBed.inject(HttpClient).get(`${base}/notifications`));
    const notifications = http.expectOne(`${base}/notifications`);

    auth.logout();
    await signIn(auth, accessToken);
    notifications.flush(null, { status: 401, statusText: 'Unauthorized' });

    await expect(oldRequest).rejects.toMatchObject({ status: 401 });
    expect(await save).toBeNull();
    expect(saving.cancelled).toBe(true);
    expect(auth.isAuthenticated()).toBe(true);
  });

  it.each([
    ['missing signature', () => token().split('.').slice(0, 2).join('.')],
    ['invalid header', () => `abc.${token().split('.').slice(1).join('.')}`],
    [
      'non-finite expiration',
      () => `${encode('{"alg":"HS256"}')}.${encode('{"exp":1e999}')}.dGVzdA`,
    ],
  ])('rejects stored tokens with %s', async (_, makeToken) => {
    sessionStorage.setItem(storageKey, makeToken());
    const auth = TestBed.inject(AuthService);
    expect(await firstValueFrom(auth.restoreSession())).toBe(false);
    expect(sessionStorage.getItem(storageKey)).toBeNull();
    http.expectNone(`${base}/users/me`);
  });
});
