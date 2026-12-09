# Rapido-lite — PS 05

Bike taxi platform: Rider app, Captain app, Admin console (one codebase).
**Status: Phase 1 (foundation).** See `SPEC.md` for the full spec and build order.

## What works in Phase 1

- Signup / login (Rider, Captain), JWT, role-protected routes, seeded Admin
- Captain onboarding (vehicle + dummy licence upload) and admin approval
- Captain online/offline toggle, live location sent over Socket.io every 4 s
- Rider: search or tap the map for pickup/drop, route on map, fare estimate (server-calculated)
- Seed data: 1 admin, 5 riders, 25 captains (20 approved), 30 completed rides with ledger rows

Not built yet: booking, dispatch/offers, ride states, wallet, surge in UI, admin map (Phases 1.5 to 4).

## Local setup

Needs Node 18+ and a MongoDB (Atlas free tier, or local `mongod`).

```bash
# 1. server
cd server
npm install
cp .env.example .env          # fill MONGO_URI and JWT_SECRET
npm run seed                  # demo data
npm run dev                   # http://localhost:5000

# 2. client (new terminal)
cd client
npm install
cp .env.example .env
npm run dev                   # http://localhost:5173
```

## Test credentials

| Role | Email | Password |
|---|---|---|
| Admin | admin@demo.com | Admin@123 |
| Rider | rider1@demo.com (to rider5) | Rider@123 |
| Captain | captain1@demo.com (1-20 approved, 21-25 pending) | Captain@123 |

## Try it

1. Log in as `captain1@demo.com`, tap **Go online** (allow location or use the demo centre).
2. Log in as `rider1@demo.com`, set pickup and drop, tap **See fare**.
3. Register a new captain, submit details, then approve them as `admin@demo.com`.

## Project layout

```
server/src  config/ models/ routes/ controllers/ services/ middlewares/ validators/ realtime/ store/ utils/
server/scripts/seed.js
client/src  apps/{auth,rider,captain,admin}/ components/ map/ store/ api/ utils/
```

Request flow: `route -> controller -> service -> model`. Services are plain functions.

## API (Phase 1)

Base `/api/v1`. Success: `{ success, data }`. Error: `{ success:false, error:{ code, message, details? } }`.

| Method | Endpoint | Access |
|---|---|---|
| POST | /auth/register, /auth/login | Public |
| GET | /auth/me | Auth |
| GET | /captains/me | Captain |
| POST | /captains/onboard (multipart: vehicleNumber, vehicleModel, vehicleColour, licence) | Captain |
| PATCH | /captains/me/status `{ status, lat?, lng? }` | Approved captain |
| POST | /fares/estimate `{ pickup, drop }` | Rider |
| GET | /admin/captains?approved=&page=&limit= | Admin |
| PATCH | /admin/captains/:id `{ approved }` | Admin |

Socket.io (JWT in `auth.token`): `captain:location { lat, lng, heading, speed }` (captain to server).

## Known limitations

- Booking, dispatch, ride lifecycle, wallet and admin map are not built yet.
- Live positions are in memory, so they reset when the server restarts (captains re-send within seconds).
- Public OSRM and Nominatim are rate limited. If OSRM is down the estimate uses an approximate route and says so.
