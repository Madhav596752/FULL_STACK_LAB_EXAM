import { useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Marker, Polyline } from 'react-leaflet';
import polyline from '@mapbox/polyline';
import { useRideStore } from '../../store/rideStore.js';
import { formatKm, formatMinutes, formatRupees } from '../../utils/format.js';
import MapBase from '../../map/MapBase.jsx';
import FitBounds from '../../map/FitBounds.jsx';
import { dropIcon, pickupIcon } from '../../map/markers.js';
import Disclaimer from '../../components/Disclaimer.jsx';

function Row({ label, value, bold }) {
  return (
    <div className={`flex justify-between py-1 text-sm ${bold ? 'font-bold' : ''}`}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}

export default function EstimatePage() {
  const estimate = useRideStore((state) => state.estimate);
  const [paymentMethod, setPaymentMethod] = useState('WALLET');

  // The polyline string from the server becomes a list of [lat, lng] points.
  const line = useMemo(
    () => (estimate ? polyline.decode(estimate.route.polyline) : []),
    [estimate],
  );

  if (!estimate) return <Navigate to="/" replace />;

  const { route, fare, surge } = estimate;
  // GeoJSON is [lng, lat], Leaflet wants [lat, lng].
  const toLatLng = (place) => [place.point.coordinates[1], place.point.coordinates[0]];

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

      <div className="absolute inset-x-0 bottom-0 z-[1000] rounded-t-2xl bg-white p-4 shadow-2xl">
        {route.approximate && (
          <p className="mb-3 rounded-lg bg-yellow-100 px-3 py-2 text-sm">
            ⚠ Approximate route. The routing service is unavailable, so distance and time are
            estimated.
          </p>
        )}

        <div className="flex items-end justify-between">
          <div>
            <p className="text-sm text-gray-600">
              {formatKm(route.distanceM)} · {formatMinutes(route.durationS)}
            </p>
            <p className="text-3xl font-extrabold">{formatRupees(fare.total)}</p>
          </div>
          {surge > 1 && (
            <span className="rounded-full bg-ink px-3 py-1 text-sm font-semibold text-brand">
              ⚡ {surge}× surge
            </span>
          )}
        </div>

        <div className="my-3 border-t pt-2">
          <Row label="Base fare" value={formatRupees(fare.base)} />
          <Row label="Distance" value={formatRupees(fare.distance)} />
          <Row label="Time" value={formatRupees(fare.time)} />
          {surge > 1 && <Row label="Surge" value={`× ${surge}`} />}
          <Row label="Total (rounded)" value={formatRupees(fare.total)} bold />
        </div>

        <div className="mb-3 grid grid-cols-2 gap-2">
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
          disabled
          className="w-full rounded-xl bg-brand py-3 text-lg font-bold opacity-50"
          title="Booking is added in Phase 2"
        >
          Book ride (coming in Phase 2)
        </button>
        <Disclaimer />
      </div>
    </div>
  );
}
