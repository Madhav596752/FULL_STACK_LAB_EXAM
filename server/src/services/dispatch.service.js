import { env } from '../config/env.js';
import { Captain } from '../models/Captain.js';
import { Offer } from '../models/Offer.js';
import { Ride } from '../models/Ride.js';
import { getIo, isCaptainSocketConnected } from '../realtime/socket.js';
import * as liveStore from '../store/liveStore.js';
import { httpError } from '../utils/httpError.js';
import { acceptRide, getOfferFare, markNoCaptain } from './ride.service.js';

// Search 2 km first, then widen. Nearest captain gets the offer, so a close bike is
// never skipped just because a farther one was found first.
const RADII_KM = [2, 4, 6];
const MAX_DISPATCH_MS = 3 * 60 * 1000; // give up after 3 minutes even if radii are not exhausted
const STALE_AFTER_MS = 30000; // a captain not seen for 30 s is treated as gone
const RETRY_BUSY_MS = 2000; // everyone nearby was busy with another offer: look again shortly

// rideId -> Timeout. Only ONE offer per ride is PENDING at a time, so rideId is a unique key.
// In memory on purpose (SPEC section 2). If the server restarts, pending offers are orphaned.
const offerTimers = new Map();

// Entry point, called by requestRide. It must never throw: the rider already has a ride.
export async function startDispatch(rideId) {
  await advance(rideId);
}

// Accept goes through here (REST and socket) so the offer timer is cleared in one place.
// The atomic transaction itself stays in ride.service.acceptRide.
export async function acceptOffer(userId, rideId) {
  const ride = await acceptRide(userId, rideId);
  clearOfferTimer(rideId);
  return ride;
}

export async function declineOffer(userId, rideId) {
  const captain = await Captain.findOne({ userId }).select('_id');
  if (!captain) throw httpError(404, 'NOT_ONBOARDED', 'Captain profile not found');
  const offer = await closeOffer({ rideId, captainId: captain._id }, 'DECLINED');
  if (!offer) throw httpError(409, 'OFFER_EXPIRED', 'This offer is no longer open');
  return { rideId };
}

// Captain went offline: their pending offer cannot be answered, so pass it on immediately.
export async function expireCaptainOffers(captainId) {
  const offers = await Offer.find({ captainId, status: 'PENDING' }).select('_id');
  for (const offer of offers) await closeOffer({ _id: offer._id }, 'EXPIRED');
}

// Rider cancelled: close the open offer WITHOUT moving on to another captain.
export async function stopDispatch(rideId) {
  clearOfferTimer(rideId);
  const offers = await Offer.find({ rideId, status: 'PENDING' }).select('captainId');
  await Offer.updateMany({ rideId, status: 'PENDING' }, { $set: { status: 'EXPIRED' } });
  for (const offer of offers) emitOfferClosed(offer.captainId, rideId, 'EXPIRED');
}

// Timers and sockets have no caller to catch errors, so every entry into the loop logs here.
async function advance(rideId) {
  try {
    await offerNext(rideId);
  } catch (error) {
    console.error(`Dispatch failed for ride ${rideId}`, error.message);
  }
}

// One step of the loop: find the next captain, or finish the ride as NO_CAPTAIN.
async function offerNext(rideId) {
  const ride = await Ride.findById(rideId);
  if (!ride || ride.status !== 'REQUESTED') return; // accepted or cancelled meanwhile
  // Guard against two loops for one ride (and a stale timer firing late).
  if (await Offer.exists({ rideId, status: 'PENDING' })) return;
  if (Date.now() - ride.times.requestedAt.getTime() > MAX_DISPATCH_MS) {
    await markNoCaptain(rideId);
    return;
  }

  const { nearest, busyCount } = await findNearestFreeCaptain(ride);
  if (nearest) {
    await sendOffer(ride, nearest);
  } else if (busyCount > 0) {
    // They will be free again within 15 s, so waiting beats telling the rider "no captain".
    setTimeout(() => advance(rideId), RETRY_BUSY_MS);
  } else {
    await markNoCaptain(rideId);
  }
}

// Widen the radius until someone is found. Captains who already declined or expired for this
// ride are excluded (the unique rideId+captainId index would reject them anyway), and so are
// captains holding a PENDING offer for another ride (one live offer per captain).
async function findNearestFreeCaptain(ride) {
  const alreadyOffered = await Offer.distinct('captainId', { rideId: ride._id });
  const holdingOffer = new Set(
    (await Offer.distinct('captainId', { status: 'PENDING' })).map(String),
  );
  let busyCount = 0;

  for (const radiusKm of RADII_KM) {
    const nearby = await captainsWithin(ride, radiusKm, alreadyOffered);
    const live = nearby.filter(isLive);
    const free = live.filter((captain) => !holdingOffer.has(String(captain._id)));
    if (free.length > 0) return { nearest: free[0], busyCount };
    busyCount += live.length - free.length;
  }
  return { nearest: null, busyCount };
}

// $geoNear sorts by distance and returns it, so "nearest" costs nothing extra.
// It must be the first pipeline stage and uses the 2dsphere index on captains.location.
function captainsWithin(ride, radiusKm, excludedIds) {
  return Captain.aggregate([
    {
      $geoNear: {
        near: { type: 'Point', coordinates: ride.pickup.point.coordinates },
        distanceField: 'distanceM',
        maxDistance: radiusKm * 1000,
        spherical: true,
        query: {
          approved: true,
          status: 'ONLINE',
          currentRideId: null,
          _id: { $nin: excludedIds },
        },
      },
    },
  ]);
}

// Mongo's lastSeenAt is only synced every ~20 s, so freshness is judged from liveStore.
// A connected socket is also required: an offer to a closed app would just burn 15 s.
function isLive(captain) {
  const entry = liveStore.get(String(captain._id));
  const fresh = entry && Date.now() - entry.ts < STALE_AFTER_MS;
  return Boolean(fresh && entry.status === 'ONLINE' && isCaptainSocketConnected(captain._id));
}

async function sendOffer(ride, captain) {
  const fare = await getOfferFare(ride);
  const expiresAt = new Date(Date.now() + env.offerTimeoutMs);
  try {
    // The partial unique indexes on Offer are the real "one PENDING offer" guard: if another
    // ride grabbed this captain a millisecond ago, create() fails and we try the next one.
    await Offer.create({ rideId: ride._id, captainId: captain._id, expiresAt });
  } catch (error) {
    if (error.code === 11000) return offerNext(ride.id);
    throw error;
  }

  // The SERVER decides when the offer dies. The client countdown is only a display.
  const timer = setTimeout(
    () => closeOffer({ rideId: ride._id, captainId: captain._id }, 'EXPIRED'),
    env.offerTimeoutMs,
  );
  offerTimers.set(ride.id, timer);

  getIo()
    .to(`captain:${captain._id}`)
    .emit('offer:new', {
      rideId: ride.id,
      pickup: ride.pickup,
      drop: ride.drop,
      distanceToPickup: Math.round(captain.distanceM), // straight line, metres
      fare: fare.total, // paise; an estimate, the persisted fare is set on acceptance
      expiresAt: expiresAt.toISOString(),
      ttlMs: env.offerTimeoutMs, // lets the UI count down without trusting the phone's clock
    });
}

// Close ONE pending offer (expired / declined) and move on to the next captain.
// The filter includes status PENDING, so if accept already won, this does nothing.
async function closeOffer(filter, status) {
  const offer = await Offer.findOneAndUpdate(
    { ...filter, status: 'PENDING' },
    { $set: { status } },
    { new: true },
  );
  if (!offer) return null;
  clearOfferTimer(offer.rideId.toString());
  emitOfferClosed(offer.captainId, offer.rideId.toString(), status);
  await advance(offer.rideId.toString());
  return offer;
}

function emitOfferClosed(captainId, rideId, reason) {
  getIo().to(`captain:${captainId}`).emit('offer:closed', { rideId, reason });
}

function clearOfferTimer(rideId) {
  clearTimeout(offerTimers.get(rideId));
  offerTimers.delete(rideId);
}
