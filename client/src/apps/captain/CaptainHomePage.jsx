import { useEffect, useMemo, useState } from 'react';
import { Marker, Polyline, Popup } from 'react-leaflet';
import polyline from '@mapbox/polyline';
import toast from 'react-hot-toast';
import { api, getErrorCode, getErrorMessage } from '../../api/client.js';
import { connectSocket, disconnectSocket } from '../../api/socket.js';
import { useAuthStore } from '../../store/authStore.js';
import { formatKm, formatMinutes } from '../../utils/format.js';
import { haversineKm } from '../../utils/geo.js';
import TopBar from '../../components/TopBar.jsx';
import Disclaimer from '../../components/Disclaimer.jsx';
import MapBase from '../../map/MapBase.jsx';
import RecenterOnce from '../../map/RecenterOnce.jsx';
import FitBounds from '../../map/FitBounds.jsx';
import {
  captainIcon,
  dropIcon,
  pickupIcon,
  separatedCaptainIcon,
  separatedDropIcon,
  separatedPickupIcon,
} from '../../map/markers.js';
import CaptainOnboardForm from './CaptainOnboardForm.jsx';

const STATUS_LABEL = {
  OFFLINE: '⚫ You are offline',
  ONLINE: '🟢 You are online',
  ON_TRIP: '🏍 On a trip',
};

export default function CaptainHomePage() {
  const token = useAuthStore((state) => state.token);
  const [captain, setCaptain] = useState(null);
  const [hubs, setHubs] = useState([]);
  const [hubId, setHubId] = useState('');
  const [offers, setOffers] = useState([]);
  const [activeRide, setActiveRide] = useState(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [toggling, setToggling] = useState(false);
  const [position, setPosition] = useState(null);

  async function loadCaptain() {
    setLoading(true);
    setLoadError('');
    try {
      const { data: hubsResponse } = await api.get('/captains/hubs');
      const { data } = await api.get('/captains/me');
      setCaptain(data.data);
      setHubs(hubsResponse.data);
      setHubId(data.data.hubId || hubsResponse.data[0]?.id || '');
      const selectedHub = hubsResponse.data.find((hub) => hub.id === data.data.hubId);
      // GeoJSON is [lng, lat]
      const coords = data.data.location?.coordinates;
      const currentPosition =
        ['ONLINE', 'ON_TRIP'].includes(data.data.status) && selectedHub
          ? selectedHub.location
          : coords
            ? { lat: coords[1], lng: coords[0] }
            : null;
      if (currentPosition) setPosition(currentPosition);
      if (data.data.status === 'ON_TRIP') {
        const { data: currentRide } = await api.get('/rides/current');
        setActiveRide(currentRide.data);
      }
    } catch (error) {
      if (getErrorCode(error) === 'NOT_ONBOARDED') setNeedsOnboarding(true);
      else setLoadError(getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCaptain();
  }, []);

  // Virtual captains remain at their selected hub for the full ride.
  const isActive = captain?.status === 'ONLINE' || captain?.status === 'ON_TRIP';
  const captainRoute = useMemo(
    () =>
      activeRide?.captainRoute?.polyline ? polyline.decode(activeRide.captainRoute.polyline) : [],
    [activeRide],
  );
  const tripRoute = useMemo(
    () => (activeRide?.route?.polyline ? polyline.decode(activeRide.route.polyline) : []),
    [activeRide],
  );
  const captainMapPoints =
    captainRoute.length > 0 || tripRoute.length > 0
      ? [...captainRoute, ...tripRoute]
      : [activeRide?.pickup?.point, activeRide?.drop?.point]
          .filter(Boolean)
          .map((point) => [point.coordinates[1], point.coordinates[0]]);
  const pickupPosition = activeRide?.pickup?.point
    ? {
        lat: activeRide.pickup.point.coordinates[1],
        lng: activeRide.pickup.point.coordinates[0],
      }
    : null;
  const dropPosition = activeRide?.drop?.point
    ? {
        lat: activeRide.drop.point.coordinates[1],
        lng: activeRide.drop.point.coordinates[0],
      }
    : null;
  const captainAtPickup =
    position && pickupPosition && haversineKm(position, pickupPosition) <= 0.03;
  const captainAtDrop = position && dropPosition && haversineKm(position, dropPosition) <= 0.03;

  useEffect(() => {
    if (!isActive) return;

    const socket = connectSocket(token);
    const onConnectionError = (error) => toast.error(`Live connection failed: ${error.message}`);
    socket.on('connect_error', onConnectionError);
    const addOffer = (offer) => {
      setOffers((current) =>
        current.some((item) => item.rideId === offer.rideId) ? current : [...current, offer],
      );
    };
    const removeOffer = ({ rideId }) =>
      setOffers((current) => current.filter((offer) => offer.rideId !== rideId));
    const onRideAccepted = (ride) => {
      setActiveRide(ride);
      setOffers([]);
      setCaptain((current) => ({ ...current, status: 'ON_TRIP', currentRideId: ride.rideId }));
      if (ride.captainLocation) setPosition(ride.captainLocation);
    };
    const onRideCancelled = ({ rideId, captainLocation }) => {
      setActiveRide((current) => (current?.rideId === rideId ? null : current));
      setCaptain((current) =>
        current?.currentRideId === rideId
          ? { ...current, status: 'ONLINE', currentRideId: null }
          : current,
      );
      if (captainLocation) setPosition(captainLocation);
    };
    socket.on('ride:request', addOffer);
    socket.on('ride:closed', removeOffer);
    socket.on('ride:accepted', onRideAccepted);
    socket.on('ride:cancelled', onRideCancelled);

    return () => {
      socket.off('ride:request', addOffer);
      socket.off('ride:closed', removeOffer);
      socket.off('ride:accepted', onRideAccepted);
      socket.off('ride:cancelled', onRideCancelled);
      socket.off('connect_error', onConnectionError);
      disconnectSocket();
    };
  }, [isActive, token]);

  async function toggleStatus() {
    const goingOnline = captain.status === 'OFFLINE';
    setToggling(true);
    try {
      const body = { status: goingOnline ? 'ONLINE' : 'OFFLINE' };
      if (goingOnline) body.hubId = hubId;
      const { data } = await api.patch('/captains/me/status', body);
      setCaptain(data.data);
      if (goingOnline && data.data.location?.coordinates) {
        setPosition({
          lat: data.data.location.coordinates[1],
          lng: data.data.location.coordinates[0],
        });
      }
      toast.success(goingOnline ? 'You are online' : 'You are offline');
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setToggling(false);
    }
  }

  async function acceptOffer(offer) {
    try {
      const { data } = await api.post(`/rides/${offer.rideId}/accept`);
      setActiveRide(data.data);
      setOffers([]);
      setCaptain((current) => ({
        ...current,
        status: 'ON_TRIP',
        currentRideId: data.data.rideId,
      }));
      if (data.data.captainLocation) {
        setPosition(data.data.captainLocation);
      }
      toast.success('Ride accepted');
    } catch (error) {
      setOffers((current) => current.filter((item) => item.rideId !== offer.rideId));
      toast.error(getErrorMessage(error));
    }
  }

  if (loading) {
    return (
      <div className="flex h-dvh items-center justify-center">
        <p className="animate-pulse text-gray-500">Loading…</p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="p-6 text-center">
        <p className="mb-4 text-danger">{loadError}</p>
        <button onClick={loadCaptain} className="rounded-lg bg-brand px-4 py-2 font-semibold">
          Try again
        </button>
      </div>
    );
  }

  if (needsOnboarding) {
    return (
      <div className="min-h-dvh">
        <TopBar title="Captain" />
        <CaptainOnboardForm
          onDone={(created) => {
            setCaptain(created);
            setNeedsOnboarding(false);
          }}
        />
        <Disclaimer />
      </div>
    );
  }

  return (
    <div className="flex h-dvh flex-col">
      <TopBar title="Captain" />

      {!captain.approved ? (
        <div className="p-6 text-center">
          <p className="text-4xl">⏳</p>
          <h2 className="mt-2 text-xl font-bold">Waiting for approval</h2>
          <p className="mt-1 text-sm text-gray-600">
            An admin must approve {captain.vehicle.number} before you can go online.
          </p>
          <button
            onClick={loadCaptain}
            className="mt-4 rounded-lg bg-brand px-4 py-2 font-semibold"
          >
            Check again
          </button>
        </div>
      ) : (
        <>
          <div className="relative flex-1">
            <MapBase>
              {activeRide && <FitBounds points={captainMapPoints} />}
              {!activeRide && <RecenterOnce position={position} />}
              {captainRoute.length > 0 && (
                <Polyline positions={captainRoute} pathOptions={{ color: '#EAB308', weight: 5 }} />
              )}
              {tripRoute.length > 0 && (
                <Polyline positions={tripRoute} pathOptions={{ color: '#2563EB', weight: 5 }} />
              )}
              {activeRide?.pickup?.point && (
                <Marker
                  position={[
                    activeRide.pickup.point.coordinates[1],
                    activeRide.pickup.point.coordinates[0],
                  ]}
                  icon={captainAtPickup ? separatedPickupIcon : pickupIcon}
                >
                  <Popup>
                    Rider pickup · {activeRide.rider?.name} · {activeRide.pickup.address}
                  </Popup>
                </Marker>
              )}
              {activeRide?.drop?.point && (
                <Marker
                  position={[
                    activeRide.drop.point.coordinates[1],
                    activeRide.drop.point.coordinates[0],
                  ]}
                  icon={captainAtDrop ? separatedDropIcon : dropIcon}
                >
                  <Popup>Destination · {activeRide.drop.address}</Popup>
                </Marker>
              )}
              {position && (
                <Marker
                  position={[position.lat, position.lng]}
                  icon={captainAtPickup || captainAtDrop ? separatedCaptainIcon : captainIcon}
                />
              )}
            </MapBase>
            {activeRide && (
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
          </div>
          <div className="z-[1000] rounded-t-2xl bg-white p-4 shadow-2xl">
            <p className="mb-3 text-center font-semibold">{STATUS_LABEL[captain.status]}</p>
            {captain.status === 'OFFLINE' && (
              <label className="mb-3 block text-sm font-semibold">
                Start from hub
                <select
                  value={hubId}
                  onChange={(event) => setHubId(event.target.value)}
                  disabled={toggling}
                  className="mt-1 w-full rounded-lg border border-gray-300 p-3"
                >
                  {hubs.map((hub) => (
                    <option key={hub.id} value={hub.id}>
                      {hub.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {activeRide && (
              <div className="mb-3 rounded-lg bg-green-50 p-3 text-sm">
                <p className="font-bold">Ride accepted · {activeRide.rider?.name}</p>
                <p>{activeRide.rider?.phone}</p>
                <p className="mt-1">Pickup: {activeRide.pickup.address}</p>
                <p>Drop: {activeRide.drop.address}</p>
                {Number.isFinite(activeRide.captainDistanceM) &&
                  Number.isFinite(activeRide.captainEtaS) && (
                    <p>
                      To pickup: {formatKm(activeRide.captainDistanceM)} · ETA{' '}
                      {formatMinutes(activeRide.captainEtaS)}
                    </p>
                  )}
                {activeRide.fare && (
                  <p className="mt-1 font-semibold">
                    Fare: ₹{(activeRide.fare.total / 100).toFixed(2)}
                  </p>
                )}
              </div>
            )}
            {!activeRide && captain.status === 'ONLINE' && offers.length > 0 && (
              <div className="mb-3 max-h-52 space-y-2 overflow-y-auto">
                {offers.map((offer) => (
                  <div key={offer.rideId} className="rounded-lg border p-3">
                    <p className="font-bold">New ride request</p>
                    <p className="text-sm">Pickup: {offer.pickup.address}</p>
                    <p className="text-sm">Drop: {offer.drop.address}</p>
                    <p className="text-xs text-gray-600">
                      Trip: {(offer.route.distanceM / 1000).toFixed(1)} km
                    </p>
                    <button
                      onClick={() => acceptOffer(offer)}
                      className="mt-2 w-full rounded-lg bg-brand py-2 font-semibold"
                    >
                      Accept ride
                    </button>
                  </div>
                ))}
              </div>
            )}
            <button
              onClick={toggleStatus}
              disabled={toggling || captain.status === 'ON_TRIP'}
              className={`w-full rounded-xl py-4 text-lg font-bold disabled:opacity-50 ${
                captain.status === 'OFFLINE' ? 'bg-brand' : 'bg-ink text-white'
              }`}
            >
              {toggling
                ? 'Please wait…'
                : captain.status === 'OFFLINE'
                  ? 'Go online'
                  : 'Go offline'}
            </button>
            <Disclaimer />
          </div>
        </>
      )}
    </div>
  );
}
