import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Marker, Polyline, Popup } from 'react-leaflet';
import polyline from '@mapbox/polyline';
import toast from 'react-hot-toast';
import { api, getErrorMessage } from '../../api/client.js';
import { connectSocket, disconnectSocket } from '../../api/socket.js';
import { useAuthStore } from '../../store/authStore.js';
import { formatKm, formatMinutes, formatRupees } from '../../utils/format.js';
import { haversineKm } from '../../utils/geo.js';
import MapBase from '../../map/MapBase.jsx';
import FitBounds from '../../map/FitBounds.jsx';
import {
  captainIcon,
  dropIcon,
  pickupIcon,
  separatedCaptainIcon,
  separatedDropIcon,
  separatedPickupIcon,
} from '../../map/markers.js';
import Disclaimer from '../../components/Disclaimer.jsx';

function toLatLng(place) {
  return [place.point.coordinates[1], place.point.coordinates[0]];
}

export default function RideTrackingPage() {
  const { rideId } = useParams();
  const token = useAuthStore((state) => state.token);
  const [ride, setRide] = useState(null);
  const [captainPosition, setCaptainPosition] = useState(null);
  const [onlineCaptains, setOnlineCaptains] = useState(0);
  const [loading, setLoading] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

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
    api
      .get(`/rides/${rideId}`)
      .then(({ data }) => {
        if (!active) return;
        setRide(data.data);
        setCaptainPosition(data.data.captainLocation);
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
  }, [rideId]);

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
      }
    };
    socket.on('captains:count', updateCount);
    socket.on('ride:accepted', acceptRide);
    socket.on('ride:location', updateLocation);
    socket.on('ride:cancelled', markCancelled);
    return () => {
      socket.off('captains:count', updateCount);
      socket.off('ride:accepted', acceptRide);
      socket.off('ride:location', updateLocation);
      socket.off('ride:cancelled', markCancelled);
      disconnectSocket();
    };
  }, [rideId, token]);

  async function cancelRide() {
    setCancelling(true);
    try {
      const { data } = await api.post(`/rides/${rideId}/cancel`);
      setRide(data.data);
      toast.success('Ride cancelled');
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setCancelling(false);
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

  return (
    <div className="relative h-dvh">
      <MapBase>
        <FitBounds points={mapPoints} />
        {tripLine.length > 0 && (
          <Polyline positions={tripLine} pathOptions={{ color: '#2563EB', weight: 5 }} />
        )}
        {captainLine.length > 0 && (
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
        {captainPosition && (
          <Marker
            position={[captainPosition.lat, captainPosition.lng]}
            icon={captainAtPickup || captainAtDrop ? separatedCaptainIcon : captainIcon}
          >
            <Popup>
              {ride.captain?.name || 'Captain'} · {ride.captain?.vehicle?.number || 'Bike'}
            </Popup>
          </Marker>
        )}
      </MapBase>
      {ride.captain && (
        <div className="absolute right-3 top-3 z-[1000] rounded-lg bg-white/95 p-2 text-xs shadow">
          <p className="flex items-center gap-2">
            <span className="h-1 w-5 rounded bg-yellow-500" />
            Captain to pickup
          </p>
          <p className="mt-1 flex items-center gap-2">
            <span className="h-1 w-5 rounded bg-blue-600" />
            Pickup to destination
          </p>
        </div>
      )}

      <div className="absolute left-3 top-3 z-[1000] rounded-lg bg-white px-3 py-2 text-sm font-semibold shadow">
        Online captains: {onlineCaptains}
      </div>

      <div className="absolute inset-x-0 bottom-0 z-[1000] max-h-[60dvh] overflow-y-auto rounded-t-2xl bg-white p-4 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">
              {ride.status === 'REQUESTED'
                ? 'Finding a captain'
                : ride.status === 'ACCEPTED'
                  ? 'Captain accepted your ride'
                  : `Ride ${ride.status.toLowerCase()}`}
            </h2>
            <p className="text-sm text-gray-600">
              {ride.status === 'REQUESTED'
                ? 'Your request was sent to all online captains.'
                : `Trip · ${formatKm(ride.route.distanceM)} · ${formatMinutes(ride.route.durationS)}`}
            </p>
          </div>
          {ride.fare && <p className="text-2xl font-extrabold">{formatRupees(ride.fare.total)}</p>}
        </div>

        {ride.status === 'REQUESTED' && (
          <p className="mt-3 rounded-lg bg-yellow-100 px-3 py-2 text-sm">
            Fare will be calculated after a captain accepts.
          </p>
        )}

        {ride.captain && (
          <div className="mt-3 rounded-lg bg-green-50 p-3">
            <p className="font-bold">{ride.captain.name}</p>
            <p className="text-sm">
              {ride.captain.vehicle?.model} · {ride.captain.vehicle?.number} · {ride.captain.phone}
            </p>
            <p className="mt-1 text-sm">
              Captain’s road distance to pickup: {formatKm(ride.captainDistanceM)} · ETA{' '}
              {formatMinutes(ride.captainEtaS)}
            </p>
            {liveDistanceKm !== null && (
              <p className="text-sm font-semibold">
                Selected hub to pickup: {liveDistanceKm.toFixed(2)} km (straight-line)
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
        {ride.status === 'CANCELLED' && (
          <Link to="/" className="mt-4 block rounded-xl bg-brand py-3 text-center font-bold">
            Book another ride
          </Link>
        )}
        <Disclaimer />
      </div>
    </div>
  );
}
