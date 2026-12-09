import { MapContainer, TileLayer } from 'react-leaflet';
import { DEFAULT_POSITION } from '../utils/location.js';

const TILE_URL = import.meta.env.VITE_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

// The map every screen uses. Children (markers, lines) go inside it.
export default function MapBase({ children }) {
  return (
    <MapContainer
      center={[DEFAULT_POSITION.lat, DEFAULT_POSITION.lng]}
      zoom={13}
      zoomControl={false}
      className="h-full w-full"
    >
      <TileLayer attribution="&copy; OpenStreetMap contributors" url={TILE_URL} />
      {children}
    </MapContainer>
  );
}
