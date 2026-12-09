# Rapido-lite — PS 05

Bike taxi platform: Rider app, Captain app, Admin console (one codebase).
**Status: academic demo.** See `SPEC.md` for architecture and current workflow.

## What works

- Rider and captain registration, JWT login, protected role routes, captain onboarding and admin approval
- Three captain hubs, online count, ride request broadcast, first-captain-wins acceptance
- Rider tracking at the captain's selected hub, route display, cancellation, and captain ride map
- Admin overview, captain approvals, live operations map, ride ledger/refunds, fare settings, and support tickets
- Demo payment ledger and wallet refunds; no external payment gateway or bank movement

## Local setup

Needs Node 18+ and a MongoDB (Atlas free tier, or local `mongod`).

```bash
# 1. server
cd server
npm install
cp .env.example .env          # fill MONGO_URI, JWT_SECRET, and ADMIN_PASSWORD
npm run seed:admin            # safely create/update admin without deleting other data
npm run seed                  # optional: resets the database and loads all demo data
npm run dev                   # http://localhost:5000

# 2. client (new terminal)
cd client
npm install
cp .env.example .env
npm run dev                   # http://localhost:5173
```

## Test credentials

| Role | Username / Email | Password |
|---|---|---|
| Admin | `admin` | Value of `ADMIN_PASSWORD` in `server/.env` |
| Rider | rider1@demo.com (to rider5) | Rider@123 |
| Captain | captain1@demo.com (1-20 approved, 21-25 pending) | Captain@123 |

Use a unique, strong `ADMIN_PASSWORD`. The password is never stored in source code; the seed
command stores only a bcrypt hash.

## Try it

1. Log in as `captain1@demo.com`, choose a hub, and tap **Go online**.
2. Log in as `rider1@demo.com`, set pickup and drop, tap **See fare**.
3. Register a captain, submit details, then approve them as admin. Admin can also inspect rides and
   the wallet ledger, update fares, issue ledger-backed demo wallet refunds, and respond to support tickets.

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
| PATCH | /captains/me/status `{ status, hubId? }` | Approved captain |
| POST | /fares/estimate `{ pickup, drop }` | Rider |
| GET | /admin/captains?approved=&page=&limit= | Admin |
| PATCH | /admin/captains/:id `{ approved }` | Admin |
| GET | /admin/overview, /admin/live, /admin/rides | Admin |
| GET/PATCH | /admin/settings | Admin |
| GET | /admin/transactions | Admin |
| POST | /admin/rides/:id/refund | Admin (completed wallet rides only) |
| GET/POST | /support | Rider or Captain |
| GET/PATCH | /admin/support | Admin |

Captain locations stay fixed at the selected hub. Client GPS is not used for virtual captains.

## Known limitations

- Payments and refunds update the demo wallet ledger only; they do not call a payment provider.
- Online captain positions are restored from each captain's selected hub when the server restarts.
- MongoDB transactions require a replica set.
- Public OSRM and Nominatim are rate limited. If OSRM is down the estimate uses an approximate route and says so.
