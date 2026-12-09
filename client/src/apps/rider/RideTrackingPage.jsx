import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Circle, Marker, Polyline, Popup } from 'react-leaflet';
import polyline from '@mapbox/polyline';
import toast from 'react-hot-toast';
import { api, getErrorCode, getErrorMessage } from '../../api/client.js';
import { connectSocket, disconnectSocket } from '../../api/socket.js';
import { useAuthStore } from '../../store/authStore.js';
import { useRideStore } from '../../store/rideStore.js';
import { formatKm, formatMinutes, formatRupees } from '../../utils/format.js';
import { haversineKm } from '../../utils/geo.js';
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
import Disclaimer from '../../components/Disclaimer.jsx';

const TIMELINE_STEPS = [
  { key: 'requestedAt', label: 'Requested', status: 'REQUESTED', icon: '🔍' },
  { key: 'acceptedAt', label: 'Accepted', status: 'ACCEPTED', icon: '🏍' },
  { key: 'arrivedAt', label: 'Arrived', status: 'ARRIVED', icon: '📍' },
  { key: 'startedAt', label: 'Started', status: 'STARTED', icon: '▶' },
  { key: 'completedAt', label: 'Completed', status: 'COMPLETED', icon: '✓' },
];
const STEP_ORDER = TIMELINE_STEPS.map((s) => s.status);

function toLatLng(place) {
  return [place.point.coordinates[1], place.point.coordinates[0]];
}

function formatTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function SearchingPulseCircle({ center }) {
  const [radius, setRadius] = useState(400);

  useEffect(() => {
    let frameId;
    const start = performance.now();
    function tick(now) {
      const phase = ((now - start) % 2200) / 2200;
      setRadius(350 + phase * 1650);
      frameId = requestAnimationFrame(tick);
    }
    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, []);

  if (!center) return null;
  const opacity = Math.max(0.08, 0.35 * (1 - (radius - 350) / 1650));
  return (
    <Circle
      center={center}
      radius={radius}
      pathOptions={{ color: '#EAB308', fillColor: '#FFD400', fillOpacity: opacity, weight: 2 }}
    />
  );
}

function StatusTimeline({ status, times }) {
  if (['CANCELLED', 'NO_CAPTAIN'].includes(status)) {
    return (
      <div className="mt-3 flex items-center justify-between rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-danger">
        <span>{status === 'NO_CAPTAIN' ? '✕ No captains nearby' : '✕ Ride cancelled'}</span>
        <span>{formatTime(times?.cancelledAt || times?.requestedAt)}</span>
      </div>
    );
  }
  const activeIndex = STEP_ORDER.indexOf(status);
  return (
    <ol className="mt-3 grid grid-cols-5 gap-1" aria-label="Ride timeline">
      {TIMELINE_STEPS.map((step, index) => {
        const done = activeIndex > index || status === 'COMPLETED';
        const current = activeIndex === index && status !== 'COMPLETED';
        const tone = done
          ? 'border-success/40 bg-green-50 text-success'
          : current
            ? 'border-brand bg-yellow-50 text-ink'
            : 'border-gray-200 bg-gray-50 text-gray-400';
        return (
          <li key={step.key} className={`rounded-lg border px-1 py-1.5 text-center ${tone}`}>
            <p className="text-xs leading-none">{done ? '✓' : step.icon}</p>
            <p className="mt-1 truncate text-[10px] font-semibold">{step.label}</p>
            <p className="text-[10px] opacity-80">{formatTime(times?.[step.key])}</p>
          </li>
        );
      })}
    </ol>
  );
}

function CompletedSection({ ride, wallet, ratingDone, onRated }) {
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function submitRating(event) {
    event.preventDefault();
    setSubmitting(true);
    try {
      await api.post(`/rides/${ride.rideId}/rating`, {
        stars,
        comment: comment.trim() || undefined,
      });
      toast.success('Thanks for your rating!');
      onRated(stars);
    } catch (error) {
      if (getErrorCode(error) === 'ALREADY_RATED') onRated(stars);
      else toast.error(getErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  const isWallet = ride.paymentMethod === 'WALLET';
  const isCashDue = !isWallet && wallet?.cashDueFlag;

  return (
    <div className="mt-3 space-y-3">
      <div className="rounded-xl border border-gray-200 p-3 text-sm">
        <p className="mb-1.5 font-bold text-ink">Fare breakdown</p>
        <div className="space-y-1 text-gray-700">
          <p className="flex justify-between">
            <span>Base fare</span>
            <span>{formatRupees(ride.fare.base)}</span>
          </p>
          <p className="flex justify-between">
            <span>Distance charge</span>
            <span>{formatRupees(ride.fare.distance)}</span>
          </p>
          <p className="flex justify-between">
            <span>Time charge</span>
            <span>{formatRupees(ride.fare.time)}</span>
          </p>
          {ride.fare.surge > 1 && (
            <p className="flex justify-between">
              <span>Surge</span>
              <span>×{ride.fare.surge}</span>
            </p>
          )}
          <p className="flex justify-between border-t border-gray-200 pt-1.5 font-bold text-ink">
            <span>Total</span>
            <span>{formatRupees(ride.fare.total)}</span>
          </p>
        </div>
      </div>

      <div
        className={`rounded-xl p-3 text-sm font-semibold ${
          isCashDue
            ? 'border border-amber-300 bg-amber-50 text-amber-900'
            : 'border border-success/30 bg-green-50 text-success'
        }`}
      >
        {isWallet ? (
          <p>
            Paid via Wallet
            {wallet ? ` · Balance: ${formatRupees(wallet.walletPaise)}` : ''}
          </p>
        ) : isCashDue ? (
          <p>
            Cash due: Wallet balance was too low. Please pay {formatRupees(ride.fare.total)} in
            cash.
          </p>
        ) : (
          <p>Cash payment: {formatRupees(ride.fare.total)} payable to captain.</p>
        )}
      </div>

      {ratingDone ? (
        <p className="rounded-xl bg-yellow-50 p-3 text-center text-sm font-semibold text-ink">
          ★ Rated {ratingDone}/5 — thank you!
        </p>
      ) : (
        <form onSubmit={submitRating} className="rounded-xl border border-gray-200 p-3">
          <p className="text-sm font-bold text-ink">Rate your captain</p>
          <div className="my-2 flex justify-center gap-2">
            {[1, 2, 3, 4, 5].map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setStars(value)}
                aria-label={`Rate ${value} stars`}
                className={`rounded-lg px-2.5 py-1 text-2xl ${
                  value <= stars ? 'text-amber-500' : 'text-gray-300'
                }`}
              >
                ★
              </button>
            ))}
          </div>
          <input
            type="text"
            maxLength={300}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            placeholder="Optional feedback…"
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={submitting}
            className="mt-2 w-full rounded-xl bg-brand py-2.5 text-sm font-bold text-ink disabled:opacity-50"
          >
            {submitting ? 'Submitting…' : 'Submit rating'}
          </button>
        </form>
      )}

      <Link to="/" className="block rounded-xl bg-ink py-3 text-center font-bold text-white">
        Book another ride
      </Link>
    </div>
  );
}

export default function RideTrackingPage() {
  const { rideId } = useParams();
  const navigate = useNavigate();
  const token = useAuthStore((state) => state.token);
  const otp = useRideStore((state) => state.rideOtps[rideId]);
  const setRideOtp = useRideStore((state) => state.setRideOtp);
  const clearRideOtp = useRideStore((state) => state.clearRideOtp);
  const setEstimate = useRideStore((state) => state.setEstimate);

  const [ride, setRide] = useState(null);
  const [captainPosition, setCaptainPosition] = useState(null);
  const [onlineCaptains, setOnlineCaptains] = useState(0);
  const [loading, setLoading] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [wallet, setWallet] = useState(null);
  const [ratingDone, setRatingDone] = useState(null);
  const [sharePath, setSharePath] = useState('');
  const [sharing, setSharing] = useState(false);

  const tripLine = useMemo(
    () => (ride?.route?.polyline ? polyline.decode(ride.route.polyline) : []),
    [ride?.route?.polyline],
  );
  const captainLine = useMemo(
    () => (ride?.captainRoute?.polyline ? polyline.decode(ride.captainRoute.polyline) : []),
    [ride?.captainRoute?.polyline],
  );
  const pickupPosition = ride?.pickup ? toLatLng(ride.pickup) : null;
  const dropPosition = ride?.drop ? toLatLng(ride.drop) : null;
  const liveDistanceKm =
    captainPosition && pickupPosition
      ? haversineKm(captainPosition, { lat: pickupPosition[0], lng: pickupPosition[1] })
      : null;
  const captainAtPickup = liveDistanceKm !== null && liveDistanceKm <= 0.03;
  const captainAtDrop =
    captainPosition &&
    dropPosition &&
    haversineKm(captainPosition, { lat: dropPosition[0], lng: dropPosition[1] }) <= 0.03;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErrorMessage('');
    setWallet(null);
    setRatingDone(null);
    setSharePath('');
    api
      .get(`/rides/${rideId}`)
      .then(({ data }) => {
        if (!active) return;
        setRide(data.data);
        setCaptainPosition(data.data.captainLocation);
        if (['STARTED', 'COMPLETED', 'CANCELLED', 'NO_CAPTAIN'].includes(data.data.status)) {
          clearRideOtp(rideId);
        }
      })
      .catch((error) => {
        if (active) setErrorMessage(getErrorMessage(error));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [rideId, clearRideOtp]);

  useEffect(() => {
    const socket = connectSocket(token);
    const updateCount = ({ count }) => setOnlineCaptains(count);
    const acceptRide = (updatedRide) => {
      if (updatedRide.rideId !== rideId) return;
      setRide(updatedRide);
      setCaptainPosition(updatedRide.captainLocation);
    };
    const updateLocation = (position) => {
      if (position.rideId === rideId) setCaptainPosition({ lat: position.lat, lng: position.lng });
    };
    const markCancelled = (event) => {
      if (event.rideId === rideId) {
        setRide((current) => (current ? { ...current, status: 'CANCELLED' } : current));
        clearRideOtp(rideId);
      }
    };
    const updateRide = (update) => {
      if (update.rideId !== rideId) return;
      setRide(update);
      if (update.captainLocation) setCaptainPosition(update.captainLocation);
      if (update.otp) setRideOtp(rideId, update.otp);
      if (['STARTED', 'COMPLETED', 'CANCELLED', 'NO_CAPTAIN'].includes(update.status)) {
        clearRideOtp(rideId);
      }
    };
    socket.on('ride:update', updateRide);
    socket.on('captains:count', updateCount);
    socket.on('ride:accepted', acceptRide);
    socket.on('ride:location', updateLocation);
    socket.on('ride:cancelled', markCancelled);
    return () => {
      socket.off('ride:update', updateRide);
      socket.off('captains:count', updateCount);
      socket.off('ride:accepted', acceptRide);
      socket.off('ride:location', updateLocation);
      socket.off('ride:cancelled', markCancelled);
      disconnectSocket();
    };
  }, [rideId, token, setRideOtp, clearRideOtp]);

  useEffect(() => {
    if (ride?.status !== 'COMPLETED') return;
    let active = true;
    api
      .get('/wallet')
      .then(({ data }) => {
        if (active) setWallet(data.data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [ride?.status]);

  async function cancelRide() {
    setCancelling(true);
    try {
      const { data } = await api.post(`/rides/${rideId}/cancel`);
      setRide(data.data);
      clearRideOtp(rideId);
      toast.success('Ride cancelled');
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setCancelling(false);
    }
  }

  async function retrySearch() {
    if (!ride) return;
    setRetrying(true);
    try {
      const pickup = {
        lat: ride.pickup.point.coordinates[1],
        lng: ride.pickup.point.coordinates[0],
        address: ride.pickup.address,
      };
      const drop = {
        lat: ride.drop.point.coordinates[1],
        lng: ride.drop.point.coordinates[0],
        address: ride.drop.address,
      };
      const { data: estRes } = await api.post('/fares/estimate', { pickup, drop });
      setEstimate(estRes.data);
      const { data: rideRes } = await api.post('/rides', {
        estimateId: estRes.data.estimateId,
        paymentMethod: ride.paymentMethod || 'WALLET',
      });
      navigate(`/ride/${rideRes.data.rideId}`, { replace: true });
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setRetrying(false);
    }
  }

  async function shareRide() {
    setSharing(true);
    try {
      const { data } = await api.post(`/rides/${rideId}/share`);
      const path = `/track/${data.data.shareToken}`;
      setSharePath(path);
      const url = `${window.location.origin}${path}`;
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url).catch(() => {});
      }
      toast.success('Live tracking link ready');
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSharing(false);
    }
  }

  if (loading) {
    return (
      <div className="flex h-dvh items-center justify-center">
        <p className="animate-pulse text-gray-500">Loading ride…</p>
      </div>
    );
  }
  if (errorMessage || !ride) {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-danger">{errorMessage || 'Ride not found'}</p>
        <Link to="/" className="rounded-lg bg-brand px-4 py-2 font-semibold">
          Back to map
        </Link>
      </div>
    );
  }

  const mapPoints = [...tripLine, ...captainLine, pickupPosition, dropPosition].filter(Boolean);
  const canCancel = ['REQUESTED', 'ACCEPTED'].includes(ride.status);
  const showOtp = ['ACCEPTED', 'ARRIVED'].includes(ride.status);
  const captainRating =
    ride.captain?.rating?.count > 0
      ? `★ ${ride.captain.rating.avg.toFixed(1)} (${ride.captain.rating.count})`
      : '★ New';

  return (
    <div className="relative h-dvh">
      <MapBase>
        <FitBounds points={mapPoints} />
        {ride.status === 'REQUESTED' && <SearchingPulseCircle center={pickupPosition} />}
        {tripLine.length > 0 && (
          <Polyline positions={tripLine} pathOptions={{ color: '#2563EB', weight: 5 }} />
        )}
        {captainLine.length > 0 && ['ACCEPTED', 'ARRIVED'].includes(ride.status) && (
          <Polyline positions={captainLine} pathOptions={{ color: '#EAB308', weight: 5 }} />
        )}
        {pickupPosition && (
          <Marker
            position={pickupPosition}
            icon={captainAtPickup ? separatedPickupIcon : pickupIcon}
          >
            <Popup>Your pickup · {ride.pickup.address}</Popup>
          </Marker>
        )}
        {dropPosition && (
          <Marker position={dropPosition} icon={captainAtDrop ? separatedDropIcon : dropIcon}>
            <Popup>Destination · {ride.drop.address}</Popup>
          </Marker>
        )}
        <SmoothMarker
          position={captainPosition}
          icon={captainAtPickup || captainAtDrop ? separatedCaptainIcon : captainIcon}
          popupText={`${ride.captain?.name || 'Captain'} · ${ride.captain?.vehicle?.number || 'Bike'}`}
        />
      </MapBase>
      {ride.captain && (
        <div className="absolute right-3 top-3 z-[1000] rounded-lg bg-white/95 p-2 text-xs shadow">
          {['ACCEPTED', 'ARRIVED'].includes(ride.status) && (
            <p className="flex items-center gap-2">
              <span className="h-1 w-5 rounded bg-yellow-500" />
              Captain to pickup
            </p>
          )}
          <p className="mt-1 flex items-center gap-2">
            <span className="h-1 w-5 rounded bg-blue-600" />
            Pickup to destination
          </p>
        </div>
      )}

      <div className="absolute left-3 top-3 z-[1000] rounded-lg bg-white px-3 py-2 text-sm font-semibold shadow">
        Online captains: {onlineCaptains}
      </div>

      <div className="absolute inset-x-0 bottom-0 z-[1000] max-h-[64dvh] overflow-y-auto rounded-t-2xl bg-white p-4 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">
              {ride.status === 'REQUESTED'
                ? 'Searching nearby captains'
                : ride.status === 'ACCEPTED'
                  ? 'Captain is on the way'
                  : ride.status === 'ARRIVED'
                    ? 'Captain arrived at pickup'
                    : ride.status === 'STARTED'
                      ? 'Trip in progress'
                      : ride.status === 'NO_CAPTAIN'
                        ? 'No captains nearby'
                        : `Ride ${ride.status.toLowerCase()}`}
            </h2>
            <p className="text-sm text-gray-600">
              {ride.status === 'REQUESTED'
                ? 'Offering your ride to the nearest available captain…'
                : `Trip · ${formatKm(ride.route.distanceM)} · ${formatMinutes(ride.route.durationS)}`}
            </p>
          </div>
          {ride.fare && <p className="text-2xl font-extrabold">{formatRupees(ride.fare.total)}</p>}
        </div>

        <StatusTimeline status={ride.status} times={ride.times} />

        {ride.status === 'REQUESTED' && (
          <div className="mt-3 flex items-center gap-3 rounded-lg bg-yellow-100 px-3 py-2.5 text-sm">
            <span className="h-3 w-3 shrink-0 animate-ping rounded-full bg-amber-600" />
            <span>Your fare is locked while we search nearby captains.</span>
          </div>
        )}

        {showOtp && (
          <div className="mt-3 rounded-xl border-2 border-brand bg-yellow-50 p-3 text-center">
            <p className="text-xs font-bold uppercase tracking-wide text-gray-600">
              Share OTP to start ride
            </p>
            {otp ? (
              <p className="mt-1 font-mono text-3xl font-black tracking-[0.35em] text-ink">
                {otp}
              </p>
            ) : (
              <p className="mt-1 text-xs text-gray-600">
                OTP was sent to your booking session when the captain accepted.
              </p>
            )}
          </div>
        )}

        {ride.captain && (
          <div className="mt-3 rounded-lg bg-green-50 p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold">{ride.captain.name}</p>
              <span className="rounded-full bg-white px-2 py-0.5 text-xs font-bold text-ink shadow-sm">
                {captainRating}
              </span>
            </div>
            <p className="text-sm">
              {ride.captain.vehicle?.number}
              {ride.captain.vehicle?.model ? ` · ${ride.captain.vehicle.model}` : ''} ·{' '}
              {ride.captain.phone}
            </p>
            {ride.status === 'ACCEPTED' &&
              Number.isFinite(ride.captainDistanceM) &&
              Number.isFinite(ride.captainEtaS) && (
                <p className="mt-1 text-sm font-semibold">
                  ETA {formatMinutes(ride.captainEtaS)} · {formatKm(ride.captainDistanceM)} away
                  {liveDistanceKm !== null ? ` (${liveDistanceKm.toFixed(2)} km straight-line)` : ''}
                </p>
              )}
          </div>
        )}

        <div className="mt-3 space-y-1 text-sm">
          <p>Pickup: {ride.pickup.address}</p>
          <p>Drop: {ride.drop.address}</p>
        </div>

        {canCancel && (
          <button
            onClick={cancelRide}
            disabled={cancelling}
            className="mt-4 w-full rounded-xl bg-danger py-3 font-bold text-white disabled:opacity-50"
          >
            {cancelling ? 'Cancelling…' : 'Cancel ride'}
          </button>
        )}

        {['REQUESTED', 'ACCEPTED', 'ARRIVED', 'STARTED'].includes(ride.status) && (
          <div className="mt-2 space-y-2">
            <button
              onClick={shareRide}
              disabled={sharing}
              className="w-full rounded-xl border border-ink bg-white py-2.5 text-sm font-bold text-ink disabled:opacity-50"
            >
              {sharing ? 'Creating link…' : 'Share live trip'}
            </button>
            {sharePath && (
              <p className="truncate rounded-lg bg-gray-100 px-3 py-2 text-xs">
                Link:{' '}
                <Link to={sharePath} className="font-semibold text-route underline">
                  {window.location.origin}
                  {sharePath}
                </Link>
              </p>
            )}
          </div>
        )}

        {ride.status === 'NO_CAPTAIN' && (
          <div className="mt-4 space-y-2">
            <button
              onClick={retrySearch}
              disabled={retrying}
              className="w-full rounded-xl bg-brand py-3 font-bold text-ink disabled:opacity-50"
            >
              {retrying ? 'Retrying…' : 'Retry search'}
            </button>
            <Link to="/" className="block rounded-xl border border-gray-300 py-3 text-center font-bold">
              Change pickup or drop
            </Link>
          </div>
        )}

        {ride.status === 'CANCELLED' && (
          <Link to="/" className="mt-4 block rounded-xl bg-brand py-3 text-center font-bold">
            Book another ride
          </Link>
        )}

        {ride.status === 'COMPLETED' && ride.fare && (
          <CompletedSection
            ride={ride}
            wallet={wallet}
            ratingDone={ratingDone}
            onRated={setRatingDone}
          />
        )}

        <Disclaimer />
      </div>
    </div>
  );
}
