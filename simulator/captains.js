import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

// Resolve dependencies from either root node_modules or server/node_modules so running
// `npm run simulator` inside server/ works without duplicating node_modules.
const serverRequire = createRequire(new URL('../server/package.json', import.meta.url));

async function loadPackage(name) {
  try {
    return await import(name);
  } catch {
    return import(pathToFileURL(serverRequire.resolve(name)).href);
  }
}

const [{ default: axios }, { io }, polylineMod, { default: dotenv }] = await Promise.all([
  loadPackage('axios'),
  loadPackage('socket.io-client'),
  loadPackage('@mapbox/polyline'),
  loadPackage('dotenv'),
]);
const polyline = polylineMod.default || polylineMod;

dotenv.config({ path: new URL('../server/.env', import.meta.url) });

const PORT = Number(process.env.PORT) || 5000;
const API_URL = process.env.SIM_API_URL || `http://localhost:${PORT}/api/v1`;
const SOCKET_URL = process.env.SIM_SOCKET_URL || `http://localhost:${PORT}`;
const OSRM_URL = process.env.OSRM_URL || 'https://router.project-osrm.org';
const [CENTER_LAT, CENTER_LNG] = (process.env.SERVICE_CENTER || '27.4924,77.6737')
  .split(',')
  .map(Number);
const SERVICE_CENTER = { lat: CENTER_LAT, lng: CENTER_LNG };

const CAPTAIN_COUNT = 20;
const CAPTAIN_PASSWORD = process.env.SIM_CAPTAIN_PASSWORD || 'Captain@123';
const TICK_MS = 3000;
const STEP_METERS = Number(process.env.SIM_STEP_METERS) || 40;
const ROAM_RADIUS_KM = 5;
const ACCEPT_PROBABILITY = 0.6;
const DECISION_MIN_MS = 2000;
const DECISION_MAX_MS = 8000;
const FALLBACK_HUBS = ['gla-university', 'janam-bhoomi', 'chhatikara'];
const EARTH_RADIUS_M = 6371000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const toRad = (deg) => (deg * Math.PI) / 180;
const toDeg = (rad) => (rad * 180) / Math.PI;
const log = (state, msg) => console.log(`[${new Date().toISOString()}] ${state.label} ${msg}`);

function formatError(error) {
  return error?.response?.data?.error?.message || error.message;
}

function haversineM(a, b) {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

function bearingDeg(from, to) {
  if (from.lat === to.lat && from.lng === to.lng) return 0;
  const dLng = toRad(to.lng - from.lng);
  const y = Math.sin(dLng) * Math.cos(toRad(to.lat));
  const x =
    Math.cos(toRad(from.lat)) * Math.sin(toRad(to.lat)) -
    Math.sin(toRad(from.lat)) * Math.cos(toRad(to.lat)) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

function randomPointNearCenter(center, radiusKm) {
  const distKm = radiusKm * Math.sqrt(Math.random());
  const angle = Math.random() * 2 * Math.PI;
  const dLat = (distKm * Math.cos(angle)) / 111.32;
  const dLng = (distKm * Math.sin(angle)) / (111.32 * Math.cos(toRad(center.lat)));
  return { lat: center.lat + dLat, lng: center.lng + dLng };
}

// Resample polyline vertices into uniform stepMeters hops so 3 s ticks move smoothly.
function densifyCoords(coords, stepMeters) {
  if (coords.length === 0) return [];
  const points = coords.map(([lat, lng]) => ({ lat, lng }));
  const result = [points[0]];
  for (let i = 1; i < points.length; i += 1) {
    const start = points[i - 1];
    const end = points[i];
    const dist = haversineM(start, end);
    const steps = Math.max(1, Math.ceil(dist / stepMeters));
    for (let s = 1; s <= steps; s += 1) {
      const t = s / steps;
      result.push({
        lat: start.lat + (end.lat - start.lat) * t,
        lng: start.lng + (end.lng - start.lng) * t,
      });
    }
  }
  return result;
}

async function fetchOsrmRoute(from, to) {
  const url =
    `${OSRM_URL}/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}` +
    '?overview=full&geometries=polyline';
  try {
    const { data } = await axios.get(url, { timeout: 5000 });
    const encoded = data?.routes?.[0]?.geometry;
    if (!encoded) throw new Error('OSRM returned no route');
    return densifyCoords(polyline.decode(encoded), STEP_METERS);
  } catch (error) {
    console.warn(`OSRM fallback (${error.message})`);
    return densifyCoords(
      [
        [from.lat, from.lng],
        [to.lat, to.lng],
      ],
      STEP_METERS,
    );
  }
}

function decodeRidePolyline(encoded, from, to) {
  const raw = encoded ? polyline.decode(encoded) : [];
  const coords =
    raw.length >= 2
      ? raw
      : [
          [from.lat, from.lng],
          [to.lat, to.lng],
        ];
  const waypoints = densifyCoords(coords, STEP_METERS);
  waypoints.push(to);
  return waypoints;
}

function toLatLng(point) {
  return { lat: point.coordinates[1], lng: point.coordinates[0] };
}

function emitCurrentLocation(state) {
  if (!state.socket?.connected || !state.position) return;
  state.socket.emit('captain:location', {
    lat: state.position.lat,
    lng: state.position.lng,
    heading: state.heading,
    speed: STEP_METERS / (TICK_MS / 1000),
  });
}

async function assignRandomRoute(state, startFrom = state.position) {
  const from = startFrom || randomPointNearCenter(SERVICE_CENTER, ROAM_RADIUS_KM);
  const to = randomPointNearCenter(SERVICE_CENTER, ROAM_RADIUS_KM);
  const waypoints = await fetchOsrmRoute(from, to);
  state.waypoints = waypoints;
  state.waypointIndex = 0;
  state.position = waypoints[0];
  log(state, `new random OSRM route (${waypoints.length} waypoints)`);
}

function clearDecisionTimer(state) {
  if (state.decisionTimer) {
    clearTimeout(state.decisionTimer);
    state.decisionTimer = null;
  }
  state.pendingOfferRideId = null;
}

function declineOffer(state, rideId) {
  log(state, `declining offer for ride ${rideId}`);
  state.socket.emit('offer:decline', { rideId }, (reply) => {
    if (!reply?.ok) log(state, `decline ack for ${rideId}: ${reply?.message || 'closed'}`);
  });
}

async function acceptOffer(state, rideId) {
  try {
    log(state, `accepting offer for ride ${rideId}`);
    const { data } = await state.api.post(`/rides/${rideId}/accept`);
    const ride = data.data;
    const pickup = toLatLng(ride.pickup.point);
    state.activeRide = ride;
    state.mode = 'TO_PICKUP';
    state.waypoints = decodeRidePolyline(ride.captainRoute?.polyline, state.position, pickup);
    state.waypointIndex = 0;
    log(state, `accepted ride ${rideId}; driving to pickup (${state.waypoints.length} steps)`);
  } catch (error) {
    log(state, `accept failed for ${rideId}: ${formatError(error)}`);
  }
}

function handleOfferNew(state, offer) {
  if (state.mode !== 'ROAMING' || state.activeRide || state.decisionTimer) return;
  const delayMs = DECISION_MIN_MS + Math.random() * (DECISION_MAX_MS - DECISION_MIN_MS);
  const willAccept = Math.random() < ACCEPT_PROBABILITY;
  const action = willAccept ? 'accept' : 'decline';
  log(
    state,
    `offer:new ride ${offer.rideId} (${offer.distanceToPickup} m); will ${action} in ${(delayMs / 1000).toFixed(1)} s`,
  );
  state.pendingOfferRideId = offer.rideId;
  state.decisionTimer = setTimeout(() => {
    state.decisionTimer = null;
    state.pendingOfferRideId = null;
    if (state.mode !== 'ROAMING' || state.activeRide) return;
    if (willAccept) acceptOffer(state, offer.rideId);
    else declineOffer(state, offer.rideId);
  }, delayMs);
}

function handleOfferClosed(state, { rideId, reason }) {
  if (state.pendingOfferRideId === rideId) {
    clearDecisionTimer(state);
    log(state, `offer closed for ride ${rideId} (${reason || 'closed'})`);
  }
}

async function handleRideCancelled(state, { rideId }) {
  if (state.activeRide?.rideId !== rideId) return;
  log(state, `ride ${rideId} cancelled by rider; returning to patrol`);
  state.activeRide = null;
  state.mode = 'ROAMING';
  await assignRandomRoute(state, state.position);
}

async function arriveAndStartRide(state) {
  const ride = state.activeRide;
  if (!ride) return;
  state.busyAction = true;
  try {
    if (ride.status === 'ACCEPTED') {
      // Allow the socket location ping at pickup to hit liveStore before /arrived checks 200 m radius.
      await sleep(200);
      log(state, `arrived at pickup for ride ${ride.rideId}; calling /arrived`);
      await state.api.post(`/rides/${ride.rideId}/arrived`);
      ride.status = 'ARRIVED';
    }

    const { data: otpRes } = await state.api.get(`/rides/${ride.rideId}/sim-otp`);
    const otp = otpRes.data.otp;
    log(state, `read simulator OTP ${otp} for ride ${ride.rideId}; calling /start`);
    await state.api.post(`/rides/${ride.rideId}/start`, { otp });

    const pickup = toLatLng(ride.pickup.point);
    const drop = toLatLng(ride.drop.point);
    state.mode = 'ON_TRIP';
    state.waypoints = decodeRidePolyline(ride.route?.polyline, pickup, drop);
    state.waypointIndex = 0;
    log(state, `started ride ${ride.rideId}; driving route to drop (${state.waypoints.length} steps)`);
  } catch (error) {
    log(state, `pickup/start failed for ${ride.rideId}: ${formatError(error)}`);
    if (error?.response?.status === 404 && error?.response?.config?.url?.includes('sim-otp')) {
      log(state, 'Set SIM_ALLOW_OTP=true in server/.env so /rides/:id/sim-otp is enabled.');
    }
    await syncCaptainRecovery(state);
  } finally {
    state.busyAction = false;
  }
}

async function completeActiveRide(state) {
  const ride = state.activeRide;
  if (!ride) return;
  state.busyAction = true;
  try {
    log(state, `reached drop for ride ${ride.rideId}; calling /complete`);
    await state.api.post(`/rides/${ride.rideId}/complete`);
    log(state, `completed ride ${ride.rideId}; resuming patrol`);
    state.activeRide = null;
    state.mode = 'ROAMING';
    await assignRandomRoute(state, state.position);
  } catch (error) {
    log(state, `complete failed for ${ride.rideId}: ${formatError(error)}`);
    await syncCaptainRecovery(state);
  } finally {
    state.busyAction = false;
  }
}

async function syncCaptainRecovery(state) {
  try {
    const { data } = await state.api.get('/rides/current');
    if (!data.data) {
      state.activeRide = null;
      state.mode = 'ROAMING';
      await assignRandomRoute(state, state.position);
    }
  } catch (error) {
    log(state, `recovery check failed: ${formatError(error)}`);
  }
}

async function tickCaptain(state) {
  if (!state.socket?.connected || state.busyAction || state.waypoints.length === 0) return;

  if (state.waypointIndex < state.waypoints.length - 1) {
    const prev = state.position || state.waypoints[state.waypointIndex];
    state.waypointIndex += 1;
    const next = state.waypoints[state.waypointIndex];
    state.heading = bearingDeg(prev, next);
    state.position = next;
  }
  emitCurrentLocation(state);

  if (state.waypointIndex < state.waypoints.length - 1) return;
  if (state.mode === 'ROAMING') {
    state.busyAction = true;
    try {
      await assignRandomRoute(state, state.position);
    } finally {
      state.busyAction = false;
    }
  } else if (state.mode === 'TO_PICKUP') {
    await arriveAndStartRide(state);
  } else if (state.mode === 'ON_TRIP') {
    await completeActiveRide(state);
  }
}

function attachSocketHandlers(state) {
  const socket = io(SOCKET_URL, { auth: { token: state.token, simulated: true } });
  state.socket = socket;
  socket.on('connect', () => {
    log(state, `socket connected (hub=${state.hubId})`);
    emitCurrentLocation(state);
  });
  socket.on('connect_error', (err) => log(state, `socket error: ${err.message}`));
  socket.on('offer:new', (offer) => handleOfferNew(state, offer));
  socket.on('offer:closed', (payload) => handleOfferClosed(state, payload));
  socket.on('ride:closed', (payload) => handleOfferClosed(state, payload));
  socket.on('ride:cancelled', (payload) => handleRideCancelled(state, payload));
}

async function fetchHubIds(api) {
  try {
    const { data } = await api.get('/captains/hubs');
    const ids = data?.data?.map((hub) => hub.id).filter(Boolean);
    return ids?.length ? ids : FALLBACK_HUBS;
  } catch {
    return FALLBACK_HUBS;
  }
}

async function resumeInterruptedRide(state) {
  const { data } = await state.api.get('/rides/current');
  const ride = data.data;
  if (!ride) return;
  state.activeRide = ride;
  const pickup = toLatLng(ride.pickup.point);
  const drop = toLatLng(ride.drop.point);
  if (ride.status === 'ACCEPTED') {
    state.mode = 'TO_PICKUP';
    state.waypoints = decodeRidePolyline(ride.captainRoute?.polyline, state.position, pickup);
  } else if (ride.status === 'ARRIVED') {
    state.mode = 'TO_PICKUP';
    state.waypoints = [pickup];
  } else if (ride.status === 'STARTED') {
    state.mode = 'ON_TRIP';
    state.waypoints = decodeRidePolyline(ride.route?.polyline, state.position, drop);
  }
  state.waypointIndex = 0;
  log(state, `resumed active ride ${ride.rideId} (${ride.status})`);
}

async function startCaptain(index, hubIds) {
  const email = `captain${index}@demo.com`;
  const loginRes = await axios.post(`${API_URL}/auth/login`, { email, password: CAPTAIN_PASSWORD });
  const token = loginRes.data.data.token;
  const api = axios.create({
    baseURL: API_URL,
    headers: { Authorization: `Bearer ${token}` },
  });
  const availableHubs = hubIds || (await fetchHubIds(api));
  const hubId = availableHubs[(index - 1) % availableHubs.length];
  const state = {
    index,
    email,
    label: `[captain${index}]`,
    token,
    api,
    hubId,
    socket: null,
    position: null,
    heading: 0,
    mode: 'ROAMING',
    waypoints: [],
    waypointIndex: 0,
    activeRide: null,
    decisionTimer: null,
    pendingOfferRideId: null,
    busyAction: false,
    tickTimer: null,
  };

  log(state, 'logged in');
  await assignRandomRoute(state);
  try {
    await api.patch('/captains/me/status', { status: 'ONLINE', hubId });
    log(state, `status ONLINE at hub ${hubId}`);
  } catch (error) {
    if (error?.response?.data?.error?.code === 'CAPTAIN_ON_TRIP') {
      await resumeInterruptedRide(state);
    } else {
      throw error;
    }
  }
  attachSocketHandlers(state);
  state.tickTimer = setInterval(() => tickCaptain(state), TICK_MS);
  return { state, hubIds: availableHubs };
}

async function main() {
  console.log(`Starting ${CAPTAIN_COUNT} simulated captains against ${API_URL}`);
  const captains = [];
  let hubIds = null;

  for (let i = 1; i <= CAPTAIN_COUNT; i += 1) {
    try {
      const started = await startCaptain(i, hubIds);
      hubIds = started.hubIds;
      captains.push(started.state);
    } catch (error) {
      console.error(`[captain${i}] failed to start: ${formatError(error)}`);
    }
    // Slight stagger avoids hitting OSRM public demo bursts at startup.
    await sleep(150);
  }

  const shutdown = () => {
    console.log('\nShutting down captain simulator...');
    for (const state of captains) {
      clearDecisionTimer(state);
      if (state.tickTimer) clearInterval(state.tickTimer);
      state.socket?.disconnect();
    }
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((error) => {
  console.error('Simulator crashed:', formatError(error));
  process.exit(1);
});
