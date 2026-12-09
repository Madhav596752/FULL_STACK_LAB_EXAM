import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import polyline from '@mapbox/polyline';
import { api, getErrorMessage } from '../../api/client.js';
import { useAuthStore } from '../../store/authStore.js';
import { formatKm, formatMinutes, formatRupees } from '../../utils/format.js';
import TopBar from '../../components/TopBar.jsx';
import Disclaimer from '../../components/Disclaimer.jsx';

const STATUS_BADGE = {
  COMPLETED: { icon: '✓', label: 'Completed', style: 'bg-green-50 text-success border-success/30' },
  CANCELLED: { icon: '✕', label: 'Cancelled', style: 'bg-red-50 text-danger border-danger/30' },
  NO_CAPTAIN: { icon: '!', label: 'No captain', style: 'bg-gray-100 text-gray-700 border-gray-300' },
  STARTED: { icon: '▶', label: 'On trip', style: 'bg-blue-50 text-route border-route/30' },
  ARRIVED: { icon: '📍', label: 'Arrived', style: 'bg-yellow-50 text-ink border-brand' },
  ACCEPTED: { icon: '🏍', label: 'Accepted', style: 'bg-yellow-50 text-ink border-brand' },
  REQUESTED: { icon: '🔍', label: 'Requested', style: 'bg-gray-100 text-ink border-gray-300' },
};

const FILTERS = ['', 'COMPLETED', 'CANCELLED', 'NO_CAPTAIN'];

function projectPoints(rawPoints, width = 96, height = 64, pad = 10) {
  if (rawPoints.length === 0) return [];
  const avgLat = rawPoints.reduce((sum, [lat]) => sum + lat, 0) / rawPoints.length;
  const lngScale = Math.cos((avgLat * Math.PI) / 180) || 1;
  const scaled = rawPoints.map(([lat, lng]) => [lng * lngScale, -lat]);

  const xs = scaled.map(([x]) => x);
  const ys = scaled.map(([, y]) => y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = maxX - minX || 1;
  const spanY = maxY - minY || 1;
  const scale = Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanY);
  const offsetX = (width - spanX * scale) / 2;
  const offsetY = (height - spanY * scale) / 2;

  return scaled.map(([x, y]) => [
    Math.round((offsetX + (x - minX) * scale) * 10) / 10,
    Math.round((offsetY + (y - minY) * scale) * 10) / 10,
  ]);
}

function RouteThumbnail({ ride }) {
  const points = useMemo(() => {
    const decoded = ride.route?.polyline ? polyline.decode(ride.route.polyline) : [];
    if (decoded.length >= 2) return projectPoints(decoded);
    const p = ride.pickup?.point?.coordinates;
    const d = ride.drop?.point?.coordinates;
    if (p && d) return projectPoints([[p[1], p[0]], [d[1], d[0]]]);
    return [];
  }, [ride.route?.polyline, ride.pickup, ride.drop]);

  const start = points[0];
  const end = points[points.length - 1];
  const polyStr = points.map(([x, y]) => `${x},${y}`).join(' ');

  return (
    <svg
      viewBox="0 0 96 64"
      className="h-16 w-24 shrink-0 rounded-lg border border-gray-200 bg-gray-100"
      aria-hidden="true"
    >
      <path d="M0 22 H96 M0 44 H96 M32 0 V64 M64 0 V64" stroke="#E5E7EB" strokeWidth="1" />
      {points.length >= 2 && (
        <polyline fill="none" stroke="#2563EB" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" points={polyStr} />
      )}
      {start && <circle cx={start[0]} cy={start[1]} r="4" fill="#16A34A" stroke="#FFFFFF" strokeWidth="1.5" />}
      {end && <rect x={end[0] - 3.5} y={end[1] - 3.5} width="7" height="7" fill="#111111" stroke="#FFFFFF" strokeWidth="1.5" />}
    </svg>
  );
}

export default function RideHistoryPage() {
  const role = useAuthStore((state) => state.user?.role);
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadRides = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 10 };
      if (statusFilter) params.status = statusFilter;
      const { data: res } = await api.get('/rides', { params });
      setData(res.data);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter]);

  useEffect(() => {
    loadRides();
  }, [loadRides]);

  return (
    <div className="min-h-dvh bg-gray-50">
      <TopBar title="Ride history" />
      <main className="mx-auto max-w-3xl p-4">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {FILTERS.map((value) => (
            <button
              key={value || 'ALL'}
              onClick={() => {
                setStatusFilter(value);
                setPage(1);
              }}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
                statusFilter === value
                  ? 'border-ink bg-brand text-ink'
                  : 'border-gray-300 bg-white text-gray-700'
              }`}
            >
              {value ? STATUS_BADGE[value]?.label || value : 'All rides'}
            </button>
          ))}
        </div>

        {loading ? (
          <p className="animate-pulse rounded-xl bg-white p-8 text-center text-gray-500">
            Loading ride history…
          </p>
        ) : error ? (
          <div className="rounded-xl bg-white p-6 text-center">
            <p className="mb-3 text-danger">{error}</p>
            <button onClick={loadRides} className="rounded-xl bg-brand px-4 py-2 font-semibold">
              Try again
            </button>
          </div>
        ) : data.items.length === 0 ? (
          <div className="rounded-xl bg-white p-8 text-center text-gray-500">
            <p className="font-semibold text-ink">No rides found</p>
            <p className="mt-1 text-sm">Completed and past rides will appear here.</p>
          </div>
        ) : (
          <>
            <ul className="space-y-3">
              {data.items.map((ride) => {
                const badge = STATUS_BADGE[ride.status] || {
                  icon: '•',
                  label: ride.status,
                  style: 'bg-gray-100 text-gray-700 border-gray-300',
                };
                const when = ride.times?.completedAt || ride.times?.requestedAt || ride.createdAt;
                const detailPath =
                  role === 'CAPTAIN' ? `/captain/ride/${ride.rideId}` : `/ride/${ride.rideId}`;
                const partner = role === 'CAPTAIN' ? ride.rider?.name : ride.captain?.name;

                return (
                  <li key={ride.rideId} className="rounded-xl bg-white p-3.5 shadow-sm">
                    <Link to={detailPath} className="flex items-start gap-3">
                      <RouteThumbnail ride={ride} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badge.style}`}
                          >
                            <span aria-hidden="true">{badge.icon}</span>
                            {badge.label}
                          </span>
                          {ride.fare?.total ? (
                            <span className="font-extrabold text-ink">
                              {formatRupees(ride.fare.total)}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1.5 truncate text-sm font-semibold text-ink">
                          {ride.pickup?.address || 'Pickup'} → {ride.drop?.address || 'Drop'}
                        </p>
                        <p className="mt-0.5 text-xs text-gray-600">
                          {when ? new Date(when).toLocaleString() : '—'}
                          {ride.route?.distanceM
                            ? ` · ${formatKm(ride.route.distanceM)} · ${formatMinutes(ride.route.durationS)}`
                            : ''}
                        </p>
                        {partner && (
                          <p className="mt-0.5 text-xs text-gray-500">
                            {role === 'CAPTAIN' ? 'Rider' : 'Captain'}: {partner}
                          </p>
                        )}
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>

            {data.totalPages > 1 && (
              <div className="mt-4 flex items-center justify-between text-sm">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  className="rounded-lg border bg-white px-3 py-2 font-semibold disabled:opacity-40"
                >
                  Previous
                </button>
                <span className="text-gray-600">
                  Page {page} of {data.totalPages}
                </span>
                <button
                  onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
                  disabled={page >= data.totalPages}
                  className="rounded-lg border bg-white px-3 py-2 font-semibold disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
        <Disclaimer />
      </main>
    </div>
  );
}
