import { useEffect, useRef, useState } from 'react';
import { Marker } from 'react-leaflet';
import toast from 'react-hot-toast';
import { api, getErrorCode, getErrorMessage } from '../../api/client.js';
import { connectSocket, disconnectSocket } from '../../api/socket.js';
import { useAuthStore } from '../../store/authStore.js';
import { getCurrentPosition } from '../../utils/location.js';
import TopBar from '../../components/TopBar.jsx';
import Disclaimer from '../../components/Disclaimer.jsx';
import MapBase from '../../map/MapBase.jsx';
import RecenterOnce from '../../map/RecenterOnce.jsx';
import { captainIcon } from '../../map/markers.js';
import CaptainOnboardForm from './CaptainOnboardForm.jsx';

const PING_EVERY_MS = 4000; // the spec asks for a location every 3-5 seconds

const STATUS_LABEL = {
  OFFLINE: '⚫ You are offline',
  ONLINE: '🟢 You are online',
  ON_TRIP: '🏍 On a trip',
};

export default function CaptainHomePage() {
  const token = useAuthStore((state) => state.token);
  const [captain, setCaptain] = useState(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [toggling, setToggling] = useState(false);
  const [position, setPosition] = useState(null);
  const latest = useRef(null); // newest position, sent to the server by the interval below

  async function loadCaptain() {
    setLoading(true);
    setLoadError('');
    try {
      const { data } = await api.get('/captains/me');
      setCaptain(data.data);
      // GeoJSON is [lng, lat]
      const coords = data.data.location?.coordinates;
      if (coords) {
        latest.current = { lat: coords[1], lng: coords[0] };
        setPosition(latest.current);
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

  // While ONLINE: watch the GPS and send the latest position over the socket every few seconds.
  const isActive = captain?.status === 'ONLINE' || captain?.status === 'ON_TRIP';
  useEffect(() => {
    if (!isActive) return;

    const socket = connectSocket(token);
    socket.on('connect_error', (error) => toast.error(`Live connection failed: ${error.message}`));

    const watchId = navigator.geolocation?.watchPosition(
      (pos) => {
        latest.current = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          heading: pos.coords.heading,
          speed: pos.coords.speed,
        };
        setPosition(latest.current);
      },
      () => {}, // if GPS fails we keep sending the last known position
      { enableHighAccuracy: true },
    );
    const timer = setInterval(() => {
      if (latest.current) socket.emit('captain:location', latest.current);
    }, PING_EVERY_MS);

    return () => {
      clearInterval(timer);
      if (watchId !== undefined) navigator.geolocation.clearWatch(watchId);
      disconnectSocket();
    };
  }, [isActive, token]);

  async function toggleStatus() {
    const goingOnline = captain.status === 'OFFLINE';
    setToggling(true);
    try {
      const body = { status: goingOnline ? 'ONLINE' : 'OFFLINE' };
      if (goingOnline) {
        const { lat, lng } = await getCurrentPosition();
        latest.current = { lat, lng };
        setPosition(latest.current);
        Object.assign(body, { lat, lng });
      }
      const { data } = await api.patch('/captains/me/status', body);
      setCaptain(data.data);
      toast.success(goingOnline ? 'You are online' : 'You are offline');
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setToggling(false);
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
              <RecenterOnce position={position} />
              {position && <Marker position={[position.lat, position.lng]} icon={captainIcon} />}
            </MapBase>
          </div>
          <div className="z-[1000] rounded-t-2xl bg-white p-4 shadow-2xl">
            <p className="mb-3 text-center font-semibold">{STATUS_LABEL[captain.status]}</p>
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
