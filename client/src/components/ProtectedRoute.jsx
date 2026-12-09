import { Navigate } from 'react-router-dom';
import { homeFor, useAuthStore } from '../store/authStore.js';

// Keeps logged-out users on /login and sends users with the wrong role to their own home page.
// The server checks roles again on every API call, this is only for navigation.
export default function ProtectedRoute({ roles, children }) {
  const { token, user } = useAuthStore();
  if (!token || !user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) return <Navigate to={homeFor(user.role)} replace />;
  return children;
}
