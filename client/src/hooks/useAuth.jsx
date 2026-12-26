import { useState, useEffect, createContext, useContext } from 'react';
import { api } from '../services/api.js';

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('kb_token');
    if (!token) { setLoading(false); return; }
    api.me()
      .then((d) => setUser(d.user))
      .catch(() => localStorage.removeItem('kb_token'))
      .finally(() => setLoading(false));
  }, []);

  async function login(email, password) {
    const d = await api.login({ email, password });
    localStorage.setItem('kb_token', d.token);
    setUser(d.user);
    return d.user;
  }

  async function signup(email, password, name) {
    const d = await api.signup({ email, password, name });
    localStorage.setItem('kb_token', d.token);
    setUser(d.user);
    return d.user;
  }

  function logout() {
    localStorage.removeItem('kb_token');
    setUser(null);
  }

  return (
    <AuthCtx.Provider value={{ user, loading, login, signup, logout }}>
      {children}
    </AuthCtx.Provider>
  );
}

export function useAuth() {
  return useContext(AuthCtx);
}
