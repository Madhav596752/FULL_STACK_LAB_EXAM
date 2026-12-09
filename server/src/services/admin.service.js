import mongoose from 'mongoose';
import { Captain } from '../models/Captain.js';
import { httpError } from '../utils/httpError.js';
import * as liveStore from '../store/liveStore.js';

// Flatten captain + user into one simple object for the admin table.
function toAdminRow(captain) {
  return {
    id: captain._id,
    name: captain.userId?.name,
    email: captain.userId?.email,
    phone: captain.userId?.phone,
    vehicle: captain.vehicle,
    docs: captain.docs,
    approved: captain.approved,
    status: captain.status,
    createdAt: captain.createdAt,
  };
}

export async function listCaptains({ approved, page, limit }) {
  const filter = approved === undefined ? {} : { approved: approved === 'true' };
  const [captains, total] = await Promise.all([
    Captain.find(filter)
      .sort('-createdAt')
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('userId', 'name email phone'),
    Captain.countDocuments(filter),
  ]);
  return {
    items: captains.map(toAdminRow),
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  };
}

// Approve or block a captain. Blocking also forces them offline right away.
export async function setApproval(captainId, approved) {
  if (!mongoose.isValidObjectId(captainId)) throw httpError(404, 'NOT_FOUND', 'Captain not found');

  const captain = await Captain.findById(captainId);
  if (!captain) throw httpError(404, 'NOT_FOUND', 'Captain not found');
  if (!approved && captain.status === 'ON_TRIP') {
    throw httpError(409, 'CAPTAIN_ON_TRIP', 'Cannot block a captain during a ride');
  }

  captain.approved = approved;
  if (!approved) {
    captain.status = 'OFFLINE';
    liveStore.remove(captain.id);
  }
  await captain.save();
  await captain.populate('userId', 'name email phone');
  return toAdminRow(captain);
}
