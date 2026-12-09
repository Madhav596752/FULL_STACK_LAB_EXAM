import mongoose from 'mongoose';
import { Captain } from '../models/Captain.js';
import { Ride } from '../models/Ride.js';
import { SupportTicket } from '../models/SupportTicket.js';
import { httpError } from '../utils/httpError.js';

export async function createTicket(userId, role, input) {
  if (input.rideId) await verifyRideParticipant(userId, role, input.rideId);
  return SupportTicket.create({ ...input, userId, role });
}

export async function listMyTickets(userId, { page, limit }) {
  const filter = { userId };
  const [items, total] = await Promise.all([
    SupportTicket.find(filter)
      .sort('-createdAt')
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('rideId', 'status'),
    SupportTicket.countDocuments(filter),
  ]);
  return { items, page, limit, total, totalPages: Math.ceil(total / limit) };
}

export async function listTickets({ status, page, limit }) {
  const filter = status ? { status } : {};
  const [items, total] = await Promise.all([
    SupportTicket.find(filter)
      .sort('-createdAt')
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('userId', 'name email phone role')
      .populate('rideId', 'status fare'),
    SupportTicket.countDocuments(filter),
  ]);
  return { items, page, limit, total, totalPages: Math.ceil(total / limit) };
}

export async function updateTicket(ticketId, changes) {
  if (!mongoose.isValidObjectId(ticketId)) {
    throw httpError(404, 'TICKET_NOT_FOUND', 'Support ticket not found');
  }
  const ticket = await SupportTicket.findByIdAndUpdate(
    ticketId,
    { $set: changes },
    { new: true, runValidators: true },
  )
    .populate('userId', 'name email phone role')
    .populate('rideId', 'status fare');
  if (!ticket) throw httpError(404, 'TICKET_NOT_FOUND', 'Support ticket not found');
  return ticket;
}

async function verifyRideParticipant(userId, role, rideId) {
  let captainFilter = null;
  if (role === 'CAPTAIN') {
    const captain = await Captain.findOne({ userId }).select('_id');
    captainFilter = captain ? { captainId: captain._id } : null;
  }
  const participantFilter = role === 'RIDER' ? { riderId: userId } : captainFilter;
  if (!participantFilter || !(await Ride.exists({ _id: rideId, ...participantFilter }))) {
    throw httpError(403, 'RIDE_NOT_AVAILABLE', 'You can only attach a support ticket to your ride');
  }
}
