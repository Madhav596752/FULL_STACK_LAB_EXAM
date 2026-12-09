# SPEC.md — Rapido-lite (PS 05)

> Paste this whole file at the start of every AI coding session.
> Academic project. No real rides, payments or drivers.

---

## 0. RULES FOR THE AI (read first, follow always)

**Code style**
1. Use **plain functions**, not classes. Example: `startDispatch(rideId)`, not `class DispatchManager`.
2. Use **Mongoose models directly**. No Repository / DAO layer.
3. **No** base classes, factories, abstract layers or wrappers around Express / Socket.io / Mongoose.
4. One file = one job. One function = one job, ideally under 40 lines.
5. Comments explain **WHY**, not what. Always comment the atomic assignment, the state machine and the ledger transaction.
6. ES modules, async/await, no callbacks, no clever one-liners.
7. Money is **integer paise**. Never floats.
8. Do not add libraries, layers or features that are not in this spec. If something is unclear, ask.
9. After writing a file, give a **3-line explanation** of what it does so the team can explain it in the viva.
10. Make **targeted, minimal changes** when editing existing code. Do not refactor or move files unless asked.

**Layers (only these 3)**
```
routes -> controllers -> services -> models
```
- routes: URL + middleware only
- controllers: read `req`, call one service, send `res`. No business logic.
- services: all business rules. Never touch `req` / `res`.
- models: Mongoose schemas.
- Dependencies go one way only. `dispatch.service` may call `ride.service`, never the reverse.

---

## 1. What we are building

A bike-taxi platform (mini Rapido): **one codebase, 3 web apps + 1 simulator.**

| App | Who | Main jobs |
|---|---|---|
| Rider | Passenger | Pick pickup/drop, request a ride, see accepted fare, track the selected-hub captain, cancel |
| Captain | Bike driver | Onboard, choose a hub and go online, accept ride requests, see rider pickup |
| Admin | Operations | Review captains, monitor rides, inspect payments, tune pricing, resolve support tickets |
| Simulator | Script | Not used in the current account-controlled, three-hub ride flow |

**Main story:** Rider requests -> all online captains are notified -> one captain accepts -> fare is calculated -> both maps show the captain-to-pickup and pickup-to-destination routes.

Virtual captain positions remain fixed at their selected hub for the full ride. The captain-to-pickup route is yellow, and the pickup-to-destination route is blue.

Exactly three captain hubs are available: GLA University Mathura, Janam Bhoomi, and Chhatikara.
Captain accounts select a hub when going online; online counts reflect connected, online captain
accounts, not the number of hubs.

---

## 2. Tech stack

- Frontend: React (Vite), Tailwind, react-leaflet, Zustand, Recharts, Framer Motion (bottom sheet)
- Backend: Node.js, Express, Socket.io, Mongoose, zod, ngeohash, bcrypt, jsonwebtoken
- Security: helmet, cors, express-rate-limit, express-mongo-sanitize
- Database: MongoDB Atlas (replica set needed for transactions)
- Maps (free): OSM tiles, Nominatim (geocoding), OSRM public demo (routes)
- Live positions: in-memory `Map` (Redis GEO is a bonus only)
- Offer timers: `setTimeout` kept in a Map (simple)

---

## 3. Folder structure

```
rapido-lite/
├─ client/src/
│  ├─ apps/rider/  apps/captain/  apps/admin/
│  ├─ components/  map/  store/  api/
├─ server/
│  ├─ src/
│  │  ├─ realtime/      captain.handlers.js  rider.handlers.js  admin.handlers.js
│  │  ├─ services/      routing.service.js  fare.service.js  surge.service.js
│  │  │                 dispatch.service.js  ride.service.js  ledger.service.js
│  │  ├─ models/  routes/  controllers/  middlewares/  validators/
│  │  ├─ store/         liveStore.js   (in-memory captain positions)
│  │  └─ config/        env.js  db.js
│  ├─ scripts/seed.js
│  └─ .env.example
├─ simulator/captains.js
├─ SPEC.md  PROMPTS.md  README.md
```

---

## 4. Design principles (why the code looks the way it does)

1. **Server is the authority.** Fare, OTP check and offer expiry are decided on the server only.
2. **Single source of truth.** Ride transitions live in one `TRANSITIONS` object. Pricing lives in the `settings` document.
3. **Atomic assignment.** Conditional `findOneAndUpdate` inside one Mongo transaction. The database decides the winner.
4. **Idempotent endpoints.** A COMPLETED or CANCELLED ride never changes again. Calling `/complete` twice charges once.
5. **Virtual positions are server-authoritative.** A captain's location is the selected hub coordinate; client GPS must never move the marker.
6. **Validate at the boundary.** zod validates every request body in middleware. Services trust their input.
7. **Fail safely.** OSRM down -> haversine x 1.3 and 25 km/h. Wallet low -> cash-due.
8. **Config out of code.** All secrets and tunables from `.env`.
9. **One error shape** via one central error middleware.
10. **Privacy.** Rider sees exact captain position only for their own active ride. Home map shows positions snapped to geohash cells.

---

## 5. Ride state machine

```js
// Single source of truth. Every transition goes through this.
const TRANSITIONS = {
  REQUESTED: ['ACCEPTED', 'CANCELLED'],
  ACCEPTED:  ['ARRIVED', 'CANCELLED'],
  ARRIVED:   ['STARTED', 'CANCELLED'],
  STARTED:   ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
};
```

| From -> To | Who | Condition |
|---|---|---|
| REQUESTED -> ACCEPTED | Captain | Approved, online, free captain; ride is still unclaimed (atomic) |
| REQUESTED/ACCEPTED -> CANCELLED | Rider | Ride is still cancellable |
| ACCEPTED -> ARRIVED | Captain | Within 200 m of pickup |
| ACCEPTED/ARRIVED -> CANCELLED | Captain | Future ride-flow behavior |
| ARRIVED -> STARTED | Captain | Correct OTP, max 5 attempts |
| STARTED -> COMPLETED | Captain | Future ride-flow behavior |

For the current hub-based flow, booking creates a `REQUESTED` ride and sends it to every online captain. The first valid captain acceptance atomically claims the ride; later accepts fail and the request is closed for all other captains. A fare is calculated only after acceptance, based on the pickup-to-destination route. Captain-to-pickup road distance and ETA are displayed separately.

---

## 6. Dispatch rules

- A ride request is broadcast to the `captains:online` socket room.
- Any approved, online, free captain can accept. A Mongo transaction atomically changes the captain to `ON_TRIP` and the ride to `ACCEPTED`; the first transaction to succeed wins.
- On acceptance, the request is removed from other captains' screens and the assigned captain leaves the online room until the ride is cancelled or completed.
- The rider can cancel a `REQUESTED` or `ACCEPTED` ride; an assigned captain is released back to `ONLINE`.

```js
// acceptRide(rideId, captainId) inside session.withTransaction()
// 1. Captain must be approved, ONLINE and free.
// 2. Conditionally assign the captain to the ride.
// 3. Conditionally change REQUESTED -> ACCEPTED; a competing accept loses.
// 4. Persist the fare and captain-to-pickup route only for the winning acceptance.
```

---

## 7. Fare, surge, money

```
fare     = max(minFare, round((baseFare + perKm*km + perMin*min) * surge))
surge    = clamp(1 + 0.25 * (openRequests / max(freeCaptains,1) - 1), 1.0, surgeCap)
           // per geohash precision 6, demand/supply over last 5 min
captain  = fare * captainSharePct / 100
platform = fare - captain
fareLock = |actualKm - estKm| / estKm <= 0.20 ? estimatedFare : recompute with actual km/min
cancelFee = rider cancels > 2 min after ACCEPTED -> 20 rupees to captain
```

Sample settings (admin editable): base 20, perKm 8, perMin 1.25, minFare 30, captainShare 80, surgeCap 2.0, cancelFee 20.
Store money as paise in DB. Example: 14.2 km, 27 min, surge 1.0 -> Rs 167 -> captain Rs 133.60, platform Rs 33.40.

**Ledger types:** TOPUP, RIDE_PAYMENT, CAPTAIN_EARNING, PLATFORM_FEE, CANCEL_FEE, REFUND. Each row has `direction`, `amount` (paise), `balanceAfter`, `rideId`.
Ride completion + rider debit + captain credit + platform fee = **one transaction**.
If rider wallet is too low -> fallback to cash-due and flag the rider.

---

## 8. Data models (MongoDB)

| Collection | Key fields |
|---|---|
| users | name, username (admin only), phone, email, passwordHash, role (RIDER/CAPTAIN/ADMIN), rating {avg,count}, isActive, walletPaise, cashDueFlag |
| captains | userId, vehicle {number,model,colour}, hubId (GLA/JANAM_BHOOMI/CHHATIKARA), docs[], approved, status (OFFLINE/ONLINE/ON_TRIP), location {type:"Point", coordinates:[lng,lat]}, lastSeenAt, currentRideId |
| rides | riderId, captainId, pickup/drop {address, point}, route {polyline, distanceM, durationS}, captainRoute, captainDistanceM, captainEtaS, captainLocation, status, fare (set after acceptance), paymentMethod, cancelledBy, cancelReason, timestamps |
| estimates | riderId, pickup, drop, route, expiresAt (**TTL 5 min**) |
| transactions | userId, type, direction, amount (paise), balanceAfter, rideId; refunds reverse rider, captain and platform entries |
| settings | baseFare, perKm, perMin, minFare, captainSharePct, surgeCap, cancelFee, serviceArea {centerLat, centerLng, radiusKm} (single doc) |
| ratings | rideId, from, to, stars, comment |
| supportTickets | userId, role, category, subject, message, rideId, status, adminNote |

---

## 9. REST API (base `/api/v1`)

Success: `{ success: true, data, message? }`
Error: `{ success: false, error: { code, message, details? } }`
Codes: 200, 201, 400, 401, 403, 404, 409, 429, 500. Lists support `?page&limit&sort&search` -> `{ items, page, limit, total, totalPages }`.

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| POST | /auth/register, /auth/login | Public | role RIDER or CAPTAIN |
| POST | /captains/onboard | Captain | vehicle + dummy docs |
| PATCH | /captains/me/status | Captain (approved) | ONLINE / OFFLINE |
| GET | /captains/hubs | Captain | list the three captain hubs |
| POST | /fares/estimate | Rider | {pickup, drop} -> route, distance, ETA, estimateId (5 min); no fare before acceptance |
| POST | /rides | Rider | {estimateId, paymentMethod} -> create REQUESTED ride and notify online captains |
| GET | /rides/current, /rides/:id | Rider or participating Captain | current ride / ride detail |
| POST | /rides/:id/cancel | Rider | cancel a REQUESTED or ACCEPTED ride |
| POST | /rides/:id/accept | Online Captain | atomically accept an available ride and calculate fare |
| POST | /rides/:id/arrived, /start, /complete | Captain | transitions; /start body {otp} |
| POST | /rides/:id/rating | Participant | {stars, comment} |
| POST | /rides/:id/share | Rider | create share token |
| GET | /track/:token | Public | read-only live trip (name, bike number, location) |
| GET | /wallet, /transactions | Auth | wallet + ledger |
| POST | /wallet/topup | Rider | mock top-up |
| GET/PATCH | /admin/settings | Admin | pricing, surge cap, share % |
| GET | /admin/overview, /admin/live, /admin/rides | Admin | KPIs, live map data, ride monitoring |
| GET | /admin/transactions | Admin | payment and wallet ledger |
| POST | /admin/rides/:id/refund | Admin | full ledger-backed wallet refund for eligible completed wallet rides |
| GET/PATCH | /admin/support | Admin | review and resolve support tickets |
| PATCH | /admin/captains/:id | Admin | approve / block |
| GET/POST | /support | Rider or Captain | create and view own support tickets |

---

## 10. Socket.io events

| Direction | Event | Payload |
|---|---|---|
| Server -> online Captains | ride:request | rideId, pickup, drop and trip route |
| Server -> other online Captains | ride:closed | {rideId} after acceptance or cancellation |
| Captain -> S | captain:location | Optional legacy ping; client coordinates are ignored and the selected hub is used |
| S -> Rider and accepted Captain | ride:accepted | ride details, captain/rider details and fare |
| S -> Rider | ride:location | selected-hub captain position for the rider's active ride |
| S -> Rider and Captain | ride:cancelled | {rideId} |
| S -> all clients | captains:count | {count} of connected online captain accounts |
| S -> Admin | admin:live | server-authoritative captain hub location and status |

Socket rules: JWT on handshake. Resolve captain location from their selected hub; never trust client coordinates.

---

## 11. Location pipeline

```
captain:location -> auth + rate limit -> resolve selected hub -> liveStore.set(captainId, hub point)
  |- has active ride?  emit ride:location to ride room (throttle 2 s)
  |- connected admins receive admin:live location updates
  `- every 15–30 s OR on status change -> update Mongo captains.location
```

Matching uses `$geoNear` on throttled Mongo data (OK for P0).

---

## 12. Edge cases that must work

| Scenario | Expected |
|---|---|
| Two captains accept the same ride at once | Exactly one ACCEPTED; the other receives a conflict |
| No captains are connected and online | Rider sees online count 0; booking is rejected |
| Admin refunds a completed wallet ride twice | First refund reverses the ledger; second is rejected |
| User attaches another user's ride to a support ticket | Request is rejected |
| Captain app closes mid-ride | Ride remains assigned and the captain stays pinned to their selected hub |
| Wallet insufficient at completion | Cash-due, flagged |
| Pickup outside service area (circle in settings) | Estimate blocked with message |
| OSRM down | haversine x 1.3, 25 km/h, "approximate" banner |
| Complete/cancel called twice | Second call rejected, no double charge |

---

## 13. Security checklist

- bcrypt + JWT, role middleware, captain must be `approved` to go online
- helmet, CORS (from `CLIENT_URL`), rate limit on auth and booking, express-mongo-sanitize
- Never trust fare, role or captainId from the client
- OTP stored hashed, shown only to rider, max 5 attempts
- Share token random, expires at ride end, exposes only name + bike number + live location
- No secrets in git. Complete `.env.example` committed

---

## 14. UI rules

- Theme: yellow `#FFD400`, ink `#111111`, surface `#FFFFFF`, route `#2563EB`, success `#16A34A`, danger `#DC2626`
- Mobile-first (360 px), map fills the screen, draggable bottom sheet for ride info
- Rider sees online captain count including zero; fare appears only after acceptance.
- Captain chooses one of the three hubs before going online and sees incoming ride requests.
- Rider tracking shows captain details, captain-to-pickup road distance/ETA, live straight-line distance and a cancel button.
- Accepted captain sees rider details and the route map without a cancel button.
- Admin has overview, captain review, live ride map, ledger/refunds, fare controls, and support case management.
- Every data screen has loading, empty, error and success states
- Status = text + icon + colour (not colour alone)
- Smooth marker interpolation between GPS updates (no teleporting)
- Footer: "Academic project. No real rides, payments or drivers."

---

## 15. `.env.example`

```
PORT=5000
MONGO_URI=                 # MongoDB Atlas connection string (replica set)
JWT_SECRET=change_me       # secret for signing access tokens
ADMIN_PASSWORD=            # seed:admin password; keep it in the ignored local .env file
CLIENT_URL=http://localhost:5173   # allowed CORS origin
OSRM_URL=https://router.project-osrm.org   # routing server
ORS_API_KEY=               # optional OpenRouteService key
REDIS_URL=                 # optional, bonus only
OFFER_TIMEOUT_MS=15000     # how long one offer lasts
SERVICE_CENTER=27.4924,77.6737   # city centre lat,lng
```

---

## 16. Seed data (`npm run seed`)

1 admin, 5 riders (with wallet balance), 25 captains (20 approved), 30 completed rides, default settings.
Admin login: username `admin`; password is `ADMIN_PASSWORD` from `server/.env`.
`npm run seed:admin` safely creates or updates the admin without resetting the database.

---

## 17. Build order

| Phase | Build | Done when |
|---|---|---|
| 0 | SPEC.md, repo, .env.example, PROMPTS.md | State diagram ready |
| 1 | Models, seed, auth + roles, route + estimate, captain online toggle | Estimate works |
| 1.5 | **Simulator** (20 captains) | Admin map shows moving dots |
| 2 | dispatch -> offer -> atomic accept -> arrived -> OTP -> complete | Full ride with simulator |
| 3 | Ledger, wallet, cancel fees, surge | Money rows correct |
| 4 | Live tracking smoothness, admin KPIs/settings, share link, earnings chart | Smooth UI |
| 5 | Deploy, README, race-condition video, Postman | Submit |

---

## 18. Priority (P0 must-have)

AUTH-1, CAP-1, CAP-2, MAP-1, FARE-1, MATCH-1, MATCH-2, RIDE-1, PAY-1, ADM-1, SIM-1, HIST-1
P1: RIDE-2, RATE-1, SURGE-1, SHARE-1. P2/bonus: SOS-1, ADM-2, Redis GEO, re-dispatch, heatmap.

---

## 19. Prompt header to paste with every request

```
Stack and rules are in SPEC.md. Use plain functions, no classes, no extra layers,
use Mongoose models directly, functions under 40 lines, comment the WHY.
Make minimal targeted changes, do not refactor existing files.
Task: <ONE feature only>
After the code, give a 3-line explanation I can use in a viva.
```
