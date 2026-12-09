const HUBS = [
  { id: 'gla-university', name: 'GLA University Mathura', lat: 27.6054, lng: 77.5949 },
  { id: 'janam-bhoomi', name: 'Krishna Janmabhoomi', lat: 27.5047576, lng: 77.6696992 },
  { id: 'chhatikara', name: 'Chhatikara', lat: 27.5609785, lng: 77.624707 },
];

export function getHub(hubId) {
  const hub = HUBS.find((item) => item.id === hubId);
  return hub ? { id: hub.id, name: hub.name, location: { lat: hub.lat, lng: hub.lng } } : null;
}

export function getHubs() {
  return HUBS.map((hub) => getHub(hub.id));
}
