import { useEffect, useState } from 'react';
import { api, getErrorMessage } from '../../api/client.js';
import { formatRupees } from '../../utils/format.js';

const cards = [
  ['Total captains', 'captains'],
  ['Pending approvals', 'pendingCaptains'],
  ['Online captains', 'onlineCaptains'],
  ['Riders', 'riders'],
  ['Active rides', 'activeRides'],
  ['Completed rides', 'completedRides'],
  ['Open support tickets', 'openSupportTickets'],
];

export default function OverviewPanel({ onNavigate }) {
  const [overview, setOverview] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/admin/overview')
      .then(({ data }) => setOverview(data.data))
      .catch((requestError) => setError(getErrorMessage(requestError)))
      .finally(() => setLoading(false));
  }, []);

  if (loading)
    return <p className="animate-pulse py-8 text-center text-gray-500">Loading overview…</p>;
  if (error) return <p className="py-8 text-center text-danger">{error}</p>;

  return (
    <section>
      <h2 className="mb-1 text-lg font-bold">Operations overview</h2>
      <p className="mb-4 text-sm text-gray-600">
        Live counts use connected captain sessions. Financial totals come from the demo ledger.
      </p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {cards.map(([label, key]) => (
          <article className="rounded-xl bg-white p-4 shadow-sm" key={key}>
            <p className="text-sm text-gray-600">{label}</p>
            <p className="mt-1 text-2xl font-bold">{overview[key] ?? 0}</p>
          </article>
        ))}
        <article className="rounded-xl bg-white p-4 shadow-sm">
          <p className="text-sm text-gray-600">Wallet fare volume</p>
          <p className="mt-1 text-xl font-bold">{formatRupees(overview.fareVolumePaise)}</p>
        </article>
        <article className="rounded-xl bg-white p-4 shadow-sm">
          <p className="text-sm text-gray-600">Net platform earnings</p>
          <p className="mt-1 text-xl font-bold">{formatRupees(overview.platformEarningsPaise)}</p>
        </article>
        <article className="rounded-xl bg-white p-4 shadow-sm">
          <p className="text-sm text-gray-600">Wallet refunds</p>
          <p className="mt-1 text-xl font-bold">{formatRupees(overview.refundsPaise)}</p>
        </article>
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <button
          onClick={() => onNavigate('captains')}
          className="rounded-lg bg-brand px-4 py-2 font-semibold"
        >
          Review captain applications
        </button>
        <button
          onClick={() => onNavigate('support')}
          className="rounded-lg border bg-white px-4 py-2 font-semibold"
        >
          Handle support issues
        </button>
      </div>
    </section>
  );
}
