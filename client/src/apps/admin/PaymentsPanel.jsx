import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { api, getErrorMessage } from '../../api/client.js';
import { formatRupees } from '../../utils/format.js';

const TYPES = [
  ['All transactions', ''],
  ['Ride payments', 'RIDE_PAYMENT'],
  ['Captain earnings', 'CAPTAIN_EARNING'],
  ['Platform fees', 'PLATFORM_FEE'],
  ['Wallet refunds', 'REFUND'],
  ['Wallet top-ups', 'TOPUP'],
];

export default function PaymentsPanel() {
  const [type, setType] = useState('');
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refundingRide, setRefundingRide] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/admin/transactions', {
        params: { type: type || undefined, page: 1, limit: 100 },
      });
      setTransactions(data.data.items);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [type]);

  useEffect(() => {
    load();
  }, [load]);

  async function refund(rideId) {
    if (
      !window.confirm(
        'Issue a full demo-wallet refund? This reverses the rider charge, captain earning, and platform fee. No external payment gateway is involved.',
      )
    ) {
      return;
    }
    setRefundingRide(rideId);
    try {
      const { data } = await api.post(`/admin/rides/${rideId}/refund`);
      toast.success(`Wallet refund issued: ${formatRupees(data.data.refundAmount)}`);
      await load();
    } catch (requestError) {
      toast.error(getErrorMessage(requestError));
    } finally {
      setRefundingRide('');
    }
  }

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Payments and ledger</h2>
          <p className="text-sm text-gray-600">
            Demo wallet ledger only; no card, UPI, cash, or bank payment is processed.
          </p>
        </div>
        <select
          value={type}
          onChange={(event) => setType(event.target.value)}
          className="rounded-lg border border-gray-300 bg-white p-2 text-sm"
        >
          {TYPES.map(([label, value]) => (
            <option key={value || 'all'} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>

      {error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-danger">{error}</p>}
      {loading ? (
        <p className="animate-pulse py-8 text-center text-gray-500">Loading ledger…</p>
      ) : transactions.length === 0 ? (
        <p className="rounded-xl bg-white py-8 text-center text-gray-500">No transactions found.</p>
      ) : (
        <ul className="space-y-2">
          {transactions.map((transaction) => (
            <li
              key={transaction.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-4 shadow-sm"
            >
              <div>
                <p className="font-semibold">
                  {transaction.type.replaceAll('_', ' ')} · {transaction.direction}
                </p>
                <p className="text-sm text-gray-600">
                  {transaction.user?.name || 'Account'} · {transaction.user?.role || ''}
                </p>
                <p className="text-xs text-gray-500">
                  {new Date(transaction.createdAt).toLocaleString()}
                  {transaction.rideId ? ` · Ride ${transaction.rideId}` : ''}
                </p>
                <p className="text-xs text-gray-500">
                  Balance after: {formatRupees(transaction.balanceAfter)}
                </p>
              </div>
              <div className="text-right">
                <p className="font-bold">{formatRupees(transaction.amount)}</p>
                {transaction.canRefund && (
                  <button
                    onClick={() => refund(transaction.rideId)}
                    disabled={refundingRide === transaction.rideId}
                    className="mt-2 rounded-lg bg-danger px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {refundingRide === transaction.rideId ? 'Refunding…' : 'Refund wallet ride'}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
