import { Link } from 'react-router-dom';
import { useAuthStore } from '../store/authStore.js';

export default function TopBar({ title }) {
  const { user, logout } = useAuthStore();
  const isRiderOrCaptain = ['RIDER', 'CAPTAIN'].includes(user?.role);
  const homePath = user?.role === 'CAPTAIN' ? '/captain' : user?.role === 'ADMIN' ? '/admin' : '/';

  return (
    <header className="flex flex-wrap items-center justify-between gap-2 bg-brand px-4 py-3">
      <div>
        <Link to={homePath} className="text-lg font-bold leading-tight hover:underline">
          {title}
        </Link>
        <p className="text-xs">{user?.name}</p>
      </div>
      <nav className="flex flex-wrap items-center gap-1.5" aria-label="Navigation">
        {isRiderOrCaptain && (
          <>
            <Link to={homePath} className="rounded-lg bg-white/80 px-2.5 py-1.5 text-xs font-semibold">
              Home
            </Link>
            <Link to="/history" className="rounded-lg bg-white/80 px-2.5 py-1.5 text-xs font-semibold">
              History
            </Link>
            {user?.role === 'CAPTAIN' && (
              <Link
                to="/captain/earnings"
                className="rounded-lg bg-white/80 px-2.5 py-1.5 text-xs font-semibold"
              >
                Earnings
              </Link>
            )}
            <Link to="/wallet" className="rounded-lg bg-white/80 px-2.5 py-1.5 text-xs font-semibold">
              Wallet
            </Link>
            <Link to="/support" className="rounded-lg bg-white px-2.5 py-1.5 text-xs font-semibold">
              Support
            </Link>
          </>
        )}
        <button
          onClick={logout}
          className="rounded-lg bg-ink px-2.5 py-1.5 text-xs font-semibold text-white"
        >
          Logout
        </button>
      </nav>
    </header>
  );
}
