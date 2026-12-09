import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { api, getErrorMessage } from '../../api/client.js';
import TopBar from '../../components/TopBar.jsx';
import Disclaimer from '../../components/Disclaimer.jsx';

const FILTERS = [
  { label: 'All', value: undefined },
  { label: 'Pending', value: 'false' },
  { label: 'Approved', value: 'true' },
];

// Phase 1 admin: captain approvals only. Live map, KPIs and settings come in Phase 4.
export default function AdminPage() {
  const [filter, setFilter] = useState(FILTERS[1]);
  const [captains, setCaptains] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { limit: 100 };
      if (filter.value) params.approved = filter.value;
      const { data } = await api.get('/admin/captains', { params });
      setCaptains(data.data.items);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    load();
  }, [load]);

  async function setApproval(captain, approved) {
    try {
      await api.patch(`/admin/captains/${captain.id}`, { approved });
      toast.success(approved ? 'Captain approved' : 'Captain blocked');
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  return (
    <div className="min-h-dvh bg-gray-50">
      <TopBar title="Admin console" />
      <main className="mx-auto max-w-4xl p-4">
        <h2 className="mb-3 text-lg font-bold">Captain approvals</h2>

        <div className="mb-4 flex gap-2">
          {FILTERS.map((item) => (
            <button
              key={item.label}
              onClick={() => setFilter(item)}
              className={`rounded-full border px-4 py-1 text-sm font-semibold ${
                filter === item ? 'border-ink bg-brand' : 'border-gray-300 bg-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {loading && <p className="animate-pulse py-8 text-center text-gray-500">Loading…</p>}
        {error && (
          <div className="py-8 text-center">
            <p className="mb-3 text-danger">{error}</p>
            <button onClick={load} className="rounded-lg bg-brand px-4 py-2 font-semibold">
              Try again
            </button>
          </div>
        )}
        {!loading && !error && captains.length === 0 && (
          <p className="py-8 text-center text-gray-500">No captains here.</p>
        )}

        <ul className="space-y-3">
          {!loading &&
            captains.map((captain) => (
              <li key={captain.id} className="rounded-xl bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold">{captain.name}</p>
                    <p className="text-sm text-gray-600">{captain.email}</p>
                    <p className="text-sm">
                      {captain.vehicle.number} · {captain.vehicle.model} · {captain.vehicle.colour}
                    </p>
                    <p className="mt-1 text-xs font-semibold">
                      {captain.approved ? '✓ Approved' : '⏳ Pending'} · {captain.status}
                    </p>
                  </div>
                  {captain.approved ? (
                    <button
                      onClick={() => setApproval(captain, false)}
                      className="rounded-lg bg-danger px-3 py-2 text-sm font-semibold text-white"
                    >
                      Block
                    </button>
                  ) : (
                    <button
                      onClick={() => setApproval(captain, true)}
                      className="rounded-lg bg-success px-3 py-2 text-sm font-semibold text-white"
                    >
                      Approve
                    </button>
                  )}
                </div>
              </li>
            ))}
        </ul>
        <Disclaimer />
      </main>
    </div>
  );
}
