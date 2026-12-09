// npm run seed  ->  wipes the database and fills it with demo data.
// 1 admin, 5 riders, 25 captains (20 approved), 30 completed rides with ledger rows and ratings.
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import polyline from '@mapbox/polyline';
import { env } from '../src/config/env.js';
import { connectDb } from '../src/config/db.js';
import { User } from '../src/models/User.js';
import { Captain } from '../src/models/Captain.js';
import { Ride } from '../src/models/Ride.js';
import { Offer } from '../src/models/Offer.js';
import { Estimate } from '../src/models/Estimate.js';
import { Transaction } from '../src/models/Transaction.js';
import { Settings } from '../src/models/Settings.js';
import { Rating } from '../src/models/Rating.js';
import { SupportTicket } from '../src/models/SupportTicket.js';
import { calculateFare, splitFare } from '../src/services/fare.service.js';
import { haversineKm, toGeoPoint } from '../src/utils/geo.js';

if (env.nodeEnv === 'production') {
  console.error('Refusing to seed in production, this script deletes all data.');
  process.exit(1);
}

const FIRST_NAMES = [
  'Sana',
  'Ravi',
  'Imran',
  'Priya',
  'Amit',
  'Neha',
  'Vikram',
  'Pooja',
  'Rahul',
  'Anjali',
];
const LAST_NAMES = ['Sharma', 'Khan', 'Verma', 'Singh', 'Gupta', 'Yadav', 'Chauhan', 'Mishra'];
const BIKE_MODELS = ['Honda Shine', 'Bajaj Pulsar', 'Hero Splendor', 'TVS Apache', 'Yamaha FZ'];
const COLOURS = ['Black', 'Red', 'Blue', 'Silver', 'White'];

const randomBetween = (min, max) => min + Math.random() * (max - min);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const randomName = () => `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`;
const randomPhone = () => String(Math.floor(randomBetween(6000000000, 9999999999)));

// A random point within about `spreadDeg` degrees of the service centre.
const randomPointNearCentre = (spreadDeg) => ({
  lat: env.serviceCenter.lat + randomBetween(-spreadDeg, spreadDeg),
  lng: env.serviceCenter.lng + randomBetween(-spreadDeg, spreadDeg),
});

async function seed() {
  if (
    !env.adminPassword ||
    Buffer.byteLength(env.adminPassword, 'utf8') < 8 ||
    Buffer.byteLength(env.adminPassword, 'utf8') > 72
  ) {
    throw new Error('Set ADMIN_PASSWORD (8–72 bytes) in server/.env before seeding the database.');
  }
  await connectDb();
  await Promise.all(
    [User, Captain, Ride, Offer, Estimate, Transaction, Settings, Rating, SupportTicket].map((m) =>
      m.deleteMany({}),
    ),
  );

  const settings = await Settings.create({
    serviceArea: {
      centerLat: env.serviceCenter.lat,
      centerLng: env.serviceCenter.lng,
      radiusKm: 30,
    },
  });

  const adminHash = await bcrypt.hash(env.adminPassword, 10);
  const riderHash = await bcrypt.hash('Rider@123', 10);
  const captainHash = await bcrypt.hash('Captain@123', 10);

  const admin = await User.create({
    name: 'Admin',
    username: 'admin',
    email: 'admin@demo.com',
    phone: '9000000000',
    passwordHash: adminHash,
    role: 'ADMIN',
  });

  const riders = await User.insertMany(
    Array.from({ length: 5 }, (_, i) => ({
      name: i === 0 ? 'Sana Khan' : randomName(),
      email: `rider${i + 1}@demo.com`,
      phone: randomPhone(),
      passwordHash: riderHash,
      role: 'RIDER',
    })),
  );

  const captainUsers = await User.insertMany(
    Array.from({ length: 25 }, (_, i) => ({
      name: randomName(),
      email: `captain${i + 1}@demo.com`,
      phone: randomPhone(),
      passwordHash: captainHash,
      role: 'CAPTAIN',
    })),
  );

  const captains = await Captain.insertMany(
    captainUsers.map((user, i) => ({
      userId: user._id,
      vehicle: {
        number: `UP85 AB ${1000 + i}`,
        model: pick(BIKE_MODELS),
        colour: pick(COLOURS),
      },
      docs: [
        { kind: 'LICENCE', fileName: 'licence.pdf', mimeType: 'application/pdf', sizeBytes: 50000 },
      ],
      approved: i < 20, // the last 5 wait for admin approval
      status: 'OFFLINE',
      location: toGeoPoint(randomPointNearCentre(0.045)), // within ~5 km
    })),
  );
  const approvedCaptains = captains.filter((c) => c.approved);

  // ---- 30 completed rides, oldest first so the ledger balances make sense ----
  const DAY_MS = 24 * 60 * 60 * 1000;
  const rideSpecs = Array.from({ length: 30 }, () => {
    const completedAt = new Date(Date.now() - randomBetween(0.1, 14) * DAY_MS);
    return { completedAt };
  }).sort((a, b) => a.completedAt - b.completedAt);

  // Running wallet balance (paise) per user id. Riders start with Rs 3000.
  const balances = new Map(riders.map((r) => [r._id.toString(), 300000]));
  const ratingSums = new Map(); // userId -> { sum, count }

  const addBalance = (userId, delta) => {
    const key = userId.toString();
    const next = (balances.get(key) || 0) + delta;
    balances.set(key, next);
    return next;
  };
  const addRating = (userId, stars) => {
    const key = userId.toString();
    const current = ratingSums.get(key) || { sum: 0, count: 0 };
    ratingSums.set(key, { sum: current.sum + stars, count: current.count + 1 });
  };

  for (const { completedAt } of rideSpecs) {
    const rider = pick(riders);
    const captain = pick(approvedCaptains);
    const pickup = randomPointNearCentre(0.05);
    const drop = randomPointNearCentre(0.05);

    const km = Math.max(1, haversineKm(pickup, drop) * 1.3);
    const minutes = (km / 22) * 60;
    const surge = Math.random() < 0.2 ? 1.2 : 1;
    const fare = calculateFare({ km, min: minutes, surge, settings });
    const { captain: captainPaise, platform: platformPaise } = splitFare(
      fare.total,
      settings.captainSharePct,
    );

    const startedAt = new Date(completedAt.getTime() - minutes * 60000);
    const arrivedAt = new Date(startedAt.getTime() - 60000);
    const acceptedAt = new Date(arrivedAt.getTime() - 4 * 60000);
    const requestedAt = new Date(acceptedAt.getTime() - 40000);

    const ride = await Ride.create({
      riderId: rider._id,
      captainId: captain._id,
      pickup: { address: 'Demo pickup', point: toGeoPoint(pickup) },
      drop: { address: 'Demo drop', point: toGeoPoint(drop) },
      route: {
        polyline: polyline.encode([
          [pickup.lat, pickup.lng],
          [drop.lat, drop.lng],
        ]),
        distanceM: Math.round(km * 1000),
        durationS: Math.round(minutes * 60),
      },
      status: 'COMPLETED',
      fare,
      actualDistanceM: Math.round(km * 1000),
      paymentMethod: 'WALLET',
      times: { requestedAt, acceptedAt, arrivedAt, startedAt, completedAt },
    });

    // Ledger: rider pays the fare, captain earns their share, admin account keeps the platform fee.
    const entries = [
      {
        userId: rider._id,
        type: 'RIDE_PAYMENT',
        direction: 'DEBIT',
        amount: fare.total,
        delta: -fare.total,
      },
      {
        userId: captain.userId,
        type: 'CAPTAIN_EARNING',
        direction: 'CREDIT',
        amount: captainPaise,
        delta: captainPaise,
      },
      {
        userId: admin._id,
        type: 'PLATFORM_FEE',
        direction: 'CREDIT',
        amount: platformPaise,
        delta: platformPaise,
      },
    ];
    for (const { delta, ...entry } of entries) {
      const balanceAfter = addBalance(entry.userId, delta);
      await Transaction.create({
        ...entry,
        balanceAfter,
        rideId: ride._id,
        createdAt: completedAt,
      });
    }

    const riderStars = 3 + Math.floor(Math.random() * 3); // 3, 4 or 5
    const captainStars = 3 + Math.floor(Math.random() * 3);
    await Rating.insertMany([
      { rideId: ride._id, from: rider._id, to: captain.userId, stars: riderStars },
      { rideId: ride._id, from: captain.userId, to: rider._id, stars: captainStars },
    ]);
    addRating(captain.userId, riderStars);
    addRating(rider._id, captainStars);
  }

  // Write final wallet balances and rating averages back to the users.
  const updates = [...balances].map(([id, walletPaise]) => ({
    updateOne: { filter: { _id: id }, update: { walletPaise } },
  }));
  for (const [id, { sum, count }] of ratingSums) {
    updates.push({
      updateOne: {
        filter: { _id: id },
        update: { rating: { avg: Math.round((sum / count) * 10) / 10, count } },
      },
    });
  }
  await User.bulkWrite(updates);

  console.log('Seed complete.');
  console.log('  admin    username: admin / password: ADMIN_PASSWORD from server/.env');
  console.log('  riders   rider1..5@demo.com   / Rider@123');
  console.log('  captains captain1..25@demo.com / Captain@123  (1-20 approved, 21-25 pending)');
}

seed()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
