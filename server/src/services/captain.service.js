import { Captain } from '../models/Captain.js';
import { Ride } from '../models/Ride.js';
import { Transaction } from '../models/Transaction.js';
import { User } from '../models/User.js';
import { httpError } from '../utils/httpError.js';
import { toGeoPoint } from '../utils/geo.js';
import * as liveStore from '../store/liveStore.js';
import { getHub, getHubs } from './virtualCaptains.service.js';
import { broadcastOnlineCaptainCount, getIo } from '../realtime/socket.js';
import { expireCaptainOffers } from './dispatch.service.js';

export async function getMyCaptain(userId) {
  const captain = await Captain.findOne({ userId });
  if (!captain) throw httpError(404, 'NOT_ONBOARDED', 'Please complete captain onboarding first');
  return captain;
}

function dayKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function buildDailyBuckets(transactions, todayStart) {
  const buckets = [];
  const byKey = new Map();
  for (let offset = 6; offset >= 0; offset -= 1) {
    const date = new Date(todayStart);
    date.setDate(date.getDate() - offset);
    const key = dayKey(date);
    const bucket = {
      date: key,
      label: date.toLocaleDateString('en-US', { weekday: 'short' }),
      totalPaise: 0,
      ridesCount: 0,
    };
    buckets.push(bucket);
    byKey.set(key, bucket);
  }
  for (const tx of transactions) {
    const bucket = byKey.get(dayKey(new Date(tx.createdAt)));
    if (bucket) {
      bucket.totalPaise += tx.amount;
      bucket.ridesCount += 1;
    }
  }
  return buckets;
}

export async function getMyEarnings(userId) {
  const [user, captain] = await Promise.all([
    User.findById(userId).select('rating').lean(),
    Captain.findOne({ userId }).select('_id').lean(),
  ]);
  const rating = user?.rating || { avg: 0, count: 0 };
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const weekStart = new Date(todayStart);
  weekStart.setDate(weekStart.getDate() - 6);

  if (!captain) {
    return {
      todayTotalPaise: 0,
      weekTotalPaise: 0,
      daily: buildDailyBuckets([], todayStart),
      rides: [],
      totalCompletedRides: 0,
      rating,
    };
  }

  const [earnings, completedRides, totalCompletedRides] = await Promise.all([
    Transaction.find({ userId, type: 'CAPTAIN_EARNING', direction: 'CREDIT' })
      .sort({ createdAt: -1 })
      .select('amount rideId createdAt')
      .lean(),
    Ride.find({ captainId: captain._id, status: 'COMPLETED' })
      .sort({ 'times.completedAt': -1, createdAt: -1 })
      .limit(50)
      .select('pickup drop route fare paymentMethod times createdAt')
      .lean(),
    Ride.countDocuments({ captainId: captain._id, status: 'COMPLETED' }),
  ]);

  let todayTotalPaise = 0;
  let weekTotalPaise = 0;
  const txByRide = new Map();
  for (const tx of earnings) {
    const ts = new Date(tx.createdAt);
    if (ts >= todayStart) todayTotalPaise += tx.amount;
    if (ts >= weekStart) weekTotalPaise += tx.amount;
    if (tx.rideId) txByRide.set(tx.rideId.toString(), tx.amount);
  }

  const rides = completedRides.map((ride) => ({
    rideId: ride._id.toString(),
    completedAt: ride.times?.completedAt || ride.createdAt,
    pickupAddress: ride.pickup?.address || '',
    dropAddress: ride.drop?.address || '',
    distanceM: ride.route?.distanceM || 0,
    fareTotalPaise: ride.fare?.total || 0,
    paymentMethod: ride.paymentMethod,
    earningPaise: txByRide.get(ride._id.toString()) ?? 0,
  }));

  return {
    todayTotalPaise,
    weekTotalPaise,
    daily: buildDailyBuckets(earnings, todayStart),
    rides,
    totalCompletedRides,
    rating,
  };
}

export function listHubs() {
  return getHubs();
}

export async function onboard(userId, { vehicleNumber, vehicleModel, vehicleColour }, licenceFile) {
  if (!licenceFile) throw httpError(400, 'LICENCE_REQUIRED', 'Please upload your driving licence');
  if (await Captain.exists({ userId })) {
    throw httpError(409, 'ALREADY_ONBOARDED', 'You have already submitted your details');
  }

  return Captain.create({
    userId,
    vehicle: { number: vehicleNumber, model: vehicleModel, colour: vehicleColour },
    docs: [
      {
        kind: 'LICENCE',
        fileName: licenceFile.originalname,
        mimeType: licenceFile.mimetype,
        sizeBytes: licenceFile.size,
      },
    ],
  });
}

// ONLINE / OFFLINE toggle.
// The update is conditional (not ON_TRIP), so toggling can never overwrite a ride assignment
// that happens at the same moment.
export async function setStatus(userId, { status, hubId }) {
  const changes = { status, lastSeenAt: new Date() };

  if (status === 'ONLINE') {
    const hub = getHub(hubId);
    if (!hub) throw httpError(400, 'INVALID_HUB', 'Select one of the available captain hubs');
    changes.hubId = hub.id;
    changes.location = toGeoPoint(hub.location);
  }

  const captain = await Captain.findOneAndUpdate(
    { userId, approved: true, status: { $ne: 'ON_TRIP' } },
    changes,
    { new: true },
  );
  if (!captain) await explainWhyStatusFailed(userId);

  if (status === 'ONLINE') {
    liveStore.setLocation(captain.id, getHub(captain.hubId).location);
    liveStore.setStatus(captain.id, 'ONLINE');
    liveStore.markSynced(captain.id); // Mongo already has this position
  } else {
    liveStore.remove(captain.id);
  }

  const io = getIo();
  if (io) {
    const room = `captain:${captain.id}`;
    if (status === 'ONLINE') await io.in(room).socketsJoin('captains:online');
    else await io.in(room).socketsLeave('captains:online');
    broadcastOnlineCaptainCount();
  }
  // Offline captains cannot answer, so hand their pending offer to the next captain now.
  if (status === 'OFFLINE') await expireCaptainOffers(captain.id);
  return captain;
}

// The conditional update returned nothing, so find out which rule was broken.
async function explainWhyStatusFailed(userId) {
  const captain = await Captain.findOne({ userId });
  if (!captain) throw httpError(404, 'NOT_ONBOARDED', 'Please complete captain onboarding first');
  if (!captain.approved)
    throw httpError(403, 'NOT_APPROVED', 'Your account is waiting for admin approval');
  throw httpError(409, 'CAPTAIN_ON_TRIP', 'You cannot change status during a ride');
}
