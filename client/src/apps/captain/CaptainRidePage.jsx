import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Marker, Polyline, Popup } from 'react-leaflet';
import polyline from '@mapbox/polyline';
import toast from 'react-hot-toast';
import { api, getErrorCode, getErrorMessage } from '../../api/client.js';
import { connectSocket, disconnectSocket } from '../../api/socket.js';
import { useAuthStore } from '../../store/authStore.js';
import { formatKm, formatMinutes, formatRupees } from '../../utils/format.js';
import { haversineKm } from '../../utils/geo.js';
import TopBar from '../../components/TopBar.jsx';
import Disclaimer from '../../components/Disclaimer.jsx';
import MapBase from '../../map/MapBase.jsx';
import FitBounds from '../../map/FitBounds.jsx';
import SmoothMarker from '../../map/SmoothMarker.jsx';
import {
  captainIcon,
  dropIcon,
  pickupIcon,
  separatedCaptainIcon,
  separatedDropIcon,
  separatedPickupIcon,
} from '../../map/markers.js';

const TIMELINE_STEPS = [
  { key: 'ACCEPTED', label: 'Accepted', icon: '🏍' },
  { key: 'ARRIVED', label: 'Arrived', icon: '📍' },
  { key: 'STARTED', label: 'On trip', icon: '▶' },
  { key: 'COMPLETED', label: 'Completed', icon: '✓' },
];

const STEP_ORDER = ['ACCEPTED', 'ARRIVED', 'STARTED', 'COMPLETED'];

function toLatLng(place) {
  if (!place?.point?.coordinates) return null;
  return { lat: place.point.coordinates[1], lng: place.point.coordinates[0] };
}

function StatusTimeline({ status }) {
  if (status === 'CANCELLED') {
    return (
      <div className="mb-3 flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-danger">
        <span aria-hidden="true">✕</span>
        <span>Ride cancelled</span>
      </div>
    );
  }

  const activeIndex = STEP_ORDER.indexOf(status);
  return (
    <ol className="mb-3 grid grid-cols-4 gap-1.5" aria-label="Ride progress">
      {TIMELINE_STEPS.map((step, index) => {
        const isDone = activeIndex > index || status === 'COMPLETED';
        const isCurrent = activeIndex === index && status !== 'COMPLETED';
        const style = isDone
          ? 'border-success/40 bg-green-50 text-success'
          : isCurrent
            ? 'border-brand bg-yellow-50 text-ink'
            : 'border-gray-200 bg-gray-50 text-gray-400';
        return (
          <li
            key={step.key}
            className={`flex flex-col items-center rounded-lg border px-1 py-1.5 text-center ${style}`}
          >
            <span className="text-sm leading-none" aria-hidden="true">
              {isDone ? '✓' : step.icon}
            </span>
            <span className="mt-1 text-[11px] font-semibold leading-tight">{step.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function CompletionSummary({ fare, paymentMethod, earningPaise, onBackHome }) {
  const isCash = paymentMethod === 'CASH';
  const captainAmount = isCash ? fare.total : earningPaise;
  const platformFee = !isCash && Number.isInteger(earningPaise) ? fare.total - earningPaise : null;

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-success/30 bg-green-50 p-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-success">
          {isCash ? 'Cash collected' : 'Your wallet earning'}
        </p>
        <p className="mt-0.5 text-2xl font-extrabold text-ink">
          {Number.isInteger(captainAmount) ? formatRupees(captainAmount) : 'Calculating…'}
        </p>
        {platformFee !== null && (
          <p className="text-xs text-gray-600">Platform fee: {formatRupees(platformFee)}</p>
        )}
      </div>

      <div className="rounded-xl border border-gray-200 p-3 text-sm">
        <p className="mb-2 font-bold text-ink">Fare breakdown</p>
        <div className="space-y-1 text-gray-700">
          <div className="flex justify-between">
            <span>Base fare</span>
            <span>{formatRupees(fare.base)}</span>
          </div>
          <div className="flex justify-between">
            <span>Distance charge</span>
            <span>{formatRupees(fare.distance)}</span>
          </div>
          <div className="flex justify-between">
            <span>Time charge</span>
            <span>{formatRupees(fare.time)}</span>
          </div>
          {fare.surge > 1 && (
            <div className="flex justify-between">
              <span>Surge</span>
              <span>×{fare.surge}</span>
            </div>
          )}
          <div className="flex justify-between border-t border-gray-200 pt-1.5 font-bold text-ink">
            <span>Total ({paymentMethod})</span>
            <span>{formatRupees(fare.total)}</span>
          </div>
        </div>
      </div>

      <button
        onClick={onBackHome}
        className="w-full rounded-xl bg-brand py-4 text-lg font-bold text-ink"
      >
        Back to home
      </button>
    </div>
  );
}

export default function CaptainRidePage() {
  const { id: rideId } = useParams();
  const navigate = useNavigate();
  const token = useAuthStore((state) => state.token);

  const [ride, setRide] = useState(null);
  const [captainPosition, setCaptainPosition] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [otp, setOtp] = useState('');
  const [attemptsLeft, setAttemptsLeft] = useState(null);
  const [earningPaise, setEarningPaise] = useState(null);

  const loadRide = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const { data } = await api.get(`/rides/${rideId}`);
      setRide(data.data);
      if (data.data.captainLocation) setCaptainPosition(data.data.captainLocation);
    } catch (error) {
      setLoadError(getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [rideId]);

  useEffect(() => {
    loadRide();
  }, [loadRide]);

  useEffect(() => {
    const socket = connectSocket(token);
    const onRideUpdate = (updated) => {
      if (updated.rideId !== rideId) return;
      setRide(updated);
      if (updated.captainLocation) setCaptainPosition(updated.captainLocation);
    };
    const onRideCancelled = (event) => {
      if (event.rideId !== rideId) return;
      setRide((current) => (current ? { ...current, status: 'CANCELLED' } : current));
      toast.error('Ride was cancelled by the rider');
    };
    const onConnectError = (error) => toast.error(`Live connection failed: ${error.message}`);

    socket.on('ride:update', onRideUpdate);
    socket.on('ride:cancelled', onRideCancelled);
    socket.on('connect_error', onConnectError);
    return () => {
      socket.off('ride:update', onRideUpdate);
      socket.off('ride:cancelled', onRideCancelled);
      socket.off('connect_error', onConnectError);
      disconnectSocket();
    };
  }, [rideId, token]);

  useEffect(() => {
    if (ride?.status !== 'COMPLETED' || ride.paymentMethod !== 'WALLET') return;
    let active = true;
    api
      .get('/transactions', { params: { limit: 20, sort: '-createdAt' } })
      .then(({ data }) => {
        if (!active) return;
        const row = data.data.items.find(
          (item) => item.rideId === ride.rideId && item.type === 'CAPTAIN_EARNING',
        );
        if (row) setEarningPaise(row.amount);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [ride?.status, ride?.rideId, ride?.paymentMethod]);

  const captainRoute = useMemo(
    () => (ride?.captainRoute?.polyline ? polyline.decode(ride.captainRoute.polyline) : []),
    [ride?.captainRoute?.polyline],
  );
  const tripRoute = useMemo(
    () => (ride?.route?.polyline ? polyline.decode(ride.route.polyline) : []),
    [ride?.route?.polyline],
  );

  const pickup = toLatLng(ride?.pickup);
  const drop = toLatLng(ride?.drop);
  const mapPoints = useMemo(() => {
    const base = [
      ...captainRoute,
      ...tripRoute,
      pickup && [pickup.lat, pickup.lng],
      drop && [drop.lat, drop.lng],
      captainPosition && [captainPosition.lat, captainPosition.lng],
    ];
    return base.filter(Boolean);
  }, [captainRoute, tripRoute, pickup?.lat, pickup?.lng, drop?.lat, drop?.lng, captainPosition]);

  const captainAtPickup = Boolean(
    captainPosition && pickup && haversineKm(captainPosition, pickup) <= 0.03,
  );
  const captainAtDrop = Boolean(
    captainPosition && drop && haversineKm(captainPosition, drop) <= 0.03,
  );

  async function handleArrived() {
    setActionBusy(true);
    setActionError('');
    try {
      const { data } = await api.post(`/rides/${rideId}/arrived`);
      setRide(data.data);
      toast.success('Marked as arrived');
    } catch (error) {
      const distanceM = error.response?.data?.error?.details?.distanceM;
      const msg = Number.isFinite(distanceM)
        ? `${getErrorMessage(error)} (${distanceM} m away)`
        : getErrorMessage(error);
      setActionError(msg);
      toast.error(msg);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleStart(event) {
    event.preventDefault();
    if (!/^\d{4}$/.test(otp)) {
      setActionError('Enter the 4-digit OTP from the rider');
      return;
    }
    setActionBusy(true);
    setActionError('');
    try {
      const { data } = await api.post(`/rides/${rideId}/start`, { otp });
      setRide(data.data);
      setAttemptsLeft(null);
      toast.success('Ride started');
    } catch (error) {
      const code = getErrorCode(error);
      const remaining = error.response?.data?.error?.details?.attemptsLeft;
      if (Number.isInteger(remaining)) setAttemptsLeft(remaining);
      else if (code === 'OTP_LOCKED') setAttemptsLeft(0);
      const msg = getErrorMessage(error);
      setActionError(msg);
      toast.error(msg);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleComplete() {
    setActionBusy(true);
    setActionError('');
    try {
      const { data } = await api.post(`/rides/${rideId}/complete`);
      setRide(data.data);
      toast.success('Ride completed');
    } catch (error) {
      const msg = getErrorMessage(error);
      setActionError(msg);
      toast.error(msg);
    } finally {
      setActionBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="flex h-dvh items-center justify-center">
        <p className="animate-pulse text-gray-500">Loading ride…</p>
      </div>
    );
  }

  if (loadError || !ride) {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-danger">{loadError || 'Ride not found'}</p>
        <div className="flex gap-3">
          <button onClick={loadRide} className="rounded-xl bg-brand px-4 py-2 font-semibold">
            Try again
          </button>
          <Link to="/captain" className="rounded-xl border border-gray-300 px-4 py-2 font-semibold">
            Back to home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-dvh flex-col">
      <TopBar title="Captain ride" />

      <div className="relative min-h-44 flex-1">
        <MapBase>
          <FitBounds points={mapPoints} />
          {captainRoute.length > 0 && ['ACCEPTED', 'ARRIVED'].includes(ride.status) && (
            <Polyline positions={captainRoute} pathOptions={{ color: '#EAB308', weight: 5 }} />
          )}
          {tripRoute.length > 0 && (
            <Polyline positions={tripRoute} pathOptions={{ color: '#2563EB', weight: 5 }} />
          )}
          {pickup && (
            <Marker
              position={[pickup.lat, pickup.lng]}
              icon={captainAtPickup ? separatedPickupIcon : pickupIcon}
            >
              <Popup>Pickup · {ride.pickup.address}</Popup>
            </Marker>
          )}
          {drop && (
            <Marker
              position={[drop.lat, drop.lng]}
              icon={captainAtDrop ? separatedDropIcon : dropIcon}
            >
              <Popup>Drop · {ride.drop.address}</Popup>
            </Marker>
          )}
          <SmoothMarker
            position={captainPosition}
            icon={captainAtPickup || captainAtDrop ? separatedCaptainIcon : captainIcon}
            popupText="Your bike"
          />
        </MapBase>

        <div className="absolute right-3 top-3 z-[1000] rounded-lg bg-white/95 p-2 text-xs shadow">
          {['ACCEPTED', 'ARRIVED'].includes(ride.status) && (
            <p className="mb-1 flex items-center gap-2">
              <span className="h-1 w-5 rounded bg-yellow-500" />
              To pickup
            </p>
          )}
          <p className="flex items-center gap-2">
            <span className="h-1 w-5 rounded bg-blue-600" />
            Trip route
          </p>
        </div>
      </div>

      <div className="z-[1000] max-h-[60dvh] overflow-y-auto rounded-t-2xl bg-white p-4 shadow-2xl">
        <StatusTimeline status={ride.status} />

        <div className="mb-3 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-base font-bold text-ink">
              {ride.rider?.name || 'Rider'}
            </p>
            {ride.rider?.phone && <p className="text-xs text-gray-600">{ride.rider.phone}</p>}
          </div>
          {ride.fare && (
            <p className="shrink-0 text-xl font-extrabold text-ink">
              {formatRupees(ride.fare.total)}
            </p>
          )}
        </div>

        <div className="mb-3 space-y-1 rounded-lg bg-gray-50 p-2.5 text-xs text-gray-700">
          <p className="truncate">
            <span className="font-semibold text-success">Pickup:</span> {ride.pickup.address}
          </p>
          <p className="truncate">
            <span className="font-semibold text-ink">Drop:</span> {ride.drop.address}
          </p>
          <p className="text-gray-500">
            Trip {formatKm(ride.route.distanceM)} · {formatMinutes(ride.route.durationS)}
            {Number.isFinite(ride.captainDistanceM) && ride.status === 'ACCEPTED'
              ? ` · ${formatKm(ride.captainDistanceM)} to pickup`
              : ''}
          </p>
        </div>

        {actionError && (
          <div className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-danger" role="alert">
            <p className="font-semibold">{actionError}</p>
            {Number.isInteger(attemptsLeft) && (
              <p className="text-xs">
                {attemptsLeft > 0
                  ? `${attemptsLeft} attempt${attemptsLeft === 1 ? '' : 's'} remaining`
                  : 'OTP locked — no attempts remaining'}
              </p>
            )}
          </div>
        )}

        {ride.status === 'ACCEPTED' && (
          <button
            onClick={handleArrived}
            disabled={actionBusy}
            className="w-full rounded-xl bg-brand py-4 text-lg font-bold text-ink disabled:opacity-50"
          >
            {actionBusy ? 'Marking arrived…' : 'Arrived'}
          </button>
        )}

        {ride.status === 'ARRIVED' && (
          <form onSubmit={handleStart} className="space-y-3">
            <label className="block text-sm font-semibold text-ink">
              Enter 4-digit rider OTP
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                placeholder="0000"
                value={otp}
                onChange={(event) => setOtp(event.target.value.replace(/\D/g, '').slice(0, 4))}
                disabled={actionBusy || attemptsLeft === 0}
                className="mt-1 w-full rounded-xl border border-gray-300 py-3 text-center font-mono text-2xl font-bold tracking-[0.5em] focus:border-ink focus:outline-none"
              />
            </label>
            <button
              type="submit"
              disabled={actionBusy || otp.length !== 4 || attemptsLeft === 0}
              className="w-full rounded-xl bg-brand py-4 text-lg font-bold text-ink disabled:opacity-50"
            >
              {actionBusy ? 'Starting ride…' : 'Start ride'}
            </button>
          </form>
        )}

        {ride.status === 'STARTED' && (
          <button
            onClick={handleComplete}
            disabled={actionBusy}
            className="w-full rounded-xl bg-success py-4 text-lg font-bold text-white disabled:opacity-50"
          >
            {actionBusy ? 'Completing…' : 'Complete'}
          </button>
        )}

        {ride.status === 'COMPLETED' && ride.fare && (
          <CompletionSummary
            fare={ride.fare}
            paymentMethod={ride.paymentMethod}
            earningPaise={earningPaise}
            onBackHome={() => navigate('/captain')}
          />
        )}

        {ride.status === 'CANCELLED' && (
          <button
            onClick={() => navigate('/captain')}
            className="w-full rounded-xl bg-brand py-4 text-lg font-bold text-ink"
          >
            Back to home
          </button>
        )}

        <Disclaimer />
      </div>
    </div>
  );
}
