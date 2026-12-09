import { Link } from 'react-router-dom';
import { useAuthStore } from '../store/authStore.js';

export default function TopBar({ title }) {
  const { user, logout } = useAuthStore();
  return (
    <header className="flex items-center justify-between bg-brand px-4 py-3">
      <div>
        <h1 className="text-lg font-bold leading-tight">{title}</h1>
        <p className="text-xs">{user?.name}</p>
      </div>
      <div className="flex items-center gap-2">
        {['RIDER', 'CAPTAIN'].includes(user?.role) && (
          <Link to="/support" className="rounded-lg bg-white px-3 py-2 text-sm font-semibold">
            Support
          </Link>
        )}
        <button
          onClick={logout}
          className="rounded-lg bg-ink px-3 py-2 text-sm font-semibold text-white"
        >
          Logout
        </button>
      </div>
    </header>
  );
}
