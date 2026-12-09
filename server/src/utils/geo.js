import ngeohash from 'ngeohash';

const EARTH_RADIUS_KM = 6371;
const toRadians = (degrees) => (degrees * Math.PI) / 180;

// Straight-line distance between two { lat, lng } points.
export function haversineKm(a, b) {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

// MongoDB GeoJSON stores [lng, lat] (longitude first!).
export const toGeoPoint = ({ lat, lng }) => ({ type: 'Point', coordinates: [lng, lat] });

// Geohash precision 6 is roughly a 1.2 km x 0.6 km cell. Used for surge.
export const geohashCell = (lat, lng) => ngeohash.encode(lat, lng, 6);

export function isInServiceArea(point, area) {
  const center = { lat: area.centerLat, lng: area.centerLng };
  return haversineKm(point, center) <= area.radiusKm;
}
