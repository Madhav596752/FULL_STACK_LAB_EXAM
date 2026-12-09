import L from 'leaflet';

// divIcon avoids Leaflet's default marker images, which break with bundlers.
const dot = (classes) =>
  L.divIcon({
    className: '',
    html: `<div class="h-5 w-5 border-2 border-white shadow-lg ${classes}"></div>`,
    iconSize: [20, 20],
    iconAnchor: [10, 10],
  });

export const pickupIcon = dot('rounded-full bg-success'); // green circle
export const dropIcon = dot('bg-ink'); // black square (shape differs, not only colour)
export const captainIcon = dot('rounded-full bg-brand !border-ink');
