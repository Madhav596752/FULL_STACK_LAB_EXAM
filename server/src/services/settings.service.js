import { env } from '../config/env.js';
import { Settings } from '../models/Settings.js';

// There is exactly one settings document. Create it with defaults the first time.
export async function getSettings() {
  const existing = await Settings.findOne();
  if (existing) return existing;
  return Settings.create({
    serviceArea: { centerLat: env.serviceCenter.lat, centerLng: env.serviceCenter.lng },
  });
}
