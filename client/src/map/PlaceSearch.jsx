import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { searchPlaces } from '../api/geocode.js';

// A text box that searches places while the user types (after a short pause).
// `place` is the selected { lat, lng, address }. It can also be changed from outside by
// dragging a pin or clicking the map, so the text follows it.
export default function PlaceSearch({ label, place, active, onSelect, onFocus }) {
  const [text, setText] = useState(place?.address || '');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const timer = useRef(null);

  useEffect(() => setText(place?.address || ''), [place]);
  useEffect(() => () => clearTimeout(timer.current), []);

  function handleChange(event) {
    const value = event.target.value;
    setText(value);
    clearTimeout(timer.current);
    if (value.trim().length < 3) return setResults([]);

    timer.current = setTimeout(async () => {
      setLoading(true);
      try {
        setResults(await searchPlaces(value));
      } catch {
        toast.error('Place search failed, try again');
      } finally {
        setLoading(false);
      }
    }, 700); // waits so we stay within the Nominatim usage policy
  }

  function choose(result) {
    setResults([]);
    onSelect(result);
  }

  return (
    <div>
      <label className="mb-1 block text-xs font-semibold uppercase text-gray-500">{label}</label>
      <input
        value={text}
        onChange={handleChange}
        onFocus={onFocus}
        placeholder={`Search ${label.toLowerCase()} or tap the map`}
        className={`w-full rounded-lg border px-3 py-3 text-sm ${
          active ? 'border-ink ring-2 ring-brand' : 'border-gray-300'
        }`}
      />
      {loading && <p className="px-1 pt-1 text-xs text-gray-500">Searching…</p>}
      {results.length > 0 && (
        <ul className="mt-1 max-h-40 overflow-y-auto rounded-lg border border-gray-200 bg-white">
          {results.map((result) => (
            <li key={`${result.lat},${result.lng}`}>
              <button
                type="button"
                onClick={() => choose(result)}
                className="block w-full px-3 py-3 text-left text-sm hover:bg-gray-100"
              >
                {result.address}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
