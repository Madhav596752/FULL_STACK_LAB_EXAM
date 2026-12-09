import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { api, getErrorMessage } from '../../api/client.js';

const STATUSES = ['', 'OPEN', 'IN_PROGRESS', 'RESOLVED'];

export default function SupportPanel() {
  const [status, setStatus] = useState('');
  const [tickets, setTickets] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [savingId, setSavingId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/admin/support', {
        params: { status: status || undefined, page: 1, limit: 100 },
      });
      setTickets(data.data.items);
      setDrafts(
        Object.fromEntries(
          data.data.items.map((ticket) => [
            ticket.id,
            { status: ticket.status, adminNote: ticket.adminNote || '' },
          ]),
        ),
      );
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    load();
  }, [load]);

  function updateDraft(ticketId, changes) {
    setDrafts((current) => ({
      ...current,
      [ticketId]: { ...current[ticketId], ...changes },
    }));
  }

  async function save(ticketId) {
    setSavingId(ticketId);
    try {
      const { data } = await api.patch(`/admin/support/${ticketId}`, drafts[ticketId]);
      setTickets((current) =>
        current.map((ticket) => (ticket.id === ticketId ? data.data : ticket)),
      );
      toast.success('Support ticket updated');
    } catch (requestError) {
      toast.error(getErrorMessage(requestError));
    } finally {
      setSavingId('');
    }
  }

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Support and disputes</h2>
          <p className="text-sm text-gray-600">Respond to rider and captain reports.</p>
        </div>
        <select
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="rounded-lg border border-gray-300 bg-white p-2 text-sm"
        >
          <option value="">All statuses</option>
          {STATUSES.filter(Boolean).map((value) => (
            <option key={value} value={value}>
              {value.replace('_', ' ')}
            </option>
          ))}
        </select>
      </div>
      {error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-danger">{error}</p>}
      {loading ? (
        <p className="animate-pulse py-8 text-center text-gray-500">Loading tickets…</p>
      ) : tickets.length === 0 ? (
        <p className="rounded-xl bg-white py-8 text-center text-gray-500">No support tickets.</p>
      ) : (
        <ul className="space-y-3">
          {tickets.map((ticket) => {
            const draft = drafts[ticket.id] || { status: ticket.status, adminNote: '' };
            return (
              <li key={ticket.id} className="rounded-xl bg-white p-4 shadow-sm">
                <div className="flex flex-wrap justify-between gap-2">
                  <div>
                    <p className="font-bold">{ticket.subject}</p>
                    <p className="text-sm text-gray-600">
                      {ticket.userId?.name} · {ticket.userId?.role} · {ticket.category}
                    </p>
                    <p className="text-sm">{ticket.message}</p>
                    {ticket.rideId && (
                      <p className="mt-1 text-xs text-gray-500">
                        Ride {ticket.rideId.id} · {ticket.rideId.status}
                      </p>
                    )}
                  </div>
                  <p className="text-xs text-gray-500">
                    {new Date(ticket.createdAt).toLocaleString()}
                  </p>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-[180px_1fr_auto]">
                  <select
                    value={draft.status}
                    onChange={(event) => updateDraft(ticket.id, { status: event.target.value })}
                    className="rounded-lg border border-gray-300 p-2 text-sm"
                  >
                    {STATUSES.filter(Boolean).map((value) => (
                      <option key={value} value={value}>
                        {value.replace('_', ' ')}
                      </option>
                    ))}
                  </select>
                  <input
                    value={draft.adminNote}
                    onChange={(event) => updateDraft(ticket.id, { adminNote: event.target.value })}
                    maxLength={2000}
                    placeholder="Admin response or resolution note"
                    className="rounded-lg border border-gray-300 p-2 text-sm"
                  />
                  <button
                    onClick={() => save(ticket.id)}
                    disabled={savingId === ticket.id}
                    className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold disabled:opacity-50"
                  >
                    {savingId === ticket.id ? 'Saving…' : 'Save update'}
                  </button>
                </div>
                {ticket.adminNote && (
                  <p className="mt-2 text-sm text-green-800">Previous update: {ticket.adminNote}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
