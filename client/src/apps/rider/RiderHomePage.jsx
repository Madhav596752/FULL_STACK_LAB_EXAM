import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Marker, useMapEvents } from 'react-leaflet';
import toast from 'react-hot-toast';
import { api, getErrorMessage } from '../../api/client.js';
import { reverseGeocode } from '../../api/geocode.js';
import { useAuthStore } from '../../store/authStore.js';
import { useRideStore } from '../../store/rideStore.js';
import { connectSocket, disconnectSocket } from '../../api/socket.js';
import { getCurrentPosition } from '../../utils/location.js';
import MapBase from '../../map/MapBase.jsx';
import FitBounds from '../../map/FitBounds.jsx';
import PlaceSearch from '../../map/PlaceSearch.jsx';
import { dropIcon, pickupIcon } from '../../map/markers.js';
import Disclaimer from '../../components/Disclaimer.jsx';

// Lets the user tap the map to set whichever field (pickup/drop) is active.
function MapClickHandler({ onPick }) {
  useMapEvents({ click: (event) => onPick(event.latlng.lat, event.latlng.lng) });
  return null;
}

export default function RiderHomePage() {
  const navigate = useNavigate();
  const logout = useAuthStore((state) => state.logout);
  const token = useAuthStore((state) => state.token);
  const { pickup, drop, setPickup, setDrop, setEstimate } = useRideStore();
  const [active, setActive] = useState('pickup'); // which field the next map tap fills
  const [loading, setLoading] = useState(false);
  const [onlineCaptains, setOnlineCaptains] = useState(0);

  const setters = { pickup: setPickup, drop: setDrop };

  useEffect(() => {
    const socket = connectSocket(token);
    const updateCount = ({ count }) => setOnlineCaptains(count);
    socket.on('captains:count', updateCount);
    api
      .get('/rides/current')
      .then(({ data }) => {
        if (data.data) navigate(`/ride/${data.data.rideId}`, { replace: true });
      })
      .catch((error) => toast.error(getErrorMessage(error)));
    return () => {
      socket.off('captains:count', updateCount);
      disconnectSocket();
    };
  }, [navigate, token]);

  // Pin dropped or dragged: show it immediately, then look up its address.
  async function setFromCoords(kind, lat, lng) {
    setters[kind]({ lat, lng, address: 'Finding address…' });
    const address = await reverseGeocode(lat, lng);
    setters[kind]({ lat, lng, address });
  }

  function chooseOnMap(lat, lng) {
    setFromCoords(active, lat, lng);
    if (active === 'pickup' && !drop) setActive('drop');
  }

  function selectPlace(kind, place) {
    setters[kind](place);
    if (kind === 'pickup' && !drop) setActive('drop');
  }

  async function useMyLocation() {
    const { lat, lng } = await getCurrentPosition();
    setFromCoords('pickup', lat, lng);
    setActive('drop');
  }

  async function seeFare() {
    setLoading(true);
    try {
      const { data } = await api.post('/fares/estimate', { pickup, drop });
      setEstimate(data.data);
      navigate('/ride/estimate');
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }

  const points = [pickup, drop].filter(Boolean).map((p) => [p.lat, p.lng]);

  return (
    <div className="relative h-dvh">
      <MapBase>
        <MapClickHandler onPick={chooseOnMap} />
        <FitBounds points={points} />
        {pickup && (
          <Marker
            position={[pickup.lat, pickup.lng]}
            icon={pickupIcon}
            draggable
            eventHandlers={{
              dragend: (e) =>
                setFromCoords('pickup', e.target.getLatLng().lat, e.target.getLatLng().lng),
            }}
          />
        )}
        {drop && (
          <Marker
            position={[drop.lat, drop.lng]}
            icon={dropIcon}
            draggable
            eventHandlers={{
              dragend: (e) =>
                setFromCoords('drop', e.target.getLatLng().lat, e.target.getLatLng().lng),
            }}
          />
        )}
      </MapBase>

      <button
        onClick={logout}
        className="absolute right-3 top-3 z-[1000] rounded-lg bg-ink px-3 py-2 text-sm font-semibold text-white"
      >
        Logout
      </button>
      <div className="absolute left-3 top-3 z-[1000] rounded-lg bg-white px-3 py-2 text-sm font-semibold shadow">
        Online captains: {onlineCaptains}
      </div>

      <div className="absolute inset-x-0 bottom-0 z-[1000] rounded-t-2xl bg-white p-4 shadow-2xl">
        <h2 className="mb-3 text-lg font-bold">Where to?</h2>
        <div className="space-y-3">
          <PlaceSearch
            label="Pickup"
            place={pickup}
            active={active === 'pickup'}
            onFocus={() => setActive('pickup')}
            onSelect={(place) => selectPlace('pickup', place)}
          />
          <button onClick={useMyLocation} className="text-sm font-semibold underline">
            Use my current location
          </button>
          <PlaceSearch
            label="Drop"
            place={drop}
            active={active === 'drop'}
            onFocus={() => setActive('drop')}
            onSelect={(place) => selectPlace('drop', place)}
          />
        </div>
        <button
          onClick={seeFare}
          disabled={!pickup || !drop || loading}
          className="mt-4 w-full rounded-xl bg-brand py-3 text-lg font-bold disabled:opacity-50"
        >
          {loading ? 'Calculating route…' : 'Review route'}
        </button>
        <div className="mt-3 flex items-center justify-center gap-4 text-sm font-semibold">
          <Link to="/history" className="underline">
            Ride history
          </Link>
          <Link to="/wallet" className="underline">
            Wallet
          </Link>
          <Link to="/support" className="underline">
            Support
          </Link>
        </div>
        <Disclaimer />
      </div>
    </div>
  );
}
