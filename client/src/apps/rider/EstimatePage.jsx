import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, Navigate } from 'react-router-dom';
import { Marker, Polyline } from 'react-leaflet';
import polyline from '@mapbox/polyline';
import toast from 'react-hot-toast';
import { api, getErrorMessage } from '../../api/client.js';
import { connectSocket, disconnectSocket } from '../../api/socket.js';
import { useAuthStore } from '../../store/authStore.js';
import { useRideStore } from '../../store/rideStore.js';
import { formatKm, formatMinutes } from '../../utils/format.js';
import MapBase from '../../map/MapBase.jsx';
import FitBounds from '../../map/FitBounds.jsx';
import { dropIcon, pickupIcon } from '../../map/markers.js';
import Disclaimer from '../../components/Disclaimer.jsx';

export default function EstimatePage() {
  const navigate = useNavigate();
  const token = useAuthStore((state) => state.token);
  const estimate = useRideStore((state) => state.estimate);
  const [paymentMethod, setPaymentMethod] = useState('WALLET');
  const [onlineCaptains, setOnlineCaptains] = useState(null);
  const [booking, setBooking] = useState(false);

  const line = useMemo(
    () => (estimate ? polyline.decode(estimate.route.polyline) : []),
    [estimate],
  );

  useEffect(() => {
    const socket = connectSocket(token);
    const updateCount = ({ count }) => setOnlineCaptains(count);
    socket.on('captains:count', updateCount);
    return () => {
      socket.off('captains:count', updateCount);
      disconnectSocket();
    };
  }, [token]);

  if (!estimate) return <Navigate to="/" replace />;

  const { route } = estimate;
  const toLatLng = (place) => [place.point.coordinates[1], place.point.coordinates[0]];

  async function bookRide() {
    setBooking(true);
    try {
      const { data } = await api.post('/rides', {
        estimateId: estimate.estimateId,
        paymentMethod,
      });
      navigate(`/ride/${data.data.rideId}`);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBooking(false);
    }
  }

  return (
    <div className="relative h-dvh">
      <MapBase>
        <FitBounds points={line} />
        <Polyline positions={line} pathOptions={{ color: '#2563EB', weight: 5 }} />
        <Marker position={toLatLng(estimate.pickup)} icon={pickupIcon} />
        <Marker position={toLatLng(estimate.drop)} icon={dropIcon} />
      </MapBase>

      <Link
        to="/"
        className="absolute left-3 top-3 z-[1000] rounded-lg bg-white px-3 py-2 text-sm font-semibold shadow"
      >
        ← Back
      </Link>

      <div className="absolute inset-x-0 bottom-0 z-[1000] max-h-[78dvh] overflow-y-auto rounded-t-2xl bg-white p-4 shadow-2xl">
        {route.approximate && (
          <p className="mb-3 rounded-lg bg-yellow-100 px-3 py-2 text-sm">
            ⚠ Approximate route. The routing service is unavailable, so distance and time are
            estimated.
          </p>
        )}

        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-gray-600">
              Trip distance · {formatKm(route.distanceM)} · {formatMinutes(route.durationS)}
            </p>
            <p className="mt-1 text-sm font-semibold">
              Fare is calculated after a captain accepts.
            </p>
          </div>
          <span className="rounded-full bg-brand px-3 py-2 text-sm font-bold">
            Online captains: {onlineCaptains === null ? '…' : onlineCaptains}
          </span>
        </div>

        {onlineCaptains === 0 && (
          <p className="mt-3 rounded-lg bg-yellow-100 px-3 py-2 text-sm">
            No captains are online right now. Please try again later.
          </p>
        )}

        <div className="my-3 grid grid-cols-2 gap-2">
          {[
            ['WALLET', 'Wallet'],
            ['CASH', 'Cash'],
          ].map(([value, label]) => (
            <button
              key={value}
              onClick={() => setPaymentMethod(value)}
              className={`rounded-lg border py-3 font-semibold ${
                paymentMethod === value ? 'border-ink bg-brand' : 'border-gray-300'
              }`}
            >
              {paymentMethod === value ? '✓ ' : ''}
              {label}
            </button>
          ))}
        </div>

        <button
          onClick={bookRide}
          disabled={booking || onlineCaptains === null || onlineCaptains === 0}
          className="w-full rounded-xl bg-brand py-3 text-lg font-bold disabled:opacity-50"
        >
          {booking ? 'Sending request…' : 'Book ride'}
        </button>
        <Disclaimer />
      </div>
    </div>
  );
}
