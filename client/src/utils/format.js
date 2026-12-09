// Money is stored in paise (integers). Only convert to rupees when showing it.
export function formatRupees(paise) {
  const rupees = paise / 100;
  return `₹${Number.isInteger(rupees) ? rupees : rupees.toFixed(2)}`;
}

export const formatKm = (meters) => `${(meters / 1000).toFixed(1)} km`;
export const formatMinutes = (seconds) => `${Math.max(1, Math.round(seconds / 60))} min`;
