import { useEffect, useState } from 'react';

// Shows ONE ride offer with a countdown. The server expires the offer on its own timer;
// this countdown is only a display, so reaching 0 just disables the buttons until the
// server's offer:closed event removes the card.
export default function OfferCard({ offer, busy, onAccept, onDecline }) {
  // Count from "when the offer arrived" using the server's ttlMs. Comparing expiresAt with
  // this phone's clock would be wrong whenever the phone clock is off.
  const [endsAt] = useState(() => Date.now() + (offer.ttlMs ?? 15000));
  const [secondsLeft, setSecondsLeft] = useState(() => Math.ceil((offer.ttlMs ?? 15000) / 1000));

  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsLeft(Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)));
    }, 250);
    return () => clearInterval(timer);
  }, [endsAt]);

  const expired = secondsLeft === 0;
  const percentLeft = Math.min(100, (secondsLeft / Math.ceil((offer.ttlMs ?? 15000) / 1000)) * 100);

  return (
    <div className="mb-3 rounded-lg border-2 border-brand p-3">
      <div className="flex items-center justify-between">
        <p className="font-bold">New ride request</p>
        <p className="font-mono text-lg font-bold" aria-live="polite">
          ⏱ {secondsLeft}s
        </p>
      </div>
      <div className="mt-1 h-1.5 w-full overflow-hidden rounded bg-gray-200">
        <div
          className="h-full bg-brand transition-all duration-300"
          style={{ width: `${percentLeft}%` }}
        />
      </div>
      <p className="mt-2 text-sm">Pickup: {offer.pickup.address}</p>
      <p className="text-sm">Drop: {offer.drop.address}</p>
      <p className="text-xs text-gray-600">
        {(offer.distanceToPickup / 1000).toFixed(1)} km to pickup · Fare ≈ ₹
        {(offer.fare / 100).toFixed(0)}
      </p>
      <div className="mt-2 flex gap-2">
        <button
          onClick={onDecline}
          disabled={busy || expired}
          className="w-1/3 rounded-lg border border-gray-400 py-2 font-semibold disabled:opacity-50"
        >
          Decline
        </button>
        <button
          onClick={onAccept}
          disabled={busy || expired}
          className="w-2/3 rounded-lg bg-brand py-2 font-semibold disabled:opacity-50"
        >
          {expired ? 'Expired' : 'Accept ride'}
        </button>
      </div>
    </div>
  );
}
