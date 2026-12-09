// Nominatim (OpenStreetMap) geocoding. Its usage policy: no more than 1 request per second,
// so the search box waits for the user to stop typing before calling this.
const BASE_URL = import.meta.env.VITE_NOMINATIM_URL;

export async function searchPlaces(query) {
  const url = `${BASE_URL}/search?format=jsonv2&limit=5&countrycodes=in&q=${encodeURIComponent(query)}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error('Search failed');
  const places = await response.json();
  return places.map((p) => ({ lat: Number(p.lat), lng: Number(p.lon), address: p.display_name }));
}

// Turns a dragged pin position into a readable address. Falls back to the coordinates.
export async function reverseGeocode(lat, lng) {
  try {
    const response = await fetch(`${BASE_URL}/reverse?format=jsonv2&lat=${lat}&lon=${lng}`);
    const place = await response.json();
    return place.display_name || `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  } catch {
    return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  }
}
