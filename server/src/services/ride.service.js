import mongoose from 'mongoose';
import { Captain } from '../models/Captain.js';
import { Estimate } from '../models/Estimate.js';
import { Ride } from '../models/Ride.js';
import { getIo, getOnlineCaptainCount, broadcastOnlineCaptainCount } from '../realtime/socket.js';
import * as liveStore from '../store/liveStore.js';
import { calculateFare } from './fare.service.js';
import { getRoute } from './routing.service.js';
import { getSettings } from './settings.service.js';
import { getSurge } from './surge.service.js';
import { toGeoPoint } from '../utils/geo.js';
import { httpError } from '../utils/httpError.js';
import { getHub } from './virtualCaptains.service.js';

const ACTIVE_RIDE_STATUSES = ['REQUESTED', 'ACCEPTED', 'ARRIVED', 'STARTED'];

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

  const publicRide = toPublicRide(ride);
  getIo().to('captains:online').emit('ride:request', publicRide);
  return publicRide;
}

export async function acceptRide(userId, rideId) {
  const captain = await getCaptainForAcceptance(userId);
  const ride = await Ride.findOne({ _id: rideId, status: 'REQUESTED', captainId: null });
  if (!ride)
    throw httpError(409, 'RIDE_UNAVAILABLE', 'This ride was already accepted or cancelled');

  const captainPosition = getCaptainPosition(captain);
  const pickup = geoPointToLatLng(ride.pickup.point);
  const captainRoute = await getRoute(captainPosition, pickup);
  const fare = await calculateTripFare(ride);
  const acceptedRide = await assignRide(captain, rideId, captainRoute, captainPosition, fare);

  liveStore.setStatus(captain.id, 'ON_TRIP');
  liveStore.setRide(captain.id, { rideId: acceptedRide.id, riderId: ride.riderId.toString() });
  await notifyRideAccepted(captain, ride, acceptedRide);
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

      cancelledRide = await Ride.findOneAndUpdate(
        { _id: ride._id, status: ride.status },
        {
          $set: {
            status: 'CANCELLED',
            cancelledBy: 'RIDER',
            cancelReason: 'Rider cancelled the ride',
            'times.cancelledAt': new Date(),
          },
        },
        { new: true, session },
      );
      if (!cancelledRide) throw httpError(409, 'RIDE_NOT_CANCELLABLE', 'Ride status changed');
    });
  } finally {
    await session.endSession();
  }

  await notifyRideCancelled(cancelledRide, assignedCaptain);
  return toPublicRide(await loadRide(cancelledRide.id));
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

async function calculateTripFare(ride) {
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

async function assignRide(captain, rideId, captainRoute, captainPosition, fare) {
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

      acceptedRide = await Ride.findOneAndUpdate(
        { _id: rideId, status: 'REQUESTED', captainId: null },
        {
          $set: {
            status: 'ACCEPTED',
            captainId: captain._id,
            captainRoute,
            captainDistanceM: captainRoute.distanceM,
            captainEtaS: captainRoute.durationS,
            captainLocation: toGeoPoint(captainPosition),
            fare,
            'times.acceptedAt': new Date(),
          },
        },
        { new: true, session },
      );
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
  };
}
