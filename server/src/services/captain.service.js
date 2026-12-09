import { Captain } from '../models/Captain.js';
import { httpError } from '../utils/httpError.js';
import { toGeoPoint } from '../utils/geo.js';
import { env } from '../config/env.js';
import * as liveStore from '../store/liveStore.js';

export async function getMyCaptain(userId) {
  const captain = await Captain.findOne({ userId });
  if (!captain) throw httpError(404, 'NOT_ONBOARDED', 'Please complete captain onboarding first');
  return captain;
}

export async function onboard(userId, { vehicleNumber, vehicleModel, vehicleColour }, licenceFile) {
  if (!licenceFile) throw httpError(400, 'LICENCE_REQUIRED', 'Please upload your driving licence');
  if (await Captain.exists({ userId })) {
    throw httpError(409, 'ALREADY_ONBOARDED', 'You have already submitted your details');
  }

  return Captain.create({
    userId,
    vehicle: { number: vehicleNumber, model: vehicleModel, colour: vehicleColour },
    docs: [
      {
        kind: 'LICENCE',
        fileName: licenceFile.originalname,
        mimeType: licenceFile.mimetype,
        sizeBytes: licenceFile.size,
      },
    ],
  });
}

// ONLINE / OFFLINE toggle.
// The update is conditional (not ON_TRIP), so toggling can never overwrite a ride assignment
// that happens at the same moment.
export async function setStatus(userId, { status, lat, lng }) {
  const changes = { status, lastSeenAt: new Date() };

  // If the browser could not give a position, start from the city centre so matching still works.
  const position = { lat: lat ?? env.serviceCenter.lat, lng: lng ?? env.serviceCenter.lng };
  if (status === 'ONLINE') changes.location = toGeoPoint(position);

  const captain = await Captain.findOneAndUpdate(
    { userId, approved: true, status: { $ne: 'ON_TRIP' } },
    changes,
    { new: true },
  );
  if (!captain) await explainWhyStatusFailed(userId);

  if (status === 'ONLINE') {
    liveStore.setLocation(captain.id, position);
    liveStore.setStatus(captain.id, 'ONLINE');
    liveStore.markSynced(captain.id); // Mongo already has this position
  } else {
    liveStore.remove(captain.id);
  }
  return captain;
}

// The conditional update returned nothing, so find out which rule was broken.
async function explainWhyStatusFailed(userId) {
  const captain = await Captain.findOne({ userId });
  if (!captain) throw httpError(404, 'NOT_ONBOARDED', 'Please complete captain onboarding first');
  if (!captain.approved)
    throw httpError(403, 'NOT_APPROVED', 'Your account is waiting for admin approval');
  throw httpError(409, 'CAPTAIN_ON_TRIP', 'You cannot change status during a ride');
}
