import { create } from 'zustand';

// The rider's trip being planned: pickup, drop and the estimate the server returned.
export const useRideStore = create((set) => ({
  pickup: null, // { lat, lng, address }
  drop: null,
  estimate: null,
  setPickup: (pickup) => set({ pickup, estimate: null }),
  setDrop: (drop) => set({ drop, estimate: null }),
  setEstimate: (estimate) => set({ estimate }),
  reset: () => set({ pickup: null, drop: null, estimate: null }),
}));
