import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, getErrorMessage } from '../../api/client.js';
import MapBase from '../../map/MapBase.jsx';
import RecenterOnce from '../../map/RecenterOnce.jsx';
import SmoothMarker from '../../map/SmoothMarker.jsx';
import { captainIcon } from '../../map/markers.js';
import Disclaimer from '../../components/Disclaimer.jsx';

const POLL_MS = 3000;

const STATUS_META = {
  REQUESTED: { icon: '🔍', label: 'Finding a captain', tone: 'bg-yellow-100 text-ink' },
  ACCEPTED: { icon: '🏍', label: 'Captain on the way', tone: 'bg-yellow-100 text-ink' },
  ARRIVED: { icon: '📍', label: 'Captain at pickup', tone: 'bg-blue-100 text-route' },
  STARTED: { icon: '▶', label: 'Trip in progress', tone: 'bg-green-100 text-success' },
};

export default function TrackRidePage() {
  const { token } = useParams();
  const [trip, setTrip] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadTrip = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const { data } = await api.get(`/track/${token}`);
        setTrip(data.data);
        setError('');
        return true;
      } catch (requestError) {
        setError(getErrorMessage(requestError));
        return false;
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [token],
  );

  useEffect(() => {
    let active = true;
    let timer;

    async function poll() {
      const ok = await loadTrip(true);
      if (active && ok) timer = setTimeout(poll, POLL_MS);
    }

    loadTrip(false).then((ok) => {
      if (active && ok) timer = setTimeout(poll, POLL_MS);
    });

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [loadTrip]);

  if (loading) {
    return (
      <div className="flex h-dvh items-center justify-center">
        <p className="animate-pulse text-gray-500">Loading live trip…</p>
      </div>
    );
  }

  if (error || !trip) {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-4xl" aria-hidden="true">
          🔒
        </p>
        <h1 className="text-xl font-bold text-ink">Tracking link unavailable</h1>
        <p className="max-w-sm text-sm text-gray-600">
          {error || 'This tracking link has expired because the ride has ended.'}
        </p>
        <Link to="/" className="rounded-xl bg-brand px-5 py-3 font-bold text-ink">
          Go to Rapido-lite
        </Link>
        <Disclaimer />
      </div>
    );
  }

  const meta = STATUS_META[trip.status] || {
    icon: '•',
    label: trip.status,
    tone: 'bg-gray-100 text-ink',
  };

  return (
    <div className="relative h-dvh">
      <MapBase>
        <RecenterOnce position={trip.location} />
        <SmoothMarker
          position={trip.location}
          icon={captainIcon}
          popupText={`${trip.name || 'Captain'} · ${trip.bikeNumber || 'Bike'}`}
        />
      </MapBase>

      <div className="absolute left-3 top-3 z-[1000] rounded-lg bg-white px-3 py-2 text-xs font-semibold shadow">
        Live trip share · Updates every 3 s
      </div>

      <div className="absolute inset-x-0 bottom-0 z-[1000] rounded-t-2xl bg-white p-4 shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${meta.tone}`}>
            <span aria-hidden="true">{meta.icon}</span>
            {meta.label}
          </span>
          <span className="text-xs text-gray-500">Read-only view</span>
        </div>

        <div className="mt-3 rounded-xl bg-gray-50 p-3">
          <p className="text-base font-bold text-ink">{trip.name || 'Assigning captain…'}</p>
          <p className="mt-0.5 text-sm font-semibold text-gray-700">
            {trip.bikeNumber ? `Bike: ${trip.bikeNumber}` : 'Waiting for vehicle assignment'}
          </p>
          {!trip.location && (
            <p className="mt-1 text-xs text-gray-500">Waiting for captain location signal…</p>
          )}
        </div>

        <Disclaimer />
      </div>
    </div>
  );
}
