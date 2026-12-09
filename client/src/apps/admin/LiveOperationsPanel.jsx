import { useCallback, useEffect, useRef, useState } from 'react';
import { Marker, Popup, useMap } from 'react-leaflet';
import toast from 'react-hot-toast';
import { api, getErrorMessage } from '../../api/client.js';
import { connectSocket, disconnectSocket } from '../../api/socket.js';
import { useAuthStore } from '../../store/authStore.js';
import { formatKm, formatRupees } from '../../utils/format.js';
import MapBase from '../../map/MapBase.jsx';
import { captainIcon } from '../../map/markers.js';

function FitLiveMapOnce({ points }) {
  const map = useMap();
  const fitted = useRef(false);

  useEffect(() => {
    if (fitted.current || points.length === 0) return;
    if (points.length === 1) map.setView(points[0], 14);
    else map.fitBounds(points, { padding: [40, 40] });
    fitted.current = true;
  }, [map, points]);

  return null;
}

export default function LiveOperationsPanel() {
  const token = useAuthStore((state) => state.token);
  const [captains, setCaptains] = useState([]);
  const [rides, setRides] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/admin/live');
      setCaptains(data.data.captains);
      setRides(data.data.rides);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(() => load(true), 15000);
    const socket = connectSocket(token);
    const updateLocation = (update) => {
      setCaptains((current) =>
        current.map((captain) =>
          captain.captainId === update.captainId
            ? {
                ...captain,
                status: update.status,
                rideId: update.rideId,
                connected: true,
                location: { lat: update.lat, lng: update.lng },
              }
            : captain,
        ),
      );
    };
    const onSocketError = (socketError) =>
      toast.error(`Live operations connection failed: ${socketError.message}`);
    socket.on('admin:live', updateLocation);
    socket.on('connect_error', onSocketError);
    return () => {
      clearInterval(timer);
      socket.off('admin:live', updateLocation);
      socket.off('connect_error', onSocketError);
      disconnectSocket();
    };
  }, [load, token]);

  const points = captains
    .filter((captain) => captain.location)
    .map((captain) => [captain.location.lat, captain.location.lng]);

  return (
    <section>
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold">Live operations</h2>
          <p className="text-sm text-gray-600">Captain positions update over Socket.IO.</p>
        </div>
        <button onClick={() => load()} className="rounded-lg border bg-white px-3 py-2 text-sm">
          Refresh
        </button>
      </div>
      {error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-danger">{error}</p>}
      {loading ? (
        <p className="animate-pulse py-8 text-center text-gray-500">Loading live operations…</p>
      ) : (
        <>
          <div className="h-[45dvh] min-h-72 overflow-hidden rounded-xl border bg-white">
            <MapBase>
              <FitLiveMapOnce points={points} />
              {captains.map(
                (captain) =>
                  captain.location && (
                    <Marker
                      key={captain.captainId}
                      position={[captain.location.lat, captain.location.lng]}
                      icon={captainIcon}
                    >
                      <Popup>
                        <strong>{captain.name}</strong>
                        <br />
                        {captain.status} · {captain.connected ? 'Connected' : 'Signal lost'}
                        {captain.rideId && (
                          <>
                            <br />
                            Ride {captain.rideId}
                          </>
                        )}
                      </Popup>
                    </Marker>
                  ),
              )}
            </MapBase>
          </div>

          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <article className="rounded-xl bg-white p-4 shadow-sm">
              <h3 className="mb-2 font-bold">Captains online or on trip</h3>
              {captains.length === 0 ? (
                <p className="text-sm text-gray-500">No active captains.</p>
              ) : (
                <ul className="divide-y">
                  {captains.map((captain) => (
                    <li key={captain.captainId} className="py-2 text-sm">
                      <p className="font-semibold">
                        {captain.name} · {captain.status}
                      </p>
                      <p className="text-gray-600">
                        {captain.hubId || 'No hub'} ·{' '}
                        {captain.connected ? 'Connected' : 'Signal lost'}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </article>
            <article className="rounded-xl bg-white p-4 shadow-sm">
              <h3 className="mb-2 font-bold">Active rides</h3>
              {rides.length === 0 ? (
                <p className="text-sm text-gray-500">No active rides.</p>
              ) : (
                <ul className="divide-y">
                  {rides.map((ride) => (
                    <li key={ride.rideId} className="py-2 text-sm">
                      <p className="font-semibold">
                        {ride.status} · {ride.rider?.name || 'Rider'}
                      </p>
                      <p>{ride.captain?.name || 'Waiting for captain'}</p>
                      <p className="text-gray-600">
                        {formatKm(ride.route.distanceM)} · {ride.pickup.address} →{' '}
                        {ride.drop.address}
                      </p>
                      {ride.fare && <p>{formatRupees(ride.fare.total)}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </article>
          </div>
        </>
      )}
    </section>
  );
}
