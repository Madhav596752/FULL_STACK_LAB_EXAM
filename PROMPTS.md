# PROMPTS.md

The key prompts used to build Rapido-lite (PS 05) in order, following `SPEC.md` rules.

| # | Prompt (short) | What it produced |
|---|---|---|
| 1 | Phase 1 foundation: models, seed, auth, estimate, captain online toggle (`SPEC.md` attached) | Server skeleton, 8 Mongoose models, JWT auth, fare estimate, captain hub status + socket location |
| 2 | Dispatch service & offer timers: `$geoNear` nearest-captain matching and 15 s offer expiry | `dispatch.service.js` with `Offer` partial unique indexes and automatic fallback to next captain |
| 3 | Atomic ride state machine: `/accept`, `/arrived`, `/start` (OTP), `/complete`, `/cancel` in Mongo transactions | `ride.service.js` `TRANSITIONS` guard, bcrypt OTP attempt limit, and atomic ledger settlement |
| 4 | Wallet, top-up, and transaction ledger endpoints with integer-paise checks and cash-due fallback | `wallet.service.js`, `wallet.routes.js`, and conditional wallet debit with `cashDueFlag` |
| 5 | Admin console APIs & UI: overview KPIs, captain approvals, live map, pricing, refunds, support | `admin.service.js` (idempotent wallet refunds) and `client/src/apps/admin/*` panels |
| 6 | Support tickets API and shared Rider/Captain help page | `support.service.js`, `support.routes.js`, and `SupportPage.jsx` |
| 7 | Captain simulator (`simulator/captains.js`) with 20 OSRM-routed captains, 0.6 accept ratio, `SIM_ALLOW_OTP`, and simulated socket coordinates | `simulator/captains.js`, `GET /rides/:id/sim-otp`, and `socket.js`/`captain.handlers.js` coordinate handling |
| 8 | Captain active ride screen (`/captain/ride/:id`) with map, timeline, OTP start, completion summary, and accept redirect | `CaptainRidePage.jsx`, `SmoothMarker.jsx`, and auto-redirect from `CaptainHomePage.jsx` |
| 9 | Rider live tracking upgrades (`RideTrackingPage.jsx`): OTP banner, timestamped timeline, rating, pulse search, retry on `NO_CAPTAIN` | Updated `RideTrackingPage.jsx`, `rideStore.js` OTP persistence, and `times` in `toPublicRide` |
| 10 | History, Captain earnings, and Wallet pages with backend list/aggregation endpoints and navigation links | `GET /rides`, `GET /captains/me/earnings`, `RideHistoryPage.jsx`, `CaptainEarningsPage.jsx` (Recharts), `WalletPage.jsx` |
| 11 | Ride ratings (`POST /rides/:id/rating`) and expiring public share links (`POST /rides/:id/share`, `GET /track/:token`) | `rateRide`, `createShareToken`, `getTrackedRide`, and public `TrackRidePage.jsx` |
| 12 | Concurrency race test (`race-test.js`), full README, Postman collection, `.env.example` audit, and `PROMPTS.md` | `server/scripts/race-test.js`, `docs/rapido-lite.postman_collection.json`, `README.md`, `.env.example`, `PROMPTS.md` |
