import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { api, getErrorMessage } from '../../api/client.js';

const FILTERS = [
  { label: 'Pending', value: 'false' },
  { label: 'Approved', value: 'true' },
  { label: 'All', value: undefined },
];
const PAGE_SIZE = 5;

export default function CaptainsPanel() {
  const [filter, setFilter] = useState(FILTERS[0]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [captains, setCaptains] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: PAGE_SIZE };
      if (filter.value !== undefined) params.approved = filter.value;
      const { data } = await api.get('/admin/captains', { params });
      setCaptains(data.data.items);
      setTotal(data.data.total);
      const nextTotalPages = data.data.totalPages || 1;
      setTotalPages(nextTotalPages);
      setPage((currentPage) => Math.min(currentPage, nextTotalPages));
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [filter, page]);

  useEffect(() => {
    load();
  }, [load]);

  async function setApproval(captain, approved) {
    if (
      !approved &&
      !window.confirm(`Block captain ${captain.name}? They will be taken offline.`)
    ) {
      return;
    }
    setBusyId(captain.id);
    try {
      await api.patch(`/admin/captains/${captain.id}`, { approved });
      toast.success(approved ? 'Captain approved' : 'Captain blocked');
      await load();
    } catch (requestError) {
      toast.error(getErrorMessage(requestError));
    } finally {
      setBusyId('');
    }
  }

  return (
    <section>
      <h2 className="mb-3 text-lg font-bold">Captain applications</h2>
      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((item) => (
          <button
            key={item.label}
            onClick={() => {
              setFilter(item);
              setPage(1);
            }}
            className={`rounded-full border px-4 py-2 text-sm font-semibold ${
              filter.label === item.label ? 'border-ink bg-brand' : 'border-gray-300 bg-white'
            }`}
          >
            {item.label}
          </button>
        ))}
        <button onClick={load} className="ml-auto rounded-lg border bg-white px-3 py-2 text-sm">
          Refresh
        </button>
      </div>

      {loading && <p className="animate-pulse py-8 text-center text-gray-500">Loading…</p>}
      {error && (
        <div className="py-8 text-center">
          <p className="mb-3 text-danger">{error}</p>
          <button onClick={load} className="rounded-lg bg-brand px-4 py-2 font-semibold">
            Try again
          </button>
        </div>
      )}
      {!loading && !error && captains.length === 0 && (
        <p className="py-8 text-center text-gray-500">No captain applications in this view.</p>
      )}

      <ul className="space-y-3">
        {!loading &&
          captains.map((captain) => (
            <li key={captain.id} className="rounded-xl bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">{captain.name}</p>
                  <p className="text-sm text-gray-600">{captain.email}</p>
                  <p className="text-sm">{captain.phone}</p>
                  <p className="text-sm">
                    {captain.vehicle.number} · {captain.vehicle.model} · {captain.vehicle.colour}
                  </p>
                  <p className="mt-1 text-xs font-semibold">
                    {captain.approved ? 'Approved' : 'Pending'} · {captain.status}
                  </p>
                  {captain.docs?.map((document) => (
                    <p
                      className="mt-1 text-xs text-gray-500"
                      key={`${document.kind}-${document.fileName}`}
                    >
                      {document.kind}: {document.fileName}
                      {Number.isFinite(document.sizeBytes) &&
                        ` (${Math.ceil(document.sizeBytes / 1024)} KB)`}
                    </p>
                  ))}
                </div>
                <button
                  onClick={() => setApproval(captain, !captain.approved)}
                  disabled={busyId === captain.id}
                  className={`rounded-lg px-3 py-2 text-sm font-semibold text-white disabled:opacity-50 ${
                    captain.approved ? 'bg-danger' : 'bg-success'
                  }`}
                >
                  {busyId === captain.id
                    ? 'Saving…'
                    : captain.approved
                      ? 'Block captain'
                      : 'Approve captain'}
                </button>
              </div>
            </li>
          ))}
      </ul>

      {!loading && !error && total > 0 && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-gray-600">
            Showing {Math.min((page - 1) * PAGE_SIZE + 1, total)}–
            {Math.min(page * PAGE_SIZE, total)} of {total}
          </p>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage((currentPage) => Math.max(1, currentPage - 1))}
              disabled={page <= 1}
              className="rounded-lg border bg-white px-3 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
            >
              Previous
            </button>
            <span className="px-2 text-sm font-semibold">
              Page {page} of {totalPages}
            </span>
            <button
              onClick={() => setPage((currentPage) => Math.min(totalPages, currentPage + 1))}
              disabled={page >= totalPages}
              className="rounded-lg border bg-white px-3 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
