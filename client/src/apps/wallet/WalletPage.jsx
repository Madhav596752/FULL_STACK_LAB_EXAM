import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { api, getErrorMessage } from '../../api/client.js';
import { useAuthStore } from '../../store/authStore.js';
import { formatRupees } from '../../utils/format.js';
import TopBar from '../../components/TopBar.jsx';
import Disclaimer from '../../components/Disclaimer.jsx';

const QUICK_AMOUNTS_RS = [100, 250, 500];

const TX_LABELS = {
  TOPUP: 'Wallet top-up',
  RIDE_PAYMENT: 'Ride payment',
  CAPTAIN_EARNING: 'Ride earning',
  PLATFORM_FEE: 'Platform fee',
  CANCEL_FEE: 'Cancellation fee',
  REFUND: 'Ride refund',
};

export default function WalletPage() {
  const role = useAuthStore((state) => state.user?.role);
  const [wallet, setWallet] = useState(null);
  const [ledger, setLedger] = useState({ items: [], totalPages: 1 });
  const [page, setPage] = useState(1);
  const [amountRupees, setAmountRupees] = useState('200');
  const [loading, setLoading] = useState(true);
  const [toppingUp, setToppingUp] = useState(false);
  const [error, setError] = useState('');

  const loadWalletAndLedger = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [walletRes, txRes] = await Promise.all([
        api.get('/wallet'),
        api.get('/transactions', { params: { page, limit: 15, sort: '-createdAt' } }),
      ]);
      setWallet(walletRes.data.data);
      setLedger(txRes.data.data);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    loadWalletAndLedger();
  }, [loadWalletAndLedger]);

  async function handleTopUp(event) {
    event.preventDefault();
    const amountPaise = Math.round(Number(amountRupees) * 100);
    if (!Number.isInteger(amountPaise) || amountPaise < 100 || amountPaise > 1000000) {
      toast.error('Enter an amount between ₹1 and ₹10,000');
      return;
    }
    setToppingUp(true);
    try {
      const { data } = await api.post('/wallet/topup', { amountPaise });
      toast.success(`Added ${formatRupees(amountPaise)} to wallet`);
      setWallet((current) => ({ ...current, walletPaise: data.data.walletPaise }));
      if (page === 1) await loadWalletAndLedger();
      else setPage(1);
    } catch (requestError) {
      toast.error(getErrorMessage(requestError));
    } finally {
      setToppingUp(false);
    }
  }

  return (
    <div className="min-h-dvh bg-gray-50">
      <TopBar title="Wallet & ledger" />
      <main className="mx-auto max-w-3xl space-y-4 p-4">
        {loading ? (
          <p className="animate-pulse rounded-xl bg-white p-8 text-center text-gray-500">
            Loading wallet…
          </p>
        ) : error ? (
          <div className="rounded-xl bg-white p-6 text-center">
            <p className="mb-3 text-danger">{error}</p>
            <button
              onClick={loadWalletAndLedger}
              className="rounded-xl bg-brand px-4 py-2 font-semibold"
            >
              Try again
            </button>
          </div>
        ) : (
          <>
            <section className="rounded-xl bg-ink p-5 text-white shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-300">
                Available balance
              </p>
              <p className="mt-1 text-3xl font-extrabold text-brand">
                {formatRupees(wallet?.walletPaise ?? 0)}
              </p>
              {wallet?.cashDueFlag && (
                <p className="mt-2 rounded-lg bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-200">
                  Cash due flag active from an earlier low-balance ride.
                </p>
              )}
            </section>

            {role === 'RIDER' && (
              <section className="rounded-xl bg-white p-4 shadow-sm">
                <h2 className="mb-2 text-base font-bold text-ink">Demo top-up</h2>
                <div className="mb-3 flex flex-wrap gap-2">
                  {QUICK_AMOUNTS_RS.map((rs) => (
                    <button
                      key={rs}
                      type="button"
                      onClick={() => setAmountRupees(String(rs))}
                      className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-semibold hover:bg-gray-50"
                    >
                      +₹{rs}
                    </button>
                  ))}
                </div>
                <form onSubmit={handleTopUp} className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="number"
                    min="1"
                    max="10000"
                    step="1"
                    required
                    value={amountRupees}
                    onChange={(event) => setAmountRupees(event.target.value)}
                    placeholder="Amount in ₹"
                    className="flex-1 rounded-xl border border-gray-300 px-3 py-3 text-base font-semibold"
                  />
                  <button
                    type="submit"
                    disabled={toppingUp}
                    className="rounded-xl bg-brand px-6 py-3 font-bold text-ink disabled:opacity-50"
                  >
                    {toppingUp ? 'Adding…' : 'Add money'}
                  </button>
                </form>
              </section>
            )}

            <section className="rounded-xl bg-white p-4 shadow-sm">
              <h2 className="mb-3 text-base font-bold text-ink">Transaction ledger</h2>
              {ledger.items.length === 0 ? (
                <p className="py-6 text-center text-sm text-gray-500">No transactions yet.</p>
              ) : (
                <>
                  <ul className="divide-y">
                    {ledger.items.map((tx) => {
                      const isCredit = tx.direction === 'CREDIT';
                      return (
                        <li
                          key={tx._id}
                          className="flex items-center justify-between gap-3 py-3 text-sm"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-ink">
                              {TX_LABELS[tx.type] || tx.type}
                            </p>
                            <p className="text-xs text-gray-500">
                              {new Date(tx.createdAt).toLocaleString()}
                              {tx.rideId ? ` · Ride ${tx.rideId.slice(-6)}` : ''}
                            </p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p
                              className={`font-bold ${
                                isCredit ? 'text-success' : 'text-danger'
                              }`}
                            >
                              {isCredit ? '+' : '−'}
                              {formatRupees(tx.amount)}
                            </p>
                            <p className="text-xs text-gray-500">
                              Bal: {formatRupees(tx.balanceAfter)}
                            </p>
                          </div>
                        </li>
                      );
                    })}
                  </ul>

                  {ledger.totalPages > 1 && (
                    <div className="mt-4 flex items-center justify-between text-sm">
                      <button
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        disabled={page <= 1}
                        className="rounded-lg border px-3 py-2 font-semibold disabled:opacity-40"
                      >
                        Previous
                      </button>
                      <span className="text-gray-600">
                        Page {page} of {ledger.totalPages}
                      </span>
                      <button
                        onClick={() => setPage((p) => Math.min(ledger.totalPages, p + 1))}
                        disabled={page >= ledger.totalPages}
                        className="rounded-lg border px-3 py-2 font-semibold disabled:opacity-40"
                      >
                        Next
                      </button>
                    </div>
                  )}
                </>
              )}
            </section>
          </>
        )}
        <Disclaimer />
      </main>
    </div>
  );
}
