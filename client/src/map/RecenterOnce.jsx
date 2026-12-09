import { useEffect, useRef } from 'react';
import { useMap } from 'react-leaflet';

// Centres the map on a position the first time it is known, then leaves the map alone
// so the user can still pan around while the marker keeps moving.
export default function RecenterOnce({ position }) {
  const map = useMap();
  const done = useRef(false);

  useEffect(() => {
    if (position && !done.current) {
      map.setView([position.lat, position.lng], 15);
      done.current = true;
    }
  }, [position, map]);

  return null;
}
