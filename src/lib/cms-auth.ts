/**
 * The CMS's sign-in, dependency-free.
 *
 * The CMS is a dev/staging-only tool and the site code-splits every page, so
 * we do not pull the full Supabase client into the bundle for one sign-in and
 * a bearer token. This talks to Supabase's GoTrue REST endpoints directly, the
 * same way `cms-api.ts` talks to the service.
 *
 * ## This gate is UX, not security
 *
 * It decides what the browser SHOWS. The server is what protects the data:
 * every CMS request carries the token below, and qyne-service's `AdminGuard`
 * checks `app_metadata.role` on the *verified* JWT (CMS-S1 / qyne-service#266).
 * A tampered session here buys nothing but a screen whose every call 403s. The
 * anon key is a public publishable key and authorises nothing by itself.
 */

const STORAGE_KEY = 'qyne.cms.session';
/** Refresh this long before expiry, so a request never rides a dead token. */
const REFRESH_SKEW_MS = 60_000;

/** Read lazily (not module-load consts), so the config is testable. */
function authUrl(): string {
  return (import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, '');
}
function anonKey(): string {
  return import.meta.env.VITE_SUPABASE_ANON_KEY ?? '';
}

export interface CmsSession {
  accessToken: string;
  refreshToken: string;
  /** Epoch ms the access token expires at. */
  expiresAt: number;
  email: string | null;
}

export class CmsAuthError extends Error {}

/** Whether this build has the Supabase config the sign-in needs. */
export function isConfigured(): boolean {
  return Boolean(authUrl() && anonKey());
}

/**
 * The session, held in memory and mirrored to `localStorage`. In-memory is the
 * source of truth so this works where `localStorage` is absent (SSR, tests);
 * `localStorage` only carries it across a reload. `undefined` means "not read
 * from storage yet".
 */
let cached: CmsSession | null | undefined = undefined;

function readStorage(): CmsSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as CmsSession;
    return typeof s?.accessToken === 'string' &&
      typeof s?.refreshToken === 'string'
      ? s
      : null;
  } catch {
    return null;
  }
}

function store(session: CmsSession | null): void {
  cached = session;
  try {
    if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // No localStorage (tests, private mode): the in-memory copy still stands.
  }
}

/** The current session, or `null` when signed out. */
export function loadSession(): CmsSession | null {
  if (cached === undefined) cached = readStorage();
  return cached;
}

async function tokenRequest(
  grant: 'password' | 'refresh_token',
  body: Record<string, unknown>,
): Promise<CmsSession> {
  let res: Response;
  try {
    res = await fetch(`${authUrl()}/auth/v1/token?grant_type=${grant}`, {
      method: 'POST',
      headers: { apikey: anonKey(), 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new CmsAuthError('Could not reach the sign-in service.');
  }
  if (!res.ok) {
    throw new CmsAuthError(
      res.status === 400
        ? 'Wrong email or password.'
        : `Sign-in failed (${res.status}).`,
    );
  }
  const data = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    user?: { email?: string };
  };
  if (!data.access_token || !data.refresh_token) {
    throw new CmsAuthError('Sign-in returned no session.');
  }
  const session: CmsSession = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
    email: data.user?.email ?? null,
  };
  store(session);
  return session;
}

/** Sign in with email and password. Throws `CmsAuthError` with a safe message. */
export function signIn(email: string, password: string): Promise<CmsSession> {
  if (!isConfigured()) {
    return Promise.reject(
      new CmsAuthError('Sign-in is not configured for this build.'),
    );
  }
  return tokenRequest('password', { email, password });
}

/** Forget the session. Local only; the token expires on its own server-side. */
export function signOut(): void {
  store(null);
}

/**
 * A valid access token for a CMS request, refreshing it when it is about to
 * expire. `null` when signed out or when a refresh fails (which signs out).
 */
export async function accessToken(): Promise<string | null> {
  const session = loadSession();
  if (!session) return null;
  if (session.expiresAt - Date.now() > REFRESH_SKEW_MS) {
    return session.accessToken;
  }
  try {
    const refreshed = await tokenRequest('refresh_token', {
      refresh_token: session.refreshToken,
    });
    return refreshed.accessToken;
  } catch {
    signOut();
    return null;
  }
}

/**
 * Whether the session's token names a platform admin
 * (`app_metadata.role === 'admin'`).
 *
 * Read from the token's own payload, not a stored flag, so it reflects the
 * real claim. The signature is NOT verified here — it does not need to be, as
 * the server verifies it on every call; this only decides what to render.
 */
export function isAdmin(session: CmsSession | null): boolean {
  if (!session) return false;
  const appMetadata = decodeClaim(session.accessToken, 'app_metadata') as {
    role?: string;
  } | null;
  return appMetadata?.role === 'admin';
}

/** One claim out of a JWT payload, or `null` if the token is unreadable. */
function decodeClaim(token: string, key: string): unknown {
  try {
    const payload = token.split('.')[1];
    if (!payload) return null;
    // base64url → base64, re-padded to a multiple of 4 (real JWTs are unpadded).
    const b64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const json = atob(padded);
    const claims = JSON.parse(json) as Record<string, unknown>;
    return claims[key] ?? null;
  } catch {
    return null;
  }
}
