import { useCallback, useEffect, useState } from 'react';
import {
  fetchUserProfile,
  loginUser,
  registerAccount,
  registerVolunteer,
  setUnauthorizedHandler,
} from '../api/client';
import { AUTH_STORAGE_KEY, AuthContext } from './authUtils';

function isTokenExpired(token) {
  if (!token || typeof token !== 'string') return true;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(base64));
    if (typeof payload.exp === 'number') {
      return Date.now() >= payload.exp * 1000;
    }
    return false;
  } catch {
    return false;
  }
}

function loadStoredAuth() {
  for (const storage of [localStorage, sessionStorage]) {
    try {
      const raw = storage.getItem(AUTH_STORAGE_KEY);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (parsed?.token && parsed?.user) {
        if (isTokenExpired(parsed.token)) {
          storage.removeItem(AUTH_STORAGE_KEY);
          return { session: null, expired: true };
        }
        return { session: parsed, expired: false };
      }
    } catch {
      // Ignore malformed storage entries
    }
  }
  return { session: null, expired: false };
}

function clearAllAuthStorage() {
  try {
    localStorage.removeItem(AUTH_STORAGE_KEY);
  } catch {
    // Ignore
  }
  try {
    sessionStorage.removeItem(AUTH_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function AuthProvider({ children }) {
  const [initial] = useState(() => loadStoredAuth());
  const [auth, setAuth] = useState(initial.session);
  const [sessionExpired, setSessionExpired] = useState(initial.expired);
  const [initializing, setInitializing] = useState(Boolean(initial.session));

  const persistSession = useCallback((session, rememberMe = true) => {
    clearAllAuthStorage();
    setAuth(session);
    setSessionExpired(false);
    if (!session) return;

    const targetStorage = rememberMe ? localStorage : sessionStorage;
    try {
      targetStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, []);

  const logout = useCallback(({ expired = false } = {}) => {
    clearAllAuthStorage();
    setAuth(null);
    setSessionExpired(expired);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      logout({ expired: true });
    });
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  useEffect(() => {
    let active = true;

    async function verifyStoredSession() {
      if (!auth?.token || !auth?.user?.userId) {
        if (active) setInitializing(false);
        return;
      }

      if (isTokenExpired(auth.token)) {
        if (active) {
          logout({ expired: true });
          setInitializing(false);
        }
        return;
      }

      try {
        const res = await fetchUserProfile(auth.user.userId, auth.token);
        if (active && res?.user) {
          setAuth((prev) => (prev ? { ...prev, user: res.user } : prev));
        }
      } catch (err) {
        if (active && (err.status === 401 || err.status === 403)) {
          logout({ expired: true });
        }
      } finally {
        if (active) setInitializing(false);
      }
    }

    verifyStoredSession();
    return () => {
      active = false;
    };
    // Run only once on mount for initial stored session
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const login = useCallback(
    async ({ email, password, rememberMe = true }) => {
      const res = await loginUser({ email, password });
      const session = { token: res.token, user: res.user };
      persistSession(session, rememberMe);
      return res.user;
    },
    [persistSession]
  );

  const register = useCallback(
    async ({ name, email, password, role, phone, location, interest }) => {
      const res =
        role === 'Volunteer'
          ? await registerVolunteer({ name, email, phone, interest, location, password })
          : await registerAccount({ name, email, password, role, phone, location, interest });

      const userObj = res.user || res.volunteer;
      const session = { token: res.token, user: userObj };
      persistSession(session, true);
      return userObj;
    },
    [persistSession]
  );

  const clearSessionExpired = useCallback(() => {
    setSessionExpired(false);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        auth,
        user: auth?.user || null,
        token: auth?.token || null,
        role: auth?.user?.role || null,
        isAuthenticated: Boolean(auth?.token && auth?.user),
        initializing,
        sessionExpired,
        clearSessionExpired,
        login,
        register,
        logout,
        persistSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
