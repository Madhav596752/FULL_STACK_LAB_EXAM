import { useAuthStore } from '../store/authStore.js';

export default function TopBar({ title }) {
  const { user, logout } = useAuthStore();
  return (
    <header className="flex items-center justify-between bg-brand px-4 py-3">
      <div>
        <h1 className="text-lg font-bold leading-tight">{title}</h1>
        <p className="text-xs">{user?.name}</p>
      </div>
      <button
        onClick={logout}
        className="rounded-lg bg-ink px-3 py-2 text-sm font-semibold text-white"
      >
        Logout
      </button>
    </header>
  );
}
