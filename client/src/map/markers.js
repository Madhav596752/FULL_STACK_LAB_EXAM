import L from 'leaflet';

// divIcon avoids Leaflet's default marker images, which break with bundlers.
const dot = (classes) =>
  L.divIcon({
    className: '',
    html: `<div class="h-5 w-5 border-2 border-white shadow-lg ${classes}"></div>`,
    iconSize: [20, 20],
    iconAnchor: [10, 10],
  });

const separatedDot = (classes, side) =>
  L.divIcon({
    className: '',
    html: `<div style="position:relative;width:40px;height:20px"><div style="position:absolute;top:0;${side}:0" class="h-5 w-5 border-2 border-white shadow-lg ${classes}"></div></div>`,
    iconSize: [40, 20],
    iconAnchor: [20, 10],
  });

export const pickupIcon = dot('rounded-full bg-success'); // green circle
export const dropIcon = dot('bg-ink'); // black square (shape differs, not only colour)
export const captainIcon = dot('rounded-full bg-brand !border-ink');
export const bookedCaptainIcon = dot('rounded-full bg-success !border-ink');
export const separatedPickupIcon = separatedDot('rounded-full bg-success', 'left');
export const separatedDropIcon = separatedDot('bg-ink', 'left');
export const separatedCaptainIcon = separatedDot('rounded-full bg-brand !border-ink', 'right');
