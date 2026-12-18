"use client";

import { useEffect, useState } from 'react';
import { supabase, isOffline, lastKnownUser, rememberUser } from '@/lib/supabase';
import type { Session } from '@supabase/supabase-js';

export default function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  // Signed in on this device, but offline so there is no live session to show
  // for it. The app renders read-only from what the service worker cached.
  const [offlineUser, setOfflineUser] = useState(false);

  // Auth fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    const applySession = () => supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (session) rememberUser(session.user);
      // No live session: stay in the app only if we're offline and someone was
      // signed in here. Online with no session means genuinely signed out.
      setOfflineUser(!session && isOffline() && lastKnownUser() !== null);
      setLoading(false);
    }).catch(() => {
      setOfflineUser(isOffline() && lastKnownUser() !== null);
      setLoading(false);
    });
    applySession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      setSession(session);
      if (session) {
        rememberUser(session.user);
        setOfflineUser(false);
      }
      if (event === 'SIGNED_OUT') {
        // Drop everything kept for offline use, so the next person to use this
        // device can't open the app offline and see the previous lists.
        rememberUser(null);
        setOfflineUser(false);
        navigator.serviceWorker?.controller?.postMessage({ type: 'SIGNED_OUT' });
      }
    });

    // Back online: swap the offline stand-in for the real session.
    window.addEventListener('online', applySession);
    return () => {
      subscription.unsubscribe();
      window.removeEventListener('online', applySession);
    };
  }, []);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    if (isSignUp) {
      const { data, error } = await supabase.auth.signUp({ email, password });
      if (error) {
        setMsg(error.message);
        return;
      }
      // If the Supabase project requires email confirmation, no session is
      // returned and the user must verify before signing in. Otherwise the
      // onAuthStateChange listener above picks up the new session.
      if (!data.session) {
        setMsg('Account created. Check your email to confirm, then sign in.');
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setMsg(error.message);
    }
  };

  if (loading) return <div className="container" style={{paddingTop: 100, textAlign: 'center'}}>Loading Family Hub... ✨</div>;

  if (!session && !offlineUser) {
    return (
      <div className="container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <form onSubmit={handleAuth} className="card" style={{ width: '100%', maxWidth: 400, marginTop: '20vh' }}>
          <h1 style={{textAlign: 'center'}}>Family Hub 🏠</h1>
          <p className="text-sm mb-4" style={{textAlign: 'center'}}>Sign in to access your shared lists.</p>
          
          {msg && <div style={{ color: 'var(--accent-color)', marginBottom: 16 }}>{msg}</div>}
          
          <input 
            type="email" 
            placeholder="Email" 
            className="input mb-4" 
            value={email} 
            onChange={e => setEmail(e.target.value)} 
            required 
          />
          <input 
            type="password" 
            placeholder="Password" 
            className="input mb-4" 
            value={password} 
            onChange={e => setPassword(e.target.value)} 
            required 
          />
          
          <button type="submit" className="btn mb-4">
            {isSignUp ? 'Sign Up' : 'Sign In'}
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => { setIsSignUp(!isSignUp); setMsg(''); }}
          >
            {isSignUp ? 'Already have an account? Sign In' : 'Need an account? Sign Up'}
          </button>
        </form>
      </div>
    );
  }

  return <>{children}</>;
}
