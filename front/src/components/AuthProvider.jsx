import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { getSession, onAuthChange, signOut as doSignOut } from '../lib/auth.js';
import { api, ApiError } from '../lib/api.js';

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

// status: 'loading' | 'out'(로그아웃) | 'needs_profile' | 'ready' | 'error'
export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [status, setStatus] = useState('loading');

  const loadProfile = useCallback(async (s) => {
    if (!s) {
      setProfile(null);
      setStatus('out');
      return;
    }
    setStatus('loading');
    try {
      const { profile: p } = await api.get('/me');
      setProfile(p);
      setStatus('ready');
    } catch (e) {
      if (e instanceof ApiError && e.code === 'profile_required') {
        setProfile(null);
        setStatus('needs_profile');
      } else if (e instanceof ApiError && e.code === 'unauthorized') {
        await doSignOut();
      } else {
        setStatus('error');
      }
    }
  }, []);

  useEffect(() => {
    let alive = true;
    getSession().then((s) => {
      if (!alive) return;
      setSession(s);
      loadProfile(s);
    });
    const off = onAuthChange((s) => {
      setSession(s);
      loadProfile(s);
    });
    return () => {
      alive = false;
      off();
    };
  }, [loadProfile]);

  const value = {
    session,
    profile,
    status,
    refreshProfile: () => loadProfile(session),
    signOut: doSignOut,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
