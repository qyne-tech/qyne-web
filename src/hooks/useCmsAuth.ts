import { useCallback, useState } from 'react';
import {
  isAdmin,
  isConfigured,
  loadSession,
  signIn as doSignIn,
  signOut as doSignOut,
  type CmsSession,
} from '../lib/cms-auth';

export interface CmsAuth {
  session: CmsSession | null;
  /** Signed in AND the token names an admin. The only state the CMS renders in. */
  admin: boolean;
  /** Whether this build has Supabase configured at all. */
  configured: boolean;
  error: string | null;
  busy: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => void;
}

/** Session state for the CMS gate: who is signed in, and whether they're admin. */
export function useCmsAuth(): CmsAuth {
  const [session, setSession] = useState<CmsSession | null>(() => loadSession());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const signIn = useCallback(async (email: string, password: string) => {
    setBusy(true);
    setError(null);
    try {
      setSession(await doSignIn(email, password));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  }, []);

  const signOut = useCallback(() => {
    doSignOut();
    setSession(null);
    setError(null);
  }, []);

  return {
    session,
    admin: isAdmin(session),
    configured: isConfigured(),
    error,
    busy,
    signIn,
    signOut,
  };
}
