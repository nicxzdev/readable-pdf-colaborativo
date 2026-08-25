import { create } from 'zustand';
import type { User } from '../types';
import { api, getToken, setToken } from '../lib/api';

interface AuthState {
  user: User | null;
  loading: boolean;
  initialized: boolean;
  error: string | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  restore: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  loading: false,
  initialized: false,
  error: null,

  async login(email, password) {
    set({ loading: true, error: null });
    try {
      const { token, user } = await api.login(email, password);
      setToken(token);
      set({ user, loading: false });
    } catch (err) {
      set({ loading: false, error: (err as Error).message });
      throw err;
    }
  },

  logout() {
    setToken(null);
    set({ user: null });
  },

  async restore() {
    if (!getToken()) {
      set({ initialized: true });
      return;
    }
    try {
      const { user } = await api.me();
      set({ user, initialized: true });
    } catch {
      setToken(null);
      set({ user: null, initialized: true });
    }
  },
}));
