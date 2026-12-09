import 'dotenv/config';

// Fail fast: a server that boots without its secrets only breaks later in confusing ways.
const missing = ['MONGO_URI', 'JWT_SECRET'].filter((key) => !process.env[key]);
if (missing.length > 0) {
  console.error(
    `Missing env vars: ${missing.join(', ')}. Copy .env.example to .env and fill them.`,
  );
  process.exit(1);
}

const [centerLat, centerLng] = (process.env.SERVICE_CENTER || '27.4924,77.6737')
  .split(',')
  .map(Number);

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGO_URI,
  jwtSecret: process.env.JWT_SECRET,
  adminPassword: process.env.ADMIN_PASSWORD,
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  osrmUrl: process.env.OSRM_URL || 'https://router.project-osrm.org',
  offerTimeoutMs: Number(process.env.OFFER_TIMEOUT_MS) || 15000, // used from Phase 2 (dispatch)
  serviceCenter: { lat: centerLat, lng: centerLng },
  simAllowOtp: process.env.SIM_ALLOW_OTP === 'true',
};
