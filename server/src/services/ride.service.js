import { randomBytes, randomInt } from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { Captain } from '../models/Captain.js';
import { Estimate } from '../models/Estimate.js';
import { Offer } from '../models/Offer.js';
import { Rating } from '../models/Rating.js';
import { Ride } from '../models/Ride.js';
import { Transaction } from '../models/Transaction.js';
import { User } from '../models/User.js';
import { getIo, getOnlineCaptainCount, broadcastOnlineCaptainCount } from '../realtime/socket.js';
import * as liveStore from '../store/liveStore.js';
import { applyFareLock, calculateFare, splitFare } from './fare.service.js';
import { getRoute } from './routing.service.js';
import { getSettings } from './settings.service.js';
import { getSurge, recordRequest } from './surge.service.js';
import { haversineKm, toGeoPoint } from '../utils/geo.js';
import { httpError } from '../utils/httpError.js';
import { getHub } from './virtualCaptains.service.js';
// Circular import on purpose: requestRide() starts dispatch, dispatch calls acceptRide().
// Safe because both sides only use the other inside function bodies, never at load time.
import { startDispatch, stopDispatch } from './dispatch.service.js';

const ACTIVE_RIDE_STATUSES = ['REQUESTED', 'ACCEPTED', 'ARRIVED', 'STARTED'];

// Single source of truth for the ride state machine (SPEC section 5).
// Every status change goes through moveRide(), which refuses anything not listed here,
// so a COMPLETED or CANCELLED ride can never change again.
const TRANSITIONS = {
  // NO_CAPTAIN: dispatch ran out of captains/time. Terminal, the rider books again.
  REQUESTED: ['ACCEPTED', 'CANCELLED', 'NO_CAPTAIN'],
  ACCEPTED: ['ARRIVED', 'CANCELLED'],
  ARRIVED: ['STARTED', 'CANCELLED'],
  STARTED: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
  NO_CAPTAIN: [],
};

const ARRIVAL_RADIUS_M = 200;
const MAX_OTP_ATTEMPTS = 5;
const OTP_HASH_ROUNDS = 8; // a 4-digit OTP is tiny, so the real protection is the attempt limit
// In-memory plaintext OTP cache populated only when SIM_ALLOW_OTP=true in non-production
// so the simulator can call /start without weakening MongoDB OTP storage.
const simOtps = new Map();

export async function requestRide(riderId, { estimateId, paymentMethod }) {
  if (!getOnlineCaptainCount()) {
    throw httpError(409, 'NO_CAPTAINS_ONLINE', 'No captains are online right now');
  }

  const session = await mongoose.startSession();
  let ride;
  try {
    await session.withTransaction(async () => {
      const estimate = await getUsableEstimate(session, riderId, estimateId);
      ride = new Ride({
        riderId,
        pickup: estimate.pickup,
        drop: estimate.drop,
        route: estimate.route,
        // Copied from the stored estimate, never from the request body: the price the rider
        // saw is the price they pay, and the client cannot tamper with it.
        fare: pickFare(estimate.fare),
        paymentMethod,
        status: 'REQUESTED',
        times: { requestedAt: new Date() },
      });
      await ride.save({ session });
      await reserveEstimate(session, estimate, ride);
    });
  } finally {
    await session.endSession();
  }

  // Counts as demand for the pickup cell, so later estimates there can surge.
  const [lng, lat] = ride.pickup.point.coordinates;
  recordRequest(lat, lng);

  // Not awaited: the rider's HTTP response must not wait for the 15 s offer cycle.
  // startDispatch never throws (it logs), so there is no unhandled rejection.
  startDispatch(ride.id);
  return toPublicRide(ride);
}

export async function acceptRide(userId, rideId) {
  const captain = await getCaptainForAcceptance(userId);
  await assertOfferPending(captain._id, rideId); // fail fast, before the OSRM call
  const ride = await Ride.findOne({ _id: rideId, status: 'REQUESTED', captainId: null });
  if (!ride)
    throw httpError(409, 'RIDE_UNAVAILABLE', 'This ride was already accepted or cancelled');

  const captainPosition = getCaptainPosition(captain);
  const pickup = geoPointToLatLng(ride.pickup.point);
  const captainRoute = await getRoute(captainPosition, pickup);
  const fare = await calculateTripFare(ride);
  // Hash outside the transaction: bcrypt is slow and must not hold the transaction open.
  const otp = generateOtp();
  const otpHash = await bcrypt.hash(otp, OTP_HASH_ROUNDS);
  const acceptedRide = await assignRide(
    captain,
    rideId,
    captainRoute,
    captainPosition,
    fare,
    otpHash,
  );

  liveStore.setStatus(captain.id, 'ON_TRIP');
  liveStore.setRide(captain.id, { rideId: acceptedRide.id, riderId: ride.riderId.toString() });
  if (env.simAllowOtp && env.nodeEnv !== 'production') {
    simOtps.set(acceptedRide.id, otp);
  }
  await notifyRideAccepted(captain, ride, acceptedRide);
  await emitRideUpdate(acceptedRide.id, { otp }); // the only place the plain OTP ever leaves
  return toPublicRide(await loadRide(acceptedRide.id));
}

export async function cancelRide(riderId, rideId) {
  const session = await mongoose.startSession();
  let cancelledRide;
  let assignedCaptain;

  try {
    await session.withTransaction(async () => {
      const ride = await Ride.findOne({
        _id: rideId,
        riderId,
        status: { $in: ['REQUESTED', 'ACCEPTED'] },
      }).session(session);
      if (!ride) {
        throw httpError(409, 'RIDE_NOT_CANCELLABLE', 'This ride can no longer be cancelled');
      }

      if (ride.captainId) {
        assignedCaptain = await Captain.findOneAndUpdate(
          { _id: ride.captainId, currentRideId: ride._id, status: 'ON_TRIP' },
          { $set: { status: 'ONLINE', currentRideId: null } },
          { new: true, session },
        ).select('userId hubId');
        if (!assignedCaptain) {
          throw httpError(409, 'CAPTAIN_STATE_CONFLICT', 'Could not release the assigned captain');
        }
        const hub = getHub(assignedCaptain.hubId);
        if (hub) {
          await Captain.updateOne(
            { _id: assignedCaptain._id },
            { $set: { location: toGeoPoint(hub.location), lastSeenAt: new Date() } },
            { session },
          );
        }
      }

      cancelledRide = await moveRide(ride._id, ride.status, 'CANCELLED', {
        session,
        set: {
          cancelledBy: 'RIDER',
          cancelReason: 'Rider cancelled the ride',
          'times.cancelledAt': new Date(),
        },
      });
      if (!cancelledRide) throw httpError(409, 'RIDE_NOT_CANCELLABLE', 'Ride status changed');
    });
  } finally {
    await session.endSession();
  }

  simOtps.delete(rideId);
  await stopDispatch(rideId); // close any open offer so that captain is free for other rides
  await notifyRideCancelled(cancelledRide, assignedCaptain);
  await emitRideUpdate(cancelledRide.id);
  return toPublicRide(await loadRide(cancelledRide.id));
}

// ACCEPTED -> ARRIVED. The captain's position is the server-side hub point (SPEC 4.5),
// never client GPS, so the 200 m rule cannot be faked from the app.
export async function markArrived(userId, rideId) {
  const { captain, ride } = await getAssignedRide(userId, rideId);
  assertTransition(ride.status, 'ARRIVED');

  const pickup = geoPointToLatLng(ride.pickup.point);
  const distanceM = haversineKm(getCaptainPosition(captain), pickup) * 1000;
  if (distanceM > ARRIVAL_RADIUS_M) {
    throw httpError(400, 'TOO_FAR_FROM_PICKUP', `Be within ${ARRIVAL_RADIUS_M} m of the pickup`, {
      distanceM: Math.round(distanceM),
    });
  }

  const arrived = await moveRide(ride._id, 'ACCEPTED', 'ARRIVED', {
    set: { 'times.arrivedAt': new Date() },
  });
  if (!arrived) throw rideStateConflict();
  await emitRideUpdate(rideId);
  return toPublicRide(await loadRide(rideId));
}

// ARRIVED -> STARTED, only with the OTP the rider was shown.
export async function startRide(userId, rideId, otp) {
  const { ride } = await getAssignedRide(userId, rideId);
  assertTransition(ride.status, 'STARTED');
  await checkOtp(ride._id, otp);

  const started = await moveRide(ride._id, 'ARRIVED', 'STARTED', {
    set: { 'times.startedAt': new Date() },
  });
  if (!started) throw rideStateConflict();
  simOtps.delete(rideId);
  await emitRideUpdate(rideId);
  return toPublicRide(await loadRide(rideId));
}

// STARTED -> COMPLETED. Ride status, fare, rider debit, captain credit, platform fee and
// captain release are ONE transaction: either all of them happen or none of them do.
export async function completeRide(userId, rideId) {
  const { captain } = await getAssignedRide(userId, rideId);
  const session = await mongoose.startSession();
  let releasedCaptain;

  try {
    await session.withTransaction(async () => {
      // withTransaction may run this callback again after a write conflict, so it only
      // touches the database. Sockets are used after the commit.
      releasedCaptain = await settleRide(session, rideId, captain);
    });
  } finally {
    await session.endSession();
  }

  simOtps.delete(rideId);
  await notifyRideCompleted(rideId, releasedCaptain);
  await emitRideUpdate(rideId);
  return toPublicRide(await loadRide(rideId));
}

export async function listMyRides(userId, role, { page, limit, status }) {
  let filter;
  if (role === 'RIDER') {
    filter = { riderId: userId };
  } else if (role === 'CAPTAIN') {
    const captain = await Captain.findOne({ userId }).select('_id');
    if (!captain) return { items: [], page, limit, total: 0, totalPages: 0 };
    filter = { captainId: captain._id };
  } else {
    throw httpError(403, 'FORBIDDEN', 'Rides not available');
  }

  if (status) filter.status = status;

  const [rides, total] = await Promise.all([
    Ride.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('riderId', 'name phone')
      .populate({
        path: 'captainId',
        select: 'userId vehicle',
        populate: { path: 'userId', select: 'name phone rating' },
      }),
    Ride.countDocuments(filter),
  ]);

  return {
    items: rides.map(toPublicRide),
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  };
}

export async function getRideForUser(userId, role, rideId) {
  const ride = await loadRide(rideId);
  if (!ride) throw httpError(404, 'RIDE_NOT_FOUND', 'Ride not found');
  if (!isParticipant(ride, userId, role)) throw httpError(403, 'FORBIDDEN', 'Ride not available');
  return toPublicRide(ride);
}

export async function getCurrentRide(userId, role) {
  if (role === 'RIDER') {
    const ride = await Ride.findOne({ riderId: userId, status: { $in: ACTIVE_RIDE_STATUSES } })
      .sort({ createdAt: -1 })
      .select('_id');
    return ride ? toPublicRide(await loadRide(ride.id)) : null;
  }
  if (role === 'CAPTAIN') {
    const captain = await Captain.findOne({ userId }).select('currentRideId');
    return captain?.currentRideId ? toPublicRide(await loadRide(captain.currentRideId)) : null;
  }
  throw httpError(403, 'FORBIDDEN', 'Ride not available');
}

export async function rateRide(userId, role, rideId, { stars, comment }) {
  const ride = await loadRide(rideId);
  if (!ride) throw httpError(404, 'RIDE_NOT_FOUND', 'Ride not found');
  if (!isParticipant(ride, userId, role)) throw httpError(403, 'FORBIDDEN', 'Ride not available');
  if (ride.status !== 'COMPLETED') {
    throw httpError(409, 'RIDE_NOT_COMPLETED', 'Only completed rides can be rated');
  }

  const targetUserId = role === 'RIDER' ? ride.captainId?.userId?._id : ride.riderId?._id;
  if (!targetUserId) throw httpError(409, 'RATE_TARGET_MISSING', 'Recipient not found');

  try {
    await Rating.create({ rideId: ride._id, from: userId, to: targetUserId, stars, comment });
  } catch (error) {
    if (error.code === 11000) {
      throw httpError(409, 'ALREADY_RATED', 'You have already rated this ride');
    }
    throw error;
  }

  const [stats] = await Rating.aggregate([
    { $match: { to: targetUserId } },
    { $group: { _id: null, avg: { $avg: '$stars' }, count: { $sum: 1 } } },
  ]);
  if (stats) {
    await User.updateOne(
      { _id: targetUserId },
      { rating: { avg: Math.round(stats.avg * 10) / 10, count: stats.count } },
    );
  }
  return { stars, comment: comment || '' };
}

export async function createShareToken(riderId, rideId) {
  const ride = await Ride.findOne({ _id: rideId, riderId }).select('status shareToken');
  if (!ride) throw httpError(404, 'RIDE_NOT_FOUND', 'Ride not found');
  if (!ACTIVE_RIDE_STATUSES.includes(ride.status)) {
    throw httpError(409, 'RIDE_ENDED', 'Only active rides can be shared');
  }
  if (!ride.shareToken) {
    ride.shareToken = randomBytes(24).toString('hex');
    await ride.save();
  }
  return { shareToken: ride.shareToken };
}

export async function getTrackedRide(token) {
  const ride = await Ride.findOne({
    shareToken: token,
    status: { $in: ACTIVE_RIDE_STATUSES },
  })
    .select('status captainId captainLocation')
    .populate({
      path: 'captainId',
      select: 'userId vehicle location',
      populate: { path: 'userId', select: 'name' },
    });
  if (!ride) {
    throw httpError(404, 'TRACK_LINK_EXPIRED', 'This tracking link is invalid or has expired');
  }

  let location = null;
  if (ride.captainId) {
    const live = liveStore.get(ride.captainId.id);
    if (live && Number.isFinite(live.lat) && Number.isFinite(live.lng)) {
      location = { lat: live.lat, lng: live.lng };
    } else if (ride.captainId.location?.coordinates?.length === 2) {
      location = geoPointToLatLng(ride.captainId.location);
    }
  }
  if (!location && ride.captainLocation?.coordinates?.length === 2) {
    location = geoPointToLatLng(ride.captainLocation);
  }

  // Public tracking exposes only captain name, bike number, live location, and status.
  return {
    name: ride.captainId?.userId?.name || null,
    bikeNumber: ride.captainId?.vehicle?.number || null,
    location,
    status: ride.status,
  };
}

// Simulator-only dev helper: requires SIM_ALLOW_OTP=true outside production and
// restricts access to the assigned captain after arrival.
export async function getSimOtp(userId, rideId) {
  if (!env.simAllowOtp || env.nodeEnv === 'production') {
    throw httpError(404, 'NOT_FOUND', 'Simulator OTP endpoint is disabled');
  }
  const { ride } = await getAssignedRide(userId, rideId);
  if (ride.status !== 'ARRIVED') {
    throw httpError(409, 'INVALID_STATE', 'Ride must be ARRIVED before reading simulator OTP');
  }
  const otp = simOtps.get(ride.id);
  if (!otp) throw httpError(404, 'OTP_NOT_FOUND', 'Simulator OTP not available for this ride');
  return { otp };
}

async function getUsableEstimate(session, riderId, estimateId) {
  const estimate = await Estimate.findOne({
    _id: estimateId,
    riderId,
    expiresAt: { $gt: new Date() },
    rideId: null,
  }).session(session);
  if (!estimate) throw httpError(409, 'ESTIMATE_UNAVAILABLE', 'Please calculate the route again');
  return estimate;
}

async function reserveEstimate(session, estimate, ride) {
  const result = await Estimate.updateOne(
    { _id: estimate._id, rideId: null },
    { $set: { rideId: ride._id } },
    { session },
  );
  if (result.modifiedCount !== 1) {
    throw httpError(409, 'ESTIMATE_UNAVAILABLE', 'This route estimate was already used');
  }
}

const offerExpired = () =>
  httpError(409, 'OFFER_EXPIRED', 'This offer has expired or is no longer yours');

// Read-only pre-check. The real guard is the conditional update inside assignRide().
async function assertOfferPending(captainId, rideId) {
  const offer = await Offer.findOne({
    rideId,
    captainId,
    status: 'PENDING',
    expiresAt: { $gt: new Date() },
  });
  if (!offer) throw offerExpired();
}

// Used by dispatch: the offer price is the same number acceptRide() will persist.
export const getOfferFare = (ride) => calculateTripFare(ride);

// Used by dispatch when every radius is exhausted. Goes through moveRide() so the state
// machine still guards it; null means the ride was accepted/cancelled first, which is fine.
export async function markNoCaptain(rideId) {
  const ride = await moveRide(rideId, 'REQUESTED', 'NO_CAPTAIN', {
    set: { cancelledBy: 'SYSTEM', cancelReason: 'No captain accepted in time' },
  });
  if (!ride) return null;
  await emitRideUpdate(rideId);
  return ride;
}

async function getCaptainForAcceptance(userId) {
  const captain = await Captain.findOne({ userId, approved: true }).populate(
    'userId',
    'name phone rating',
  );
  if (!captain) throw httpError(404, 'NOT_ONBOARDED', 'Captain profile not found');
  if (captain.status !== 'ONLINE' || captain.currentRideId) {
    throw httpError(409, 'CAPTAIN_NOT_AVAILABLE', 'You must be online and free to accept a ride');
  }
  return captain;
}

function getCaptainPosition(captain) {
  const livePosition = liveStore.get(captain.id);
  if (livePosition && Number.isFinite(livePosition.lat) && Number.isFinite(livePosition.lng)) {
    return { lat: livePosition.lat, lng: livePosition.lng };
  }
  const coordinates = captain.location?.coordinates;
  if (coordinates?.length === 2) return { lat: coordinates[1], lng: coordinates[0] };
  throw httpError(409, 'CAPTAIN_LOCATION_UNAVAILABLE', 'Captain location is not available');
}

function geoPointToLatLng(point) {
  return { lat: point.coordinates[1], lng: point.coordinates[0] };
}

// Plain copy of the fare fields so a Mongoose subdocument never ends up inside a $set.
function pickFare(fare) {
  const { base, distance, time, surge, total } = fare;
  return { base, distance, time, surge, total };
}

async function calculateTripFare(ride) {
  // The fare was locked at booking (from the estimate); recomputing now would let surge
  // change the price after the rider agreed to it.
  if (ride.fare?.total) return pickFare(ride.fare);
  const settings = await getSettings();
  const pickup = geoPointToLatLng(ride.pickup.point);
  const surge = getSurge(pickup.lat, pickup.lng, settings.surgeCap);
  return calculateFare({
    km: ride.route.distanceM / 1000,
    min: ride.route.durationS / 60,
    surge,
    settings,
  });
}

async function assignRide(captain, rideId, captainRoute, captainPosition, fare, otpHash) {
  const session = await mongoose.startSession();
  let acceptedRide;
  try {
    await session.withTransaction(async () => {
      const assigned = await Captain.findOneAndUpdate(
        { _id: captain._id, approved: true, status: 'ONLINE', currentRideId: null },
        { $set: { status: 'ON_TRIP', currentRideId: rideId } },
        { new: true, session },
      );
      if (!assigned) {
        throw httpError(409, 'CAPTAIN_NOT_AVAILABLE', 'Another ride was assigned to you');
      }

      // The offer is flipped PENDING -> ACCEPTED in the SAME transaction as the ride. The expiry
      // timer does PENDING -> EXPIRED with the same filter, so the database picks exactly one
      // winner. The expiresAt check also covers a timer that fires a little late.
      const offer = await Offer.findOneAndUpdate(
        { rideId, captainId: captain._id, status: 'PENDING', expiresAt: { $gt: new Date() } },
        { $set: { status: 'ACCEPTED' } },
        { new: true, session },
      );
      if (!offer) throw offerExpired();

      acceptedRide = await moveRide(rideId, 'REQUESTED', 'ACCEPTED', {
        session,
        filter: { captainId: null },
        set: {
          captainId: captain._id,
          captainRoute,
          captainDistanceM: captainRoute.distanceM,
          captainEtaS: captainRoute.durationS,
          captainLocation: toGeoPoint(captainPosition),
          fare,
          otpHash,
          otpAttempts: 0,
          'times.acceptedAt': new Date(),
        },
      });
      if (!acceptedRide) {
        throw httpError(409, 'RIDE_UNAVAILABLE', 'Another captain already accepted this ride');
      }
    });
  } finally {
    await session.endSession();
  }
  return acceptedRide;
}

async function notifyRideAccepted(captain, ride, acceptedRide) {
  const io = getIo();
  const captainRoom = `captain:${captain.id}`;
  const rideRoom = `ride:${acceptedRide.id}`;
  await io.in(captainRoom).socketsLeave('captains:online');
  await io.in(captainRoom).socketsJoin(rideRoom);
  const publicRide = toPublicRide(await loadRide(acceptedRide.id));
  io.to(`user:${ride.riderId}`).emit('ride:accepted', publicRide);
  io.to(`user:${captain.userId.id}`).emit('ride:accepted', publicRide);
  io.to('captains:online').emit('ride:closed', { rideId: acceptedRide.id });
  broadcastOnlineCaptainCount();
}

async function notifyRideCancelled(ride, captain) {
  const io = getIo();
  if (captain) {
    const hub = getHub(captain.hubId);
    if (hub) {
      liveStore.setLocation(captain.id, hub.location);
      liveStore.markSynced(captain.id);
    }
    liveStore.clearRide(captain.id);
    liveStore.setStatus(captain.id, 'ONLINE');
    await io.in(`captain:${captain.id}`).socketsLeave(`ride:${ride.id}`);
    await io.in(`captain:${captain.id}`).socketsJoin('captains:online');
    io.to(`user:${captain.userId}`).emit('ride:cancelled', {
      rideId: ride.id,
      captainLocation: hub?.location || null,
    });
  }
  io.to(`user:${ride.riderId}`).emit('ride:cancelled', { rideId: ride.id });
  io.to('captains:online').emit('ride:closed', { rideId: ride.id });
  broadcastOnlineCaptainCount();
}

function assertTransition(from, to) {
  if (!TRANSITIONS[from]?.includes(to)) {
    throw httpError(409, 'INVALID_TRANSITION', `A ${from} ride cannot become ${to}`);
  }
}

const rideStateConflict = () =>
  httpError(409, 'RIDE_STATE_CONFLICT', 'The ride status just changed, please refresh');

// The ONLY function that writes ride.status. The conditional filter { status: from } lets the
// database decide the winner when two requests race; null means we lost the race.
async function moveRide(rideId, from, to, { set = {}, filter = {}, session } = {}) {
  assertTransition(from, to);
  // Expire any public share token the moment a ride reaches a terminal state.
  const clearShare = ACTIVE_RIDE_STATUSES.includes(to) ? {} : { shareToken: null };
  return Ride.findOneAndUpdate(
    { _id: rideId, status: from, ...filter },
    { $set: { ...set, ...clearShare, status: to } },
    { new: true, session },
  );
}

// 0000-9999 from the OS random source (Math.random is predictable).
function generateOtp() {
  return String(randomInt(0, 10000)).padStart(4, '0');
}

async function getAssignedRide(userId, rideId) {
  const captain = await Captain.findOne({ userId });
  if (!captain) throw httpError(404, 'NOT_ONBOARDED', 'Captain profile not found');
  const ride = await Ride.findById(rideId);
  if (!ride) throw httpError(404, 'RIDE_NOT_FOUND', 'Ride not found');
  if (!ride.captainId?.equals(captain._id)) {
    throw httpError(403, 'FORBIDDEN', 'This ride is not assigned to you');
  }
  return { captain, ride };
}

// The attempt is counted in the database BEFORE comparing. If we read, compared and then
// incremented, 100 parallel guesses would all see "attempts < 5" and get through.
async function checkOtp(rideId, otp) {
  const ride = await Ride.findOneAndUpdate(
    { _id: rideId, status: 'ARRIVED', otpAttempts: { $lt: MAX_OTP_ATTEMPTS } },
    { $inc: { otpAttempts: 1 } },
    { new: true },
  ).select('+otpHash');

  if (!ride) {
    const latest = await Ride.findById(rideId).select('status');
    if (latest?.status === 'ARRIVED') {
      throw httpError(429, 'OTP_LOCKED', 'Too many wrong OTP attempts for this ride');
    }
    throw rideStateConflict();
  }
  if (!ride.otpHash) throw httpError(409, 'OTP_NOT_SET', 'This ride has no OTP');
  if (!(await bcrypt.compare(otp, ride.otpHash))) {
    const attemptsLeft = MAX_OTP_ATTEMPTS - ride.otpAttempts;
    throw httpError(403, 'INVALID_OTP', 'Wrong OTP', { attemptsLeft });
  }
}

// Everything that must happen together at completion. Returns the released captain.
async function settleRide(session, rideId, captain) {
  const ride = await Ride.findById(rideId).session(session).lean();
  assertTransition(ride.status, 'COMPLETED'); // second /complete call stops here with 409

  const settings = await getSettings();
  const fare = computeFinalFare(ride, settings);
  const paidBy = await takePayment(session, ride, captain.userId, fare.total, settings);

  const completed = await moveRide(ride._id, 'STARTED', 'COMPLETED', {
    session,
    filter: { captainId: captain._id },
    set: { fare, paymentMethod: paidBy, 'times.completedAt': new Date() },
  });
  if (!completed) throw rideStateConflict();

  const released = await Captain.findOneAndUpdate(
    { _id: captain._id, currentRideId: ride._id, status: 'ON_TRIP' },
    { $set: { status: 'ONLINE', currentRideId: null } },
    { new: true, session },
  ).select('userId hubId');
  if (!released) throw httpError(409, 'CAPTAIN_STATE_CONFLICT', 'Could not release the captain');
  return released;
}

// Fare lock (SPEC 7): within 20% of the estimated distance the rider pays the estimate.
// Captains are pinned to a hub, so no GPS trail exists: unless actualDistanceM was recorded
// we treat the planned route as the distance driven, and the estimate stands.
function computeFinalFare(ride, settings) {
  const actualM = ride.actualDistanceM ?? ride.route.distanceM;
  const fare = applyFareLock({
    estimatedFare: ride.fare,
    estimatedKm: ride.route.distanceM / 1000,
    actualKm: actualM / 1000,
    actualMin: (Date.now() - ride.times.startedAt.getTime()) / 60000,
    settings,
  });
  if (!Number.isInteger(fare.total) || fare.total <= 0) {
    throw httpError(500, 'BAD_FARE', 'Fare must be a positive whole number of paise');
  }
  return fare;
}

// Returns how the ride was really paid. CASH means no wallet money moved, so no ledger rows.
async function takePayment(session, ride, captainUserId, total, settings) {
  if (ride.paymentMethod === 'CASH') return 'CASH';

  // Conditional debit: the balance check and the debit are one atomic step, so the
  // wallet can never go negative even if two charges race.
  const rider = await User.findOneAndUpdate(
    { _id: ride.riderId, walletPaise: { $gte: total } },
    { $inc: { walletPaise: -total } },
    { new: true, session },
  );
  if (!rider) {
    // Wallet too low: the rider owes cash and is flagged instead of blocking the trip end.
    await User.updateOne({ _id: ride.riderId }, { $set: { cashDueFlag: true } }, { session });
    return 'CASH';
  }

  const { captain: captainPaise, platform: platformPaise } = splitFare(
    total,
    settings.captainSharePct,
  );
  const captainUser = await User.findByIdAndUpdate(
    captainUserId,
    { $inc: { walletPaise: captainPaise } },
    { new: true, session },
  );
  // Same convention as the seed and the admin refund: the platform fee sits in the admin wallet.
  const platform = await User.findOneAndUpdate(
    { role: 'ADMIN' },
    { $inc: { walletPaise: platformPaise } },
    { new: true, sort: { createdAt: 1 }, session },
  );
  if (!captainUser || !platform) {
    throw httpError(500, 'LEDGER_ACCOUNT_MISSING', 'Captain or platform account not found');
  }

  await Transaction.create(
    [
      ledgerRow(rider._id, ride._id, 'RIDE_PAYMENT', 'DEBIT', total, rider.walletPaise),
      ledgerRow(
        captainUser._id,
        ride._id,
        'CAPTAIN_EARNING',
        'CREDIT',
        captainPaise,
        captainUser.walletPaise,
      ),
      ledgerRow(
        platform._id,
        ride._id,
        'PLATFORM_FEE',
        'CREDIT',
        platformPaise,
        platform.walletPaise,
      ),
    ],
    { session },
  );
  return 'WALLET';
}

function ledgerRow(userId, rideId, type, direction, amount, balanceAfter) {
  return { userId, rideId, type, direction, amount, balanceAfter };
}

// Same captain clean-up as notifyRideCancelled: back to the online pool, off the ride room.
async function notifyRideCompleted(rideId, captain) {
  const io = getIo();
  liveStore.clearRide(captain.id);
  liveStore.setStatus(captain.id, 'ONLINE');
  await io.in(`captain:${captain.id}`).socketsLeave(`ride:${rideId}`);
  await io.in(`captain:${captain.id}`).socketsJoin('captains:online');
  broadcastOnlineCaptainCount();
}

// ride:update goes to both sides on every transition. The OTP is added to the rider's copy
// only, so the captain (who must type it in) can never read it from the socket.
async function emitRideUpdate(rideId, { otp } = {}) {
  const ride = await loadRide(rideId);
  const payload = toPublicRide(ride);
  const io = getIo();
  io.to(`user:${ride.riderId._id}`).emit('ride:update', otp ? { ...payload, otp } : payload);
  const captainUserId = ride.captainId?.userId?._id;
  if (captainUserId) io.to(`user:${captainUserId}`).emit('ride:update', payload);
}

async function loadRide(rideId) {
  return Ride.findById(rideId)
    .populate('riderId', 'name phone')
    .populate({
      path: 'captainId',
      select: 'userId vehicle',
      populate: { path: 'userId', select: 'name phone rating' },
    });
}

function isParticipant(ride, userId, role) {
  if (role === 'RIDER') return ride.riderId?._id.toString() === userId;
  if (role === 'CAPTAIN') return ride.captainId?.userId?._id.toString() === userId;
  return false;
}

function toPublicRide(ride) {
  const captainUser = ride.captainId?.userId;
  const rider = ride.riderId?.name ? { name: ride.riderId.name, phone: ride.riderId.phone } : null;
  const captain = captainUser?.name
    ? {
        name: captainUser.name,
        phone: captainUser.phone,
        rating: captainUser.rating,
        vehicle: ride.captainId.vehicle,
      }
    : null;
  const coordinates = ride.captainLocation?.coordinates;

  return {
    rideId: ride.id,
    status: ride.status,
    pickup: ride.pickup,
    drop: ride.drop,
    route: ride.route,
    fare: ride.fare || null,
    paymentMethod: ride.paymentMethod,
    rider,
    captain,
    captainLocation:
      coordinates?.length === 2 ? { lat: coordinates[1], lng: coordinates[0] } : null,
    captainRoute: ride.captainRoute,
    captainDistanceM: ride.captainDistanceM,
    captainEtaS: ride.captainEtaS,
    times: ride.times || null,
    createdAt: ride.createdAt,
  };
}
