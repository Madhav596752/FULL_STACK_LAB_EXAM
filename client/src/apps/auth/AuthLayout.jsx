import Disclaimer from '../../components/Disclaimer.jsx';

export default function AuthLayout({ title, children }) {
  return (
    <div className="flex min-h-dvh flex-col bg-brand">
      <div className="px-6 pb-6 pt-12">
        <h1 className="text-3xl font-extrabold">Rapido-lite</h1>
        <p className="mt-1 text-sm">Book a bike ride in seconds</p>
      </div>
      <div className="flex-1 rounded-t-3xl bg-white px-6 py-8">
        <h2 className="mb-6 text-xl font-bold">{title}</h2>
        {children}
        <Disclaimer />
      </div>
    </div>
  );
}

export function Field({ label, error, ...inputProps }) {
  return (
    <div className="mb-4">
      <label className="mb-1 block text-sm font-medium">{label}</label>
      <input
        {...inputProps}
        className={`w-full rounded-lg border px-3 py-3 ${error ? 'border-danger' : 'border-gray-300'}`}
      />
      {error && <p className="mt-1 text-sm text-danger">{error}</p>}
    </div>
  );
}
