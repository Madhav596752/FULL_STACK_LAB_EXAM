import { Estimate } from '../models/Estimate.js';
import { httpError } from '../utils/httpError.js';
import { haversineKm, isInServiceArea, toGeoPoint } from '../utils/geo.js';
import { getRoute } from './routing.service.js';
import { getSettings } from './settings.service.js';
import { getSurge } from './surge.service.js';

const ESTIMATE_VALID_MS = 5 * 60 * 1000;
const FARE_LOCK_TOLERANCE = 0.2;

// fare = max(minFare, round((base + perKm*km + perMin*min) * surge))
// Everything is in paise. The total is rounded to the nearest whole rupee (100 paise).
export function calculateFare({ km, min, surge, settings }) {
  const base = settings.baseFare;
  const distance = Math.round(settings.perKm * km);
  const time = Math.round(settings.perMin * min);
  const rounded = Math.round(((base + distance + time) * surge) / 100) * 100;
  return { base, distance, time, surge, total: Math.max(settings.minFare, rounded) };
}

// Captain gets captainSharePct of the fare, the platform keeps the rest.
export function splitFare(totalPaise, captainSharePct) {
  const captain = Math.round((totalPaise * captainSharePct) / 100);
  return { captain, platform: totalPaise - captain };
}

// Fare lock: if the real distance is within 20% of the estimate, the estimated fare stays.
// Otherwise the fare is recomputed from the real distance and time (used in Phase 2 at completion).
export function applyFareLock({ estimatedFare, estimatedKm, actualKm, actualMin, settings }) {
  const difference = Math.abs(actualKm - estimatedKm) / estimatedKm;
  if (difference <= FARE_LOCK_TOLERANCE) return estimatedFare;
  return calculateFare({ km: actualKm, min: actualMin, surge: estimatedFare.surge, settings });
}

// POST /fares/estimate returns the route AND the fare, so the rider sees the price before booking.
export async function createEstimate(riderId, pickup, drop) {
  const settings = await getSettings();

  if (!isInServiceArea(pickup, settings.serviceArea)) {
    throw httpError(400, 'OUT_OF_SERVICE_AREA', 'Sorry, we do not serve this pickup location yet');
  }
  if (haversineKm(pickup, drop) < 0.1) {
    throw httpError(400, 'SAME_LOCATION', 'Pickup and drop are too close to each other');
  }

  const route = await getRoute(pickup, drop);
  // The fare is stored with the estimate: /rides copies it from here, so a fare sent by the
  // client is never read. Surge is for the pickup's geohash6 cell, capped by admin settings.
  const surge = getSurge(pickup.lat, pickup.lng, settings.surgeCap);
  const fare = calculateFare({
    km: route.distanceM / 1000,
    min: route.durationS / 60,
    surge,
    settings,
  });
  const estimate = await Estimate.create({
    riderId,
    pickup: { address: pickup.address || '', point: toGeoPoint(pickup) },
    drop: { address: drop.address || '', point: toGeoPoint(drop) },
    route,
    fare,
    expiresAt: new Date(Date.now() + ESTIMATE_VALID_MS),
  });

  return {
    estimateId: estimate._id,
    pickup: estimate.pickup,
    drop: estimate.drop,
    route: estimate.route,
    fare: estimate.fare,
    expiresAt: estimate.expiresAt,
  };
}
