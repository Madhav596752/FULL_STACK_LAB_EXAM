import { useEffect } from 'react';
import { useMap } from 'react-leaflet';

// Zooms the map so all given [lat, lng] points are visible.
export default function FitBounds({ points }) {
  const map = useMap();
  const key = JSON.stringify(points); // only re-fit when the points really change

  useEffect(() => {
    if (points.length === 1) map.setView(points[0], 15);
    if (points.length > 1) map.fitBounds(points, { padding: [60, 60] });
  }, [key, map]);

  return null;
}
