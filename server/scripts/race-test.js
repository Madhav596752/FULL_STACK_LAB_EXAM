// Verifies atomic ride assignment under concurrent HTTP requests.
// Run inside server/: node scripts/race-test.js
import http from 'node:http';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import polyline from '@mapbox/polyline';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { connectDb } from '../src/config/db.js';
import { initSocket } from '../src/realtime/socket.js';
import { Captain } from '../src/models/Captain.js';
import { Offer } from '../src/models/Offer.js';
import { Ride } from '../src/models/Ride.js';
import { User } from '../src/models/User.js';
import { toGeoPoint } from '../src/utils/geo.js';

const PICKUP = { lat: env.serviceCenter.lat, lng: env.serviceCenter.lng };
const DROP = { lat: env.serviceCenter.lat + 0.015, lng: env.serviceCenter.lng + 0.015 };
const ROUTE = {
  polyline: polyline.encode([
    [PICKUP.lat, PICKUP.lng],
    [DROP.lat, DROP.lng],
  ]),
  distanceM: 2200,
  durationS: 360,
  approximate: true,
};

async function apiPost(baseUrl, path, token, body) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  return { status: res.status, json };
}

function makeRideDoc(riderId) {
  return Ride.create({
    riderId,
    pickup: { address: 'Race Pickup', point: toGeoPoint(PICKUP) },
    drop: { address: 'Race Drop', point: toGeoPoint(DROP) },
    route: ROUTE,
    fare: { base: 2000, distance: 1760, time: 750, surge: 1, total: 4500 },
    paymentMethod: 'WALLET',
    status: 'REQUESTED',
    times: { requestedAt: new Date() },
  });
}

async function setupFixtures(tag) {
  const passwordHash = await bcrypt.hash('RaceTest@123', 8);
  const [rider1, rider2, capUser1, capUser2] = await User.insertMany([
    { name: 'Race Rider 1', email: `race-r1-${tag}@demo.com`, phone: '9111111101', passwordHash, role: 'RIDER' },
    { name: 'Race Rider 2', email: `race-r2-${tag}@demo.com`, phone: '9111111102', passwordHash, role: 'RIDER' },
    { name: 'Race Captain 1', email: `race-c1-${tag}@demo.com`, phone: '9111111103', passwordHash, role: 'CAPTAIN' },
    { name: 'Race Captain 2', email: `race-c2-${tag}@demo.com`, phone: '9111111104', passwordHash, role: 'CAPTAIN' },
  ]);

  const [cap1, cap2] = await Captain.insertMany([
    {
      userId: capUser1._id,
      vehicle: { number: 'UP85 RC 0001', model: 'Hero Splendor', colour: 'Black' },
      approved: true,
      status: 'ONLINE',
      hubId: 'janam-bhoomi',
      location: toGeoPoint(PICKUP),
    },
    {
      userId: capUser2._id,
      vehicle: { number: 'UP85 RC 0002', model: 'Honda Shine', colour: 'Blue' },
      approved: true,
      status: 'ONLINE',
      hubId: 'chhatikara',
      location: toGeoPoint(PICKUP),
    },
  ]);

  return { rider1, rider2, capUser1, capUser2, cap1, cap2 };
}

async function login(baseUrl, email) {
  const res = await apiPost(baseUrl, '/auth/login', null, { email, password: 'RaceTest@123' });
  assert.equal(res.status, 200, `Login failed for ${email}`);
  return res.json.data.token;
}

function assertOneWinOne409(label, results) {
  const statuses = results.map((r) => r.status).sort((a, b) => a - b);
  console.log(`\n[${label}]`);
  results.forEach((r, idx) => {
    const detail = r.status === 200 ? 'ACCEPTED' : r.json?.error?.code || r.json?.error?.message;
    console.log(`  Request ${idx + 1}: HTTP ${r.status} (${detail})`);
  });
  assert.deepEqual(statuses, [200, 409], `${label} expected [200, 409], got ${JSON.stringify(statuses)}`);
  console.log(`  PASS: exactly one succeeded (200) and the other got 409.`);
}

async function runRaceTests() {
  await connectDb();
  const server = http.createServer(app);
  const io = initSocket(server);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const baseUrl = `http://localhost:${port}/api/v1`;

  const tag = Date.now();
  const createdRideIds = [];
  let fixtures;

  try {
    fixtures = await setupFixtures(tag);
    const capToken1 = await login(baseUrl, fixtures.capUser1.email);
    const capToken2 = await login(baseUrl, fixtures.capUser2.email);

    // 1) Two rides compete for one free captain at the same time.
    const [rideA, rideB] = await Promise.all([
      makeRideDoc(fixtures.rider1._id),
      makeRideDoc(fixtures.rider2._id),
    ]);
    createdRideIds.push(rideA._id, rideB._id);

    await Offer.create({
      rideId: rideA._id,
      captainId: fixtures.cap1._id,
      expiresAt: new Date(Date.now() + 30000),
    });

    const twoRidesResult = await Promise.all([
      apiPost(baseUrl, `/rides/${rideA.id}/accept`, capToken1),
      apiPost(baseUrl, `/rides/${rideB.id}/accept`, capToken1),
    ]);
    assertOneWinOne409('Test 1: Two rides competing for one free captain', twoRidesResult);

    // Release cap1 back to ONLINE for Test 2.
    await Captain.updateOne(
      { _id: fixtures.cap1._id },
      { $set: { status: 'ONLINE', currentRideId: null } },
    );

    // 2a) Two parallel accepts for one ride hitting the Mongo transaction concurrently.
    const rideC = await makeRideDoc(fixtures.rider1._id);
    createdRideIds.push(rideC._id);
    await Offer.create({
      rideId: rideC._id,
      captainId: fixtures.cap1._id,
      expiresAt: new Date(Date.now() + 30000),
    });

    const sameRideConcurrent = await Promise.all([
      apiPost(baseUrl, `/rides/${rideC.id}/accept`, capToken1),
      apiPost(baseUrl, `/rides/${rideC.id}/accept`, capToken1),
    ]);
    assertOneWinOne409('Test 2a: Two parallel accepts for one ride (same captain)', sameRideConcurrent);

    // 2b) Two different captains firing parallel accepts for one ride.
    await Captain.updateOne(
      { _id: fixtures.cap1._id },
      { $set: { status: 'ONLINE', currentRideId: null } },
    );
    const rideD = await makeRideDoc(fixtures.rider2._id);
    createdRideIds.push(rideD._id);
    await Offer.create({
      rideId: rideD._id,
      captainId: fixtures.cap1._id,
      expiresAt: new Date(Date.now() + 30000),
    });

    const twoCaptainsConcurrent = await Promise.all([
      apiPost(baseUrl, `/rides/${rideD.id}/accept`, capToken1),
      apiPost(baseUrl, `/rides/${rideD.id}/accept`, capToken2),
    ]);
    assertOneWinOne409('Test 2b: Two parallel accepts for one ride (two captains)', twoCaptainsConcurrent);
  } finally {
    if (createdRideIds.length > 0) {
      await Offer.deleteMany({ rideId: { $in: createdRideIds } });
      await Ride.deleteMany({ _id: { $in: createdRideIds } });
    }
    if (fixtures) {
      await Captain.deleteMany({ _id: { $in: [fixtures.cap1._id, fixtures.cap2._id] } });
      await User.deleteMany({
        _id: {
          $in: [
            fixtures.rider1._id,
            fixtures.rider2._id,
            fixtures.capUser1._id,
            fixtures.capUser2._id,
          ],
        },
      });
    }
    io?.close();
    server.close();
    await mongoose.disconnect();
  }
}

runRaceTests().catch((error) => {
  console.error('\nRace test failed:', error);
  process.exitCode = 1;
});
