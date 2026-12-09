import toast from 'react-hot-toast';

const [defaultLat, defaultLng] = (import.meta.env.VITE_MAP_CENTER || '27.4924,77.6737')
  .split(',')
  .map(Number);

export const DEFAULT_POSITION = { lat: defaultLat, lng: defaultLng };

// Resolves with the device position. If the browser refuses, use the demo city centre
// so the app still works on a laptop.
export function getCurrentPosition() {
  return new Promise((resolve) => {
    const useDefault = () => {
      toast('Location unavailable, using the demo city centre');
      resolve(DEFAULT_POSITION);
    };
    if (!navigator.geolocation) return useDefault();
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      useDefault,
      { timeout: 5000 },
    );
  });
}
