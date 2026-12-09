import { Captain } from '../models/Captain.js';
import { httpError } from '../utils/httpError.js';
import { toGeoPoint } from '../utils/geo.js';
import * as liveStore from '../store/liveStore.js';
import { getHub, getHubs } from './virtualCaptains.service.js';
import { broadcastOnlineCaptainCount, getIo } from '../realtime/socket.js';

export async function getMyCaptain(userId) {
  const captain = await Captain.findOne({ userId });
  if (!captain) throw httpError(404, 'NOT_ONBOARDED', 'Please complete captain onboarding first');
  return captain;
}

export function listHubs() {
  return getHubs();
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
export async function setStatus(userId, { status, hubId }) {
  const changes = { status, lastSeenAt: new Date() };

  if (status === 'ONLINE') {
    const hub = getHub(hubId);
    if (!hub) throw httpError(400, 'INVALID_HUB', 'Select one of the available captain hubs');
    changes.hubId = hub.id;
    changes.location = toGeoPoint(hub.location);
  }

  const captain = await Captain.findOneAndUpdate(
    { userId, approved: true, status: { $ne: 'ON_TRIP' } },
    changes,
    { new: true },
  );
  if (!captain) await explainWhyStatusFailed(userId);

  if (status === 'ONLINE') {
    liveStore.setLocation(captain.id, getHub(captain.hubId).location);
    liveStore.setStatus(captain.id, 'ONLINE');
    liveStore.markSynced(captain.id); // Mongo already has this position
  } else {
    liveStore.remove(captain.id);
  }

  const io = getIo();
  if (io) {
    const room = `captain:${captain.id}`;
    if (status === 'ONLINE') await io.in(room).socketsJoin('captains:online');
    else await io.in(room).socketsLeave('captains:online');
    broadcastOnlineCaptainCount();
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
