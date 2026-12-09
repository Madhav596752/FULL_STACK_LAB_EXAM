import { create } from 'zustand';

function readStoredOtps() {
  try {
    return JSON.parse(sessionStorage.getItem('ride_otps') || '{}');
  } catch {
    return {};
  }
}

function persistOtps(rideOtps) {
  try {
    sessionStorage.setItem('ride_otps', JSON.stringify(rideOtps));
  } catch {
    // Ignore storage failures in restricted browser modes.
  }
}

// The rider's trip being planned plus active ride OTPs kept across ride:update events.
export const useRideStore = create((set) => ({
  pickup: null, // { lat, lng, address }
  drop: null,
  estimate: null,
  rideOtps: readStoredOtps(),
  setPickup: (pickup) => set({ pickup, estimate: null }),
  setDrop: (drop) => set({ drop, estimate: null }),
  setEstimate: (estimate) => set({ estimate }),
  setRideOtp: (rideId, otp) =>
    set((state) => {
      const rideOtps = { ...state.rideOtps, [rideId]: otp };
      persistOtps(rideOtps);
      return { rideOtps };
    }),
  clearRideOtp: (rideId) =>
    set((state) => {
      if (!(rideId in state.rideOtps)) return state;
      const rideOtps = { ...state.rideOtps };
      delete rideOtps[rideId];
      persistOtps(rideOtps);
      return { rideOtps };
    }),
  reset: () => set({ pickup: null, drop: null, estimate: null }),
}));
