import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CmsAuthError,
  accessToken,
  isAdmin,
  isConfigured,
  loadSession,
  signIn,
  signOut,
} from './cms-auth';

/** A JWT whose payload carries `claims` (unsigned; only the payload is read). */
function fakeJwt(claims: object): string {
  const b64 = btoa(JSON.stringify(claims))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `header.${b64}.sig`;
}

function okResponse(body: unknown): Response {
  return { ok: true, status: 200, json: () => Promise.resolve(body) } as Response;
}

const fetchMock = vi.fn();

beforeEach(() => {
  signOut();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('VITE_SUPABASE_URL', 'https://proj.supabase.co');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  signOut();
});

describe('isAdmin', () => {
  const session = (token: string) => ({
    accessToken: token,
    refreshToken: 'r',
    expiresAt: Date.now() + 3_600_000,
    email: 'a@qyne.one',
  });

  it('is true only for app_metadata.role === admin', () => {
    expect(isAdmin(session(fakeJwt({ app_metadata: { role: 'admin' } })))).toBe(
      true,
    );
  });

  it('is false for any other role', () => {
    expect(isAdmin(session(fakeJwt({ app_metadata: { role: 'coach' } })))).toBe(
      false,
    );
  });

  it('is false when the token has no app_metadata', () => {
    expect(isAdmin(session(fakeJwt({ sub: 'u1' })))).toBe(false);
  });

  it('ignores a client-writable user_metadata role', () => {
    expect(
      isAdmin(session(fakeJwt({ user_metadata: { role: 'admin' } }))),
    ).toBe(false);
  });

  it('is false for a null session or an unreadable token', () => {
    expect(isAdmin(null)).toBe(false);
    expect(isAdmin(session('not-a-jwt'))).toBe(false);
  });
});

describe('isConfigured', () => {
  it('is false without the Supabase env', () => {
    vi.unstubAllEnvs();
    expect(isConfigured()).toBe(false);
  });

  it('is true with both values set', () => {
    expect(isConfigured()).toBe(true);
  });
});

describe('signIn', () => {
  it('stores the session on success', async () => {
    fetchMock.mockResolvedValue(
      okResponse({
        access_token: fakeJwt({ app_metadata: { role: 'admin' } }),
        refresh_token: 'refresh-1',
        expires_in: 3600,
        user: { email: 'admin@qyne.one' },
      }),
    );

    const session = await signIn('admin@qyne.one', 'pw');

    expect(session.email).toBe('admin@qyne.one');
    expect(isAdmin(session)).toBe(true);
    expect(loadSession()?.refreshToken).toBe('refresh-1');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/auth/v1/token?grant_type=password');
    expect(init.body).toContain('admin@qyne.one');
  });

  it('throws a safe message on wrong credentials', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 400 } as Response);
    await expect(signIn('a@qyne.one', 'bad')).rejects.toThrow(CmsAuthError);
    await expect(signIn('a@qyne.one', 'bad')).rejects.toThrow(
      'Wrong email or password.',
    );
  });

  it('refuses to sign in when unconfigured', async () => {
    vi.unstubAllEnvs();
    await expect(signIn('a@qyne.one', 'pw')).rejects.toThrow(
      'not configured',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('accessToken', () => {
  it('is null when signed out', async () => {
    expect(await accessToken()).toBeNull();
  });

  it('returns the current token while it is still fresh', async () => {
    const token = fakeJwt({ app_metadata: { role: 'admin' } });
    fetchMock.mockResolvedValue(
      okResponse({
        access_token: token,
        refresh_token: 'r',
        expires_in: 3600,
        user: { email: 'a@qyne.one' },
      }),
    );
    await signIn('a@qyne.one', 'pw');
    fetchMock.mockClear();

    expect(await accessToken()).toBe(token);
    expect(fetchMock).not.toHaveBeenCalled(); // no refresh while fresh
  });

  it('refreshes a token that is about to expire', async () => {
    fetchMock.mockResolvedValue(
      okResponse({
        access_token: 'first',
        refresh_token: 'refresh-1',
        expires_in: 10, // inside the refresh skew: next read refreshes
        user: { email: 'a@qyne.one' },
      }),
    );
    await signIn('a@qyne.one', 'pw');

    fetchMock.mockResolvedValue(
      okResponse({
        access_token: 'second',
        refresh_token: 'refresh-2',
        expires_in: 3600,
        user: { email: 'a@qyne.one' },
      }),
    );
    expect(await accessToken()).toBe('second');
    const [url, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit];
    expect(url).toContain('grant_type=refresh_token');
    expect(init.body).toContain('refresh-1');
  });
});
