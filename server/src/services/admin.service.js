import mongoose from 'mongoose';
import { Captain } from '../models/Captain.js';
import { Ride } from '../models/Ride.js';
import { SupportTicket } from '../models/SupportTicket.js';
import { Transaction } from '../models/Transaction.js';
import { User } from '../models/User.js';
import * as supportService from './support.service.js';
import { httpError } from '../utils/httpError.js';
import * as liveStore from '../store/liveStore.js';
import {
  broadcastOnlineCaptainCount,
  getIo,
  getOnlineCaptainCount,
  isCaptainSocketConnected,
} from '../realtime/socket.js';
import { getSettings } from './settings.service.js';

const ACTIVE_RIDE_STATUSES = ['REQUESTED', 'ACCEPTED', 'ARRIVED', 'STARTED'];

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
  if (!approved && getIo()) {
    await getIo().in(`captain:${captain.id}`).socketsLeave('captains:online');
    broadcastOnlineCaptainCount();
  }
  await captain.populate('userId', 'name email phone');
  return toAdminRow(captain);
}

export async function getDashboardOverview() {
  const adminIds = await User.distinct('_id', { role: 'ADMIN' });
  const [
    captains,
    pendingCaptains,
    onlineCaptains,
    riders,
    activeRides,
    completedRides,
    supportOpen,
    sums,
    refundsToAdmin,
  ] = await Promise.all([
    Captain.countDocuments(),
    Captain.countDocuments({ approved: false }),
    getOnlineCaptainCount(),
    User.countDocuments({ role: 'RIDER' }),
    Ride.countDocuments({ status: { $in: ACTIVE_RIDE_STATUSES } }),
    Ride.countDocuments({ status: 'COMPLETED' }),
    SupportTicket.countDocuments({ status: { $in: ['OPEN', 'IN_PROGRESS'] } }),
    Transaction.aggregate([
      {
        $group: {
          _id: { type: '$type', direction: '$direction' },
          total: { $sum: '$amount' },
        },
      },
    ]),
    Transaction.aggregate([
      {
        $match: {
          userId: { $in: adminIds },
          type: 'REFUND',
          direction: 'DEBIT',
        },
      },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
  ]);

  const ledger = Object.fromEntries(
    sums.map((row) => [`${row._id.type}:${row._id.direction}`, row.total]),
  );
  return {
    captains,
    pendingCaptains,
    onlineCaptains,
    riders,
    activeRides,
    completedRides,
    openSupportTickets: supportOpen,
    fareVolumePaise: ledger['RIDE_PAYMENT:DEBIT'] || 0,
    platformEarningsPaise: (ledger['PLATFORM_FEE:CREDIT'] || 0) - (refundsToAdmin[0]?.total || 0),
    refundsPaise: ledger['REFUND:CREDIT'] || 0,
  };
}

export async function listRides({ status, page, limit }) {
  const filter = status ? { status } : {};
  const [rides, total] = await Promise.all([
    Ride.find(filter)
      .sort('-createdAt')
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('riderId', 'name phone')
      .populate({
        path: 'captainId',
        select: 'userId vehicle',
        populate: { path: 'userId', select: 'name phone' },
      }),
    Ride.countDocuments(filter),
  ]);
  return {
    items: rides.map(toAdminRide),
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  };
}

export async function listLiveOperations() {
  const [captains, rides] = await Promise.all([
    Captain.find({ status: { $in: ['ONLINE', 'ON_TRIP'] } })
      .select('userId vehicle hubId status location currentRideId')
      .populate('userId', 'name phone'),
    Ride.find({ status: { $in: ACTIVE_RIDE_STATUSES } })
      .sort('-createdAt')
      .limit(100)
      .populate('riderId', 'name phone')
      .populate({
        path: 'captainId',
        select: 'userId vehicle',
        populate: { path: 'userId', select: 'name phone' },
      }),
  ]);
  return {
    captains: captains.map(toLiveCaptain),
    rides: rides.map(toAdminRide),
  };
}

export async function listTransactions({ type, page, limit }) {
  const filter = type ? { type } : {};
  const [transactions, total] = await Promise.all([
    Transaction.find(filter)
      .sort('-createdAt')
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('userId', 'name email role')
      .populate('rideId', 'status paymentMethod'),
    Transaction.countDocuments(filter),
  ]);
  const rideIds = transactions.map((item) => item.rideId?._id).filter(Boolean);
  const refundedRideIds = new Set(
    (await Transaction.distinct('rideId', { type: 'REFUND', rideId: { $in: rideIds } })).map(
      String,
    ),
  );
  return {
    items: transactions.map((item) => {
      const rideId = item.rideId?._id?.toString();
      return {
        id: item.id,
        type: item.type,
        direction: item.direction,
        amount: item.amount,
        balanceAfter: item.balanceAfter,
        createdAt: item.createdAt,
        user: item.userId,
        rideId: rideId || null,
        ride: item.rideId
          ? { status: item.rideId.status, paymentMethod: item.rideId.paymentMethod }
          : null,
        canRefund:
          item.type === 'RIDE_PAYMENT' &&
          item.direction === 'DEBIT' &&
          item.rideId?.status === 'COMPLETED' &&
          item.rideId?.paymentMethod === 'WALLET' &&
          !refundedRideIds.has(rideId),
      };
    }),
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  };
}

export async function getPricingSettings() {
  return getSettings();
}

export async function updatePricingSettings(changes) {
  const settings = await getSettings();
  Object.assign(settings, changes);
  await settings.save();
  return settings;
}

export async function refundWalletRide(rideId) {
  if (!mongoose.isValidObjectId(rideId)) {
    throw httpError(404, 'RIDE_NOT_FOUND', 'Ride not found');
  }
  const session = await mongoose.startSession();
  let refundAmount;
  try {
    await session.withTransaction(async () => {
      const ride = await Ride.findOne({
        _id: rideId,
        status: 'COMPLETED',
        paymentMethod: 'WALLET',
      }).session(session);
      if (!ride) {
        throw httpError(409, 'RIDE_NOT_REFUNDABLE', 'Only completed wallet rides can be refunded');
      }

      const payment = await Transaction.findOne({
        rideId,
        type: 'RIDE_PAYMENT',
        direction: 'DEBIT',
      }).session(session);
      const captainEarning = await Transaction.findOne({
        rideId,
        type: 'CAPTAIN_EARNING',
        direction: 'CREDIT',
      }).session(session);
      const platformFee = await Transaction.findOne({
        rideId,
        type: 'PLATFORM_FEE',
        direction: 'CREDIT',
      }).session(session);
      const existingRefund = await Transaction.findOne({ rideId, type: 'REFUND' }).session(session);
      if (existingRefund)
        throw httpError(409, 'ALREADY_REFUNDED', 'This ride was already refunded');
      if (!payment || !captainEarning || !platformFee) {
        throw httpError(409, 'LEDGER_INCOMPLETE', 'The ride payment ledger is incomplete');
      }
      const captainAccount = await Captain.findById(ride.captainId)
        .select('userId')
        .session(session);
      const platformAccount = await User.findOne({
        _id: platformFee.userId,
        role: 'ADMIN',
      }).session(session);
      if (
        !captainAccount ||
        !platformAccount ||
        !payment.userId.equals(ride.riderId) ||
        !captainEarning.userId.equals(captainAccount.userId) ||
        payment.amount !== ride.fare?.total
      ) {
        throw httpError(409, 'LEDGER_MISMATCH', 'The ride payment ledger does not match its ride');
      }
      if (captainEarning.amount + platformFee.amount !== payment.amount) {
        throw httpError(409, 'LEDGER_MISMATCH', 'The ride payment ledger does not balance');
      }

      const rider = await creditWallet(session, payment.userId, payment.amount);
      const captain = await debitWallet(session, captainEarning.userId, captainEarning.amount);
      const platform = await debitWallet(session, platformFee.userId, platformFee.amount);
      await Transaction.create(
        [
          makeRefundEntry(payment.userId, rideId, payment.amount, rider.walletPaise, 'CREDIT'),
          makeRefundEntry(
            captainEarning.userId,
            rideId,
            captainEarning.amount,
            captain.walletPaise,
            'DEBIT',
          ),
          makeRefundEntry(
            platformFee.userId,
            rideId,
            platformFee.amount,
            platform.walletPaise,
            'DEBIT',
          ),
        ],
        { session },
      );
      refundAmount = payment.amount;
    });
  } catch (error) {
    if (error.code === 11000) {
      throw httpError(409, 'ALREADY_REFUNDED', 'This ride was already refunded');
    }
    throw error;
  } finally {
    await session.endSession();
  }
  return { rideId, refundAmount };
}

export async function listTickets(query) {
  return supportService.listTickets(query);
}

export async function updateTicket(ticketId, changes) {
  return supportService.updateTicket(ticketId, changes);
}

async function creditWallet(session, userId, amount) {
  const user = await User.findByIdAndUpdate(
    userId,
    { $inc: { walletPaise: amount } },
    { new: true, session },
  );
  if (!user) throw httpError(404, 'USER_NOT_FOUND', 'A payment account was not found');
  return user;
}

async function debitWallet(session, userId, amount) {
  const user = await User.findByIdAndUpdate(
    { _id: userId, walletPaise: { $gte: amount } },
    { $inc: { walletPaise: -amount } },
    { new: true, session },
  );
  if (!user) {
    const exists = await User.exists({ _id: userId }).session(session);
    if (!exists) throw httpError(404, 'USER_NOT_FOUND', 'A payment account was not found');
    throw httpError(409, 'REFUND_BALANCE_UNAVAILABLE', 'A payout balance is too low to reverse');
  }
  return user;
}

function makeRefundEntry(userId, rideId, amount, balanceAfter, direction) {
  return { userId, rideId, type: 'REFUND', amount, balanceAfter, direction };
}

function toAdminRide(ride) {
  return {
    rideId: ride.id,
    status: ride.status,
    createdAt: ride.createdAt,
    pickup: ride.pickup,
    drop: ride.drop,
    route: ride.route,
    fare: ride.fare,
    paymentMethod: ride.paymentMethod,
    rider: ride.riderId,
    captain: ride.captainId
      ? {
          name: ride.captainId.userId?.name,
          phone: ride.captainId.userId?.phone,
          vehicle: ride.captainId.vehicle,
        }
      : null,
  };
}

function toLiveCaptain(captain) {
  const live = liveStore.get(captain.id);
  const coordinates = captain.location?.coordinates;
  const location =
    live && Number.isFinite(live.lat) && Number.isFinite(live.lng)
      ? { lat: live.lat, lng: live.lng }
      : coordinates?.length === 2
        ? { lat: coordinates[1], lng: coordinates[0] }
        : null;
  return {
    captainId: captain.id,
    name: captain.userId?.name,
    phone: captain.userId?.phone,
    status: captain.status,
    connected: isCaptainSocketConnected(captain.id),
    hubId: captain.hubId,
    vehicle: captain.vehicle,
    rideId: captain.currentRideId?.toString() || null,
    location,
  };
}
