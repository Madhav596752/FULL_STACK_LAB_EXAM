import { useEffect, useRef, useState } from 'react';
import { Marker, Popup } from 'react-leaflet';

// Smoothly interpolates a Leaflet marker between coordinate updates using requestAnimationFrame.
export default function SmoothMarker({ position, icon, popupText, durationMs = 900 }) {
  const [rendered, setRendered] = useState(position);
  const currentRef = useRef(position);

  useEffect(() => {
    if (!position) return;
    const start = currentRef.current;
    if (!start || (start.lat === position.lat && start.lng === position.lng)) {
      currentRef.current = position;
      setRendered(position);
      return;
    }

    let frameId;
    const startedAt = performance.now();

    function step(now) {
      const progress = Math.min(1, (now - startedAt) / durationMs);
      const next = {
        lat: start.lat + (position.lat - start.lat) * progress,
        lng: start.lng + (position.lng - start.lng) * progress,
      };
      currentRef.current = next;
      setRendered(next);
      if (progress < 1) frameId = requestAnimationFrame(step);
    }

    frameId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frameId);
  }, [position?.lat, position?.lng, durationMs]);

  if (!rendered) return null;
  return (
    <Marker position={[rendered.lat, rendered.lng]} icon={icon}>
      {popupText && <Popup>{popupText}</Popup>}
    </Marker>
  );
}
