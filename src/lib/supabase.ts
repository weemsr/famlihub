import { createClient, type User } from '@supabase/supabase-js';

const envUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const envKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

// In production a missing URL/key is a deploy-time misconfiguration — fail
// loudly instead of silently booting against a dummy Supabase. In dev we
// still fall back so the app can render while you fill in .env.local.
if (process.env.NODE_ENV === 'production' && (!envUrl || !envKey)) {
  throw new Error(
    'NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY must be set in production.'
  );
}

const supabaseUrl = envUrl || 'https://dummy.supabase.co';
const supabaseAnonKey = envKey || 'dummy_key';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

/*
 * Offline support.
 *
 * The service worker can replay the last lists that were loaded, but only if
 * the app still asks for them. Left alone, supabase-js doesn't: with no network
 * and an access token older than an hour, getSession() and getUser() each retry
 * the token refresh with backoff for up to 30 seconds and then report "no
 * user", so every page would sit on a spinner and then render empty — and the
 * app would show the login screen to someone who is signed in.
 *
 * So while the browser reports it is offline, these two calls answer at once:
 * getUser() with the last user seen on this device, getSession() with no
 * session (requests then go out with the public key, fail, and the service
 * worker answers from its cache). Online, both behave exactly as before, except
 * that a getUser() which fails on the network also falls back to the last user.
 * Nothing here grants access to anything: it only decides whether to *ask*.
 */
const LAST_USER_KEY = 'famli.lastUser';

export const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

/** Record who is signed in on this device, or clear it on sign-out. */
export function rememberUser(user: { id: string; email?: string | null } | null): void {
  try {
    if (user) window.localStorage.setItem(LAST_USER_KEY, JSON.stringify({ id: user.id, email: user.email ?? null }));
    else window.localStorage.removeItem(LAST_USER_KEY);
  } catch { /* private mode / storage disabled: offline mode just won't engage */ }
}

export function lastKnownUser(): User | null {
  try {
    const raw = typeof window === 'undefined' ? null : window.localStorage.getItem(LAST_USER_KEY);
    const parsed = raw ? (JSON.parse(raw) as { id?: unknown; email?: unknown }) : null;
    if (!parsed || typeof parsed.id !== 'string' || !parsed.id) return null;
    return { id: parsed.id, email: typeof parsed.email === 'string' ? parsed.email : undefined } as User;
  } catch {
    return null;
  }
}

const isNetworkFailure = (error: unknown) =>
  !!error && typeof error === 'object' && (error as { name?: string }).name === 'AuthRetryableFetchError';

const auth = supabase.auth;
const realGetSession = auth.getSession.bind(auth);
const realGetUser = auth.getUser.bind(auth);

auth.getSession = (async () =>
  isOffline() ? { data: { session: null }, error: null } : realGetSession()
) as typeof auth.getSession;

auth.getUser = (async (jwt?: string) => {
  if (!jwt && isOffline()) {
    const user = lastKnownUser();
    if (user) return { data: { user }, error: null };
  }
  const result = await realGetUser(jwt);
  if (!jwt && !result.data.user && isNetworkFailure(result.error)) {
    const user = lastKnownUser();
    if (user) return { data: { user }, error: null };
  }
  return result;
}) as typeof auth.getUser;
