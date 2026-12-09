import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { api, getErrorMessage } from '../../api/client.js';

const MONEY_FIELDS = [
  ['baseFare', 'Base fare (₹)'],
  ['perKm', 'Per kilometer (₹)'],
  ['perMin', 'Per minute (₹)'],
  ['minFare', 'Minimum fare (₹)'],
  ['cancelFee', 'Cancellation fee (₹)'],
];

function toForm(settings) {
  return {
    ...Object.fromEntries(
      MONEY_FIELDS.map(([key]) => [key, String((settings[key] / 100).toFixed(2))]),
    ),
    captainSharePct: String(settings.captainSharePct),
    surgeCap: String(settings.surgeCap),
    centerLat: String(settings.serviceArea.centerLat),
    centerLng: String(settings.serviceArea.centerLng),
    radiusKm: String(settings.serviceArea.radiusKm),
  };
}

export default function PricingPanel() {
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/admin/settings')
      .then(({ data }) => setForm(toForm(data.data)))
      .catch((requestError) => setError(getErrorMessage(requestError)))
      .finally(() => setLoading(false));
  }, []);

  function update(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...Object.fromEntries(
          MONEY_FIELDS.map(([key]) => [key, Math.round(Number(form[key]) * 100)]),
        ),
        captainSharePct: Number(form.captainSharePct),
        surgeCap: Number(form.surgeCap),
        serviceArea: {
          centerLat: Number(form.centerLat),
          centerLng: Number(form.centerLng),
          radiusKm: Number(form.radiusKm),
        },
      };
      const { data } = await api.patch('/admin/settings', payload);
      setForm(toForm(data.data));
      toast.success('Pricing settings updated');
    } catch (requestError) {
      toast.error(getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  if (loading)
    return <p className="animate-pulse py-8 text-center text-gray-500">Loading pricing…</p>;
  if (error) return <p className="py-8 text-center text-danger">{error}</p>;
  if (!form) return null;

  return (
    <section className="max-w-2xl">
      <h2 className="text-lg font-bold">Fare and service settings</h2>
      <p className="mb-4 text-sm text-gray-600">
        Amounts are stored as integer paise. Changes apply to new estimates and accepted rides.
      </p>
      <form onSubmit={save} className="grid gap-3 rounded-xl bg-white p-4 shadow-sm sm:grid-cols-2">
        {MONEY_FIELDS.map(([name, label]) => (
          <label key={name} className="text-sm font-semibold">
            {label}
            <input
              name={name}
              type="number"
              min="0"
              step="0.01"
              required
              value={form[name]}
              onChange={update}
              className="mt-1 w-full rounded-lg border border-gray-300 p-3"
            />
          </label>
        ))}
        <label className="text-sm font-semibold">
          Captain share (%)
          <input
            name="captainSharePct"
            type="number"
            min="0"
            max="100"
            step="0.1"
            required
            value={form.captainSharePct}
            onChange={update}
            className="mt-1 w-full rounded-lg border border-gray-300 p-3"
          />
        </label>
        <label className="text-sm font-semibold">
          Surge cap
          <input
            name="surgeCap"
            type="number"
            min="1"
            max="10"
            step="0.1"
            required
            value={form.surgeCap}
            onChange={update}
            className="mt-1 w-full rounded-lg border border-gray-300 p-3"
          />
        </label>
        <label className="text-sm font-semibold">
          Service radius (km)
          <input
            name="radiusKm"
            type="number"
            min="1"
            max="200"
            step="1"
            required
            value={form.radiusKm}
            onChange={update}
            className="mt-1 w-full rounded-lg border border-gray-300 p-3"
          />
        </label>
        <button
          disabled={saving}
          className="rounded-xl bg-brand py-3 font-bold disabled:opacity-50 sm:col-span-2"
        >
          {saving ? 'Saving…' : 'Save pricing'}
        </button>
      </form>
    </section>
  );
}
