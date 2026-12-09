import axios from 'axios';
import { useAuthStore } from '../store/authStore.js';

export const api = axios.create({ baseURL: import.meta.env.VITE_API_URL });

// Attach the login token to every request.
api.interceptors.request.use((config) => {
  const { token } = useAuthStore.getState();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// An expired token on a logged-in session sends the user back to login.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const { token, logout } = useAuthStore.getState();
    if (error.response?.status === 401 && token) logout();
    return Promise.reject(error);
  },
);

// Our server always answers errors as { success:false, error:{ code, message } }.
export const getErrorMessage = (error) =>
  error.response?.data?.error?.message || 'Cannot reach the server. Please try again.';

export const getErrorCode = (error) => error.response?.data?.error?.code;
