import { useState, type FormEvent, type ReactNode } from 'react';
import { useCmsAuth } from '../../hooks/useCmsAuth';

/**
 * Gates the CMS to a signed-in admin.
 *
 * Only an admin sees the CMS; everyone else gets a sign-in form or a plain
 * "not an admin" notice. This is the UX half of CMS-S1 — it decides what to
 * render. The server half (qyne-service's `AdminGuard`) is what actually
 * protects the data: every CMS request carries the token and is checked there,
 * so this gate failing open would still leak nothing.
 */
export function CmsGate({ children }: { children: ReactNode }) {
  const auth = useCmsAuth();

  if (auth.session && auth.admin) {
    return (
      <>
        <div className="flex items-center justify-end gap-3 border-b border-border bg-surface px-5 py-2 text-[13px] text-muted">
          <span className="truncate">{auth.session.email ?? 'Signed in'}</span>
          <button
            type="button"
            onClick={auth.signOut}
            className="rounded-md border border-border px-3 py-1 text-ink transition-colors hover:bg-surface-2"
          >
            Sign out
          </button>
        </div>
        {children}
      </>
    );
  }

  return <GateScreen auth={auth} />;
}

function GateScreen({ auth }: { auth: ReturnType<typeof useCmsAuth> }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void auth.signIn(email.trim(), password);
  };

  return (
    <div className="grid min-h-dvh place-items-center bg-bg px-5 text-ink">
      <div className="w-full max-w-[380px] rounded-2xl border border-border bg-surface p-7">
        <p className="label text-primary">QYNE CMS</p>
        <h1 className="mt-2 text-[22px] leading-tight font-medium tracking-[-0.02em]">
          {auth.session ? 'Admin access only' : 'Sign in'}
        </h1>

        {!auth.configured ? (
          <p className="mt-4 text-[14px] text-muted">
            Sign-in is not configured for this build. Set{' '}
            <code className="text-ink">VITE_SUPABASE_URL</code> and{' '}
            <code className="text-ink">VITE_SUPABASE_ANON_KEY</code>.
          </p>
        ) : auth.session && !auth.admin ? (
          <>
            <p className="mt-4 text-[14px] text-muted">
              You are signed in as{' '}
              <span className="text-ink">{auth.session.email ?? 'this account'}</span>
              , which is not an admin. Ask an admin to grant access, or sign in
              with a different account.
            </p>
            <button
              type="button"
              onClick={auth.signOut}
              className="mt-5 w-full rounded-md border border-border py-2.5 text-[14px] text-ink transition-colors hover:bg-surface-2"
            >
              Sign out
            </button>
          </>
        ) : (
          <form onSubmit={onSubmit} className="mt-5 flex flex-col gap-3">
            <label className="flex flex-col gap-1.5 text-[13px] text-muted">
              Email
              <input
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="rounded-md border border-border bg-bg px-3.5 py-2.5 text-[14px] text-ink outline-none focus:border-primary"
                required
              />
            </label>
            <label className="flex flex-col gap-1.5 text-[13px] text-muted">
              Password
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="rounded-md border border-border bg-bg px-3.5 py-2.5 text-[14px] text-ink outline-none focus:border-primary"
                required
              />
            </label>

            {auth.error ? (
              <p
                role="alert"
                className="rounded-md border border-danger/40 bg-danger/8 px-3.5 py-2.5 text-[13px] text-ink"
              >
                {auth.error}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={auth.busy}
              className="mt-1 rounded-md bg-primary py-2.5 text-[14px] font-medium text-bg transition-opacity disabled:opacity-60"
            >
              {auth.busy ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
