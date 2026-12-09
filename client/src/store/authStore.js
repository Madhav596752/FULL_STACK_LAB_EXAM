import { create } from 'zustand';
import { disconnectSocket } from '../api/socket.js';

function loadSaved() {
  try {
    return JSON.parse(localStorage.getItem('auth')) || {};
  } catch {
    return {};
  }
}

const saved = loadSaved();

export const useAuthStore = create((set) => ({
  token: saved.token || null,
  user: saved.user || null,
  setAuth: ({ token, user }) => {
    localStorage.setItem('auth', JSON.stringify({ token, user }));
    set({ token, user });
  },
  logout: () => {
    localStorage.removeItem('auth');
    disconnectSocket();
    set({ token: null, user: null });
  },
}));

// Where each role lands after login.
export const homeFor = (role) =>
  ({ RIDER: '/', CAPTAIN: '/captain', ADMIN: '/admin' })[role] || '/login';
