import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { api, getErrorMessage } from '../../api/client.js';
import TopBar from '../../components/TopBar.jsx';

const CATEGORIES = ['RIDE', 'PAYMENT', 'CAPTAIN', 'ACCOUNT', 'OTHER'];
const EMPTY_FORM = { category: 'RIDE', subject: '', message: '', rideId: '' };

export default function SupportPage() {
  const [form, setForm] = useState(EMPTY_FORM);
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const loadTickets = useCallback(async () => {
    setError('');
    try {
      const { data } = await api.get('/support', { params: { limit: 50 } });
      setTickets(data.data.items);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  function update(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  async function submit(event) {
    event.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        category: form.category,
        subject: form.subject,
        message: form.message,
      };
      if (form.rideId.trim()) payload.rideId = form.rideId.trim();
      const { data } = await api.post('/support', payload);
      setTickets((current) => [data.data, ...current]);
      setForm(EMPTY_FORM);
      toast.success('Your support request was sent');
    } catch (requestError) {
      toast.error(getErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-dvh bg-gray-50">
      <TopBar title="Help and support" />
      <main className="mx-auto grid max-w-5xl gap-5 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section>
          <h2 className="mb-3 text-lg font-bold">Report an issue</h2>
          <form onSubmit={submit} className="space-y-3 rounded-xl bg-white p-4 shadow-sm">
            <label className="block text-sm font-semibold">
              Issue type
              <select
                name="category"
                value={form.category}
                onChange={update}
                className="mt-1 w-full rounded-lg border border-gray-300 p-3"
              >
                {CATEGORIES.map((category) => (
                  <option value={category} key={category}>
                    {category}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-semibold">
              Subject
              <input
                name="subject"
                minLength={4}
                maxLength={100}
                required
                value={form.subject}
                onChange={update}
                className="mt-1 w-full rounded-lg border border-gray-300 p-3"
              />
            </label>
            <label className="block text-sm font-semibold">
              Ride ID (optional)
              <input
                name="rideId"
                value={form.rideId}
                onChange={update}
                placeholder="Paste the ride ID if this is ride-related"
                className="mt-1 w-full rounded-lg border border-gray-300 p-3"
              />
            </label>
            <label className="block text-sm font-semibold">
              Details
              <textarea
                name="message"
                minLength={10}
                maxLength={2000}
                required
                rows={5}
                value={form.message}
                onChange={update}
                className="mt-1 w-full rounded-lg border border-gray-300 p-3"
              />
            </label>
            <button
              disabled={submitting}
              className="w-full rounded-xl bg-brand py-3 font-bold disabled:opacity-50"
            >
              {submitting ? 'Sending…' : 'Send to support'}
            </button>
          </form>
        </section>

        <section>
          <h2 className="mb-3 text-lg font-bold">Your requests</h2>
          {error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-danger">{error}</p>}
          {loading ? (
            <p className="animate-pulse rounded-xl bg-white p-6 text-center text-gray-500">
              Loading requests…
            </p>
          ) : tickets.length === 0 ? (
            <p className="rounded-xl bg-white p-6 text-center text-gray-500">
              You have not submitted any support requests.
            </p>
          ) : (
            <ul className="space-y-3">
              {tickets.map((ticket) => (
                <li key={ticket.id} className="rounded-xl bg-white p-4 shadow-sm">
                  <div className="flex justify-between gap-2">
                    <p className="font-bold">{ticket.subject}</p>
                    <span className="text-xs font-semibold">{ticket.status.replace('_', ' ')}</span>
                  </div>
                  <p className="text-sm text-gray-600">{ticket.category}</p>
                  <p className="mt-2 text-sm">{ticket.message}</p>
                  {ticket.adminNote && (
                    <p className="mt-2 rounded-lg bg-green-50 p-3 text-sm">
                      Support update: {ticket.adminNote}
                    </p>
                  )}
                  {ticket.rideId && (
                    <p className="mt-2 text-xs text-gray-500">Ride {ticket.rideId.id}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
