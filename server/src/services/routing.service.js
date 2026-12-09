import polyline from '@mapbox/polyline';
import { env } from '../config/env.js';
import { haversineKm } from '../utils/geo.js';

// Public OSRM is rate limited, so we cache answers for a few minutes.
const CACHE_TTL_MS = 5 * 60 * 1000;
const cache = new Map(); // "lat,lng|lat,lng" -> { route, expiresAt }

const roundedKey = (from, to) =>
  [from, to].map((p) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`).join('|');

async function fetchFromOsrm(from, to) {
  const url =
    `${env.osrmUrl}/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}` +
    '?overview=full&geometries=polyline';
  const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`OSRM responded ${response.status}`);

  const data = await response.json();
  if (data.code !== 'Ok' || data.routes.length === 0) throw new Error('OSRM found no route');

  const best = data.routes[0];
  return {
    polyline: best.geometry, // encoded polyline string, decoded on the client
    distanceM: Math.round(best.distance),
    durationS: Math.round(best.duration),
    approximate: false,
  };
}

// Used when OSRM is down: straight-line distance x 1.3 at 25 km/h, flagged as approximate.
function fallbackRoute(from, to) {
  const km = haversineKm(from, to) * 1.3;
  return {
    polyline: polyline.encode([
      [from.lat, from.lng],
      [to.lat, to.lng],
    ]),
    distanceM: Math.round(km * 1000),
    durationS: Math.round((km / 25) * 3600),
    approximate: true,
  };
}

export async function getRoute(from, to) {
  const key = roundedKey(from, to);
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.route;

  let route;
  try {
    route = await fetchFromOsrm(from, to);
  } catch (error) {
    console.warn(`Routing fallback used: ${error.message}`);
    route = fallbackRoute(from, to);
  }

  // Fallback answers are cached for a shorter time so we retry OSRM soon.
  const ttl = route.approximate ? 30 * 1000 : CACHE_TTL_MS;
  cache.set(key, { route, expiresAt: Date.now() + ttl });
  return route;
}
