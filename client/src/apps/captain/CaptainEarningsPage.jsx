import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, getErrorMessage } from '../../api/client.js';
import { formatKm, formatRupees } from '../../utils/format.js';
import TopBar from '../../components/TopBar.jsx';
import Disclaimer from '../../components/Disclaimer.jsx';

export default function CaptainEarningsPage() {
  const [earnings, setEarnings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/captains/me/earnings');
      setEarnings(data.data);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const chartData = (earnings?.daily || []).map((day) => ({
    ...day,
    rupees: Math.round((day.totalPaise / 100) * 100) / 100,
  }));

  return (
    <div className="min-h-dvh bg-gray-50">
      <TopBar title="Captain earnings" />
      <main className="mx-auto max-w-4xl space-y-4 p-4">
        {loading ? (
          <p className="animate-pulse rounded-xl bg-white p-8 text-center text-gray-500">
            Loading earnings…
          </p>
        ) : error ? (
          <div className="rounded-xl bg-white p-6 text-center">
            <p className="mb-3 text-danger">{error}</p>
            <button onClick={load} className="rounded-xl bg-brand px-4 py-2 font-semibold">
              Try again
            </button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <article className="rounded-xl bg-white p-4 shadow-sm">
                <p className="text-xs font-semibold text-gray-500">Today</p>
                <p className="mt-1 text-2xl font-extrabold text-ink">
                  {formatRupees(earnings.todayTotalPaise)}
                </p>
              </article>
              <article className="rounded-xl bg-white p-4 shadow-sm">
                <p className="text-xs font-semibold text-gray-500">Last 7 days</p>
                <p className="mt-1 text-2xl font-extrabold text-ink">
                  {formatRupees(earnings.weekTotalPaise)}
                </p>
              </article>
              <article className="rounded-xl bg-white p-4 shadow-sm">
                <p className="text-xs font-semibold text-gray-500">Completed rides</p>
                <p className="mt-1 text-2xl font-extrabold text-ink">
                  {earnings.totalCompletedRides}
                </p>
              </article>
              <article className="rounded-xl bg-white p-4 shadow-sm">
                <p className="text-xs font-semibold text-gray-500">Average rating</p>
                <p className="mt-1 text-2xl font-extrabold text-ink">
                  {earnings.rating?.count > 0
                    ? `★ ${earnings.rating.avg.toFixed(1)}`
                    : '★ New'}
                </p>
                <p className="text-xs text-gray-500">
                  {earnings.rating?.count || 0} rating{earnings.rating?.count === 1 ? '' : 's'}
                </p>
              </article>
            </div>

            <section className="rounded-xl bg-white p-4 shadow-sm">
              <h2 className="mb-3 text-base font-bold text-ink">Last 7 days earnings (₹)</h2>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip
                      formatter={(value, _name, item) => [
                        `${formatRupees(item.payload.totalPaise)} (${item.payload.ridesCount} rides)`,
                        'Earnings',
                      ]}
                    />
                    <Bar dataKey="rupees" fill="#FFD400" stroke="#111111" strokeWidth={1} radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="rounded-xl bg-white p-4 shadow-sm">
              <h2 className="mb-3 text-base font-bold text-ink">Completed rides</h2>
              {earnings.rides.length === 0 ? (
                <p className="py-6 text-center text-sm text-gray-500">
                  No completed rides yet. Accept a ride from your home screen to start earning.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b text-xs uppercase text-gray-500">
                      <tr>
                        <th className="py-2 pr-3">Date</th>
                        <th className="py-2 pr-3">Trip</th>
                        <th className="py-2 pr-3">Payment</th>
                        <th className="py-2 pr-3 text-right">Fare</th>
                        <th className="py-2 text-right">Your earning</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {earnings.rides.map((ride) => (
                        <tr key={ride.rideId}>
                          <td className="whitespace-nowrap py-2.5 pr-3 text-xs text-gray-600">
                            {new Date(ride.completedAt).toLocaleDateString()}
                          </td>
                          <td className="py-2.5 pr-3">
                            <p className="max-w-[220px] truncate font-medium text-ink">
                              {ride.pickupAddress || 'Pickup'} → {ride.dropAddress || 'Drop'}
                            </p>
                            <p className="text-xs text-gray-500">{formatKm(ride.distanceM)}</p>
                          </td>
                          <td className="py-2.5 pr-3 text-xs font-semibold">{ride.paymentMethod}</td>
                          <td className="whitespace-nowrap py-2.5 pr-3 text-right">
                            {formatRupees(ride.fareTotalPaise)}
                          </td>
                          <td className="whitespace-nowrap py-2.5 text-right font-bold text-success">
                            {ride.paymentMethod === 'CASH'
                              ? 'Cash'
                              : formatRupees(ride.earningPaise)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
        <Disclaimer />
      </main>
    </div>
  );
}
