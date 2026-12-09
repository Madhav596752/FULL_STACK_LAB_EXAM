# Rapido-lite — PS 05

Bike-taxi platform: Rider app, Captain app, Admin console, and a 20-captain route simulator in one codebase.
> **Academic project.** No real rides, payments, or drivers.

---

## Team

| Member | Roll No. | Role | GitHub |
|---|---|---|---|
| `<Member 1 Name>` | `<Roll No. 1>` | Backend & Dispatch / Ledger | `<@handle1>` |
| `<Member 2 Name>` | `<Roll No. 2>` | Rider App & Live Maps | `<@handle2>` |
| `<Member 3 Name>` | `<Roll No. 3>` | Captain App & Simulator | `<@handle3>` |
| `<Member 4 Name>` | `<Roll No. 4>` | Admin Console, QA & Docs | `<@handle4>` |

---

## Live Links

| Resource | URL |
|---|---|
| Frontend App (Rider / Captain / Admin) | `<https://your-client-url.vercel.app>` |
| Backend API (`/api/v1`) | `<https://your-server-url.onrender.com/api/v1>` |
| Health Check | `<https://your-server-url.onrender.com/api/v1/health>` |
| Postman Collection | [docs/rapido-lite.postman_collection.json](./docs/rapido-lite.postman_collection.json) |
| Race-Condition Demo / Video | `<https://your-video-link>` |

---

## Tech Stack

- **Frontend**: React 18 (Vite), Tailwind CSS, React Router, Zustand, React Leaflet, `@mapbox/polyline`, Recharts, React Hot Toast
- **Backend**: Node.js (ESM), Express, Socket.IO, Mongoose, Zod, `ngeohash`, `bcryptjs`, `jsonwebtoken`, `multer`
- **Security**: `helmet`, `cors`, `express-rate-limit`, `express-mongo-sanitize`
- **Database**: MongoDB Atlas (replica set required for multi-document ACID transactions)
- **Maps & Routing**: OpenStreetMap tiles, Nominatim geocoding, OSRM routing (with Haversine × 1.3 fallback)

---

## Features

- [x] Rider, Captain, and Admin JWT authentication with role-protected routes
- [x] Captain onboarding with licence upload and Admin approval / block controls
- [x] Three server-authoritative captain hubs + simulated 20-captain OSRM fleet (`simulator/captains.js`)
- [x] OSRM route & fare estimation with 5-minute `Estimate` lock and service-area boundary check
- [x] `$geoNear` nearest-captain dispatch, 15 s offer expiry timers, and atomic MongoDB transaction ride assignment
- [x] Full ride state machine (`REQUESTED → ACCEPTED → ARRIVED → STARTED → COMPLETED / CANCELLED / NO_CAPTAIN`)
- [x] 4-digit hashed OTP verification (max 5 attempts) with Rider OTP display & Captain OTP entry (`/captain/ride/:id`)
- [x] Live smooth-interpolated markers on Rider, Captain, Admin Live Operations, and public `/track/:token` maps
- [x] Integer-paise wallet, demo top-up, automatic cash-due fallback, immutable ledger, and idempotent Admin refunds
- [x] Post-ride 1–5 star ratings updating user rating averages
- [x] Ride history (`/history`) with inline SVG polyline thumbnails, Captain earnings dashboard (`/captain/earnings`) with Recharts bar chart, and Wallet ledger (`/wallet`)
- [x] Support ticket creation and Admin resolution
- [x] Concurrency race test (`server/scripts/race-test.js`) and Postman collection
- [ ] Real payment gateway / SMS OTP (academic demo uses mock wallet ledger and in-app OTP)
- [ ] Redis GEO live store & SOS emergency button (optional P2 bonus items)

---

## Architecture

The project follows a strict three-layer backend (`routes → controllers → services → models`) paired with three role-scoped React SPAs and a Node.js captain simulator. Express validates every request at the route boundary using Zod and delegates all business rules to plain service functions backed by Mongoose models. Real-time dispatch and live tracking run over Socket.IO, using an in-memory `liveStore` map for high-frequency captain coordinates (synced to MongoDB every ~20 s for `$geoNear`) and MongoDB ACID transactions for atomic ride assignment, fare settlement, and ledger refunds.

```text
+-------------------------------------------------------------------+
|                        Client Apps (Vite/React)                   |
|   Rider (/ /ride/estimate /ride/:id /history /wallet /track/:tok) |
|   Captain (/captain /captain/ride/:id /captain/earnings)          |
|   Admin (/admin)                                                  |
+---------------------------------+---------------------------------+
                                  | HTTPS (/api/v1) + Socket.IO (JWT)
                                  v
+-------------------------------------------------------------------+
|                  Node.js / Express + Socket.IO Server             |
|  Middlewares (helmet, cors, rateLimit, mongoSanitize, auth, zod)  |
|  Routes -> Controllers -> Services (dispatch, ride, fare, admin)  |
|  In-memory liveStore + offerTimers                                |
+------------------+----------------------------------+-------------+
                   | Mongoose Transactions            | HTTP
                   v                                  v
      +-------------------------+       +---------------------------+
      | MongoDB Atlas (RepSet)  |       | OSRM / Nominatim / OSM    |
      | users, captains, rides, |       | (Haversine fallback if    |
      | offers, estimates,      |       |  OSRM is unavailable)     |
      | transactions, ratings   |       +---------------------------+
      +-------------------------+
                   ^
                   | HTTP + Socket.IO (simulated: true)
      +------------+------------+
      | simulator/captains.js   |
      | 20 seeded captains      |
      +-------------------------+
```

---

## Local Setup

Requires Node.js 18+ and a MongoDB replica set (e.g., MongoDB Atlas free tier or local single-node replica set).

```bash
# 1. Server
cd server
npm install
cp .env.example .env          # fill MONGO_URI, JWT_SECRET, ADMIN_PASSWORD (set SIM_ALLOW_OTP=true for simulator)
npm run seed:admin            # creates/updates admin without wiping existing data
npm run seed                  # optional: resets DB and loads demo users, captains, and 30 completed rides
npm run dev                   # starts API + Socket.IO on http://localhost:5000

# 2. Client (new terminal)
cd client
npm install
cp .env.example .env
npm run dev                   # starts Vite dev server on http://localhost:5173

# 3. 20-Captain Simulator (optional, new terminal)
# Ensure SIM_ALLOW_OTP=true is set in server/.env and server is running
cd server
npm run simulator

# 4. Concurrency Race Test
cd server
npm run race-test
```

---

## Test Credentials

| Role | Email / Username | Password | Notes |
|---|---|---|---|
| Admin | `admin` | `ADMIN_PASSWORD` in `server/.env` | Created via `seed:admin` or `seed` |
| Rider | `rider1@demo.com` … `rider5@demo.com` | `Rider@123` | Seeded with wallet balance |
| Captain (approved) | `captain1@demo.com` … `captain20@demo.com` | `Captain@123` | Approved and ready to go online |
| Captain (pending) | `captain21@demo.com` … `captain25@demo.com` | `Captain@123` | Waiting for Admin approval |

---

## API Docs

Base URL: `/api/v1`. All responses follow `{ success: true, data, message? }` or `{ success: false, error: { code, message, details? } }`. Import [docs/rapido-lite.postman_collection.json](./docs/rapido-lite.postman_collection.json) for ready-to-run requests.

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| GET | `/health` | Public | Server health check |
| GET | `/track/:token` | Public | Read-only live trip (`name`, `bikeNumber`, `location`, `status`) |
| POST | `/auth/register`, `/auth/login` | Public | Register (`RIDER`/`CAPTAIN`) or login |
| GET | `/auth/me` | Auth | Current user profile |
| GET | `/captains/hubs`, `/captains/me` | Captain | List hubs / get captain profile |
| GET | `/captains/me/earnings` | Captain | Today, 7-day daily totals, completed rides, rating |
| POST | `/captains/onboard` | Captain | Multipart onboarding (`vehicle*` + `licence` file) |
| PATCH | `/captains/me/status` | Captain (approved) | Toggle `ONLINE` (`hubId` required) / `OFFLINE` |
| POST | `/fares/estimate` | Rider | Route, distance, ETA, surge, and locked 5-min `estimateId` |
| GET | `/rides`, `/rides/current`, `/rides/:id` | Rider / Captain | Own ride history, active ride, or ride details |
| POST | `/rides` | Rider | Book a ride from `estimateId` + `paymentMethod` |
| POST | `/rides/:id/accept`, `/arrived`, `/start`, `/complete` | Captain | Ride acceptance & state transitions (`/start` needs `{ otp }`) |
| GET | `/rides/:id/sim-otp` | Captain (dev-only) | Reads ride OTP when `SIM_ALLOW_OTP=true` outside production |
| POST | `/rides/:id/cancel` | Rider | Cancel a `REQUESTED` or `ACCEPTED` ride |
| POST | `/rides/:id/rating` | Rider / Captain | Rate completed ride `{ stars: 1..5, comment? }` |
| POST | `/rides/:id/share` | Rider | Generate/fetch share token expiring on ride end |
| GET | `/wallet`, `/transactions` | Auth | Wallet balance (`cashDueFlag`) and paginated ledger |
| POST | `/wallet/topup` | Rider | Mock wallet top-up (`amountPaise` 100–1,000,000) |
| GET/POST | `/support` | Rider / Captain | View or create support tickets |
| GET/PATCH | `/admin/captains`, `/admin/captains/:id` | Admin | List and approve/block captains |
| GET | `/admin/overview`, `/admin/live`, `/admin/rides`, `/admin/transactions` | Admin | KPIs, live map snapshot, rides, and ledger |
| POST | `/admin/rides/:id/refund` | Admin | Atomic ledger-backed refund for completed wallet rides |
| GET/PATCH | `/admin/settings`, `/admin/support`, `/admin/support/:id` | Admin | Pricing/service area settings and support ticket updates |

---

## Socket.IO Events

Socket handshakes require `{ auth: { token } }` (and `{ auth: { token, simulated: true } }` for the simulator).

| Direction | Event | Payload |
|---|---|---|
| Server → Captain | `offer:new` | `{ rideId, pickup, drop, distanceToPickup, fare, expiresAt, ttlMs }` |
| Server → Captain | `offer:closed` | `{ rideId, reason }` (`EXPIRED` / `DECLINED`) |
| Captain → Server | `offer:accept`, `offer:decline` | `{ rideId }` with ack `{ ok, data? \| code, message }` |
| Captain → Server | `captain:location` | `{ lat, lng, heading?, speed? }` (accepted for approved simulated sockets; hub fallback for UI captains) |
| Server → Online Captains | `ride:closed` | `{ rideId }` when accepted or cancelled |
| Server → Rider & Captain | `ride:accepted` | Public ride snapshot on acceptance |
| Server → Rider & Captain | `ride:update` | Public ride snapshot on status changes (`otp` included only in Rider's acceptance payload) |
| Server → Rider | `ride:location` | `{ rideId, lat, lng }` live captain coordinates during active trip |
| Server → Rider & Captain | `ride:cancelled` | `{ rideId, captainLocation? }` |
| Server → All clients | `captains:count` | `{ count }` of connected online captain accounts |
| Server → Admins | `admin:live` | `{ captainId, lat, lng, status, rideId }` live map updates |

---

## Known Limitations

- **Demo payments & refunds**: Wallet top-ups, ride debits, and admin refunds update the internal MongoDB `Transaction` ledger only; no real payment gateway or bank transfer occurs.
- **Public OSRM & Nominatim limits**: Free public routing and geocoding endpoints enforce strict rate limits. When OSRM is unreachable or throttled, routing falls back to `haversine × 1.3` at `25 km/h` and marks the route as approximate.
- **In-memory volatile state**: `liveStore` captain coordinates and `offerTimers` live in process memory (`SPEC.md` §2). A server restart clears active offer timers and restores captain positions from hub/DB records on reconnect.
- **MongoDB replica set required**: `acceptRide`, `cancelRide`, `completeRide`, `topUpWallet`, and `refundWalletRide` use multi-document ACID transactions, which fail on a standalone `mongod` without replica-set initialization.
- **UI vs Simulator location**: Browser-logged-in captains remain pinned to their selected hub (`gla-university`, `janam-bhoomi`, or `chhatikara`); only `simulator/captains.js` streams moving road coordinates (`simulated: true`).
- **Simulator OTP flag**: Reading OTPs via `GET /rides/:id/sim-otp` requires `SIM_ALLOW_OTP=true` in `server/.env` and is blocked when `NODE_ENV=production`.
