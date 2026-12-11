import { useSearchParams } from 'react-router-dom';
import { api } from '../api/client.js';
import Pagination from '../components/Pagination.jsx';
import TicketTable from '../components/TicketTable.jsx';
import { STATUS_LABELS } from '../labels.js';
import { useApi } from '../useApi.js';

const PAGE_SIZE = 20;
const FILTERS = ['assigned', 'in_progress', 'resolved', 'closed'];

export default function AssignedTicketsPage() {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get('page')) || 1);
  const status = FILTERS.includes(params.get('status')) ? params.get('status') : '';

  const { data, error, loading } = useApi((signal) => {
    const qs = new URLSearchParams({ page, page_size: PAGE_SIZE });
    if (status) qs.set('status', status);
    return api.get(`/tickets/assigned?${qs}`, { signal });
  }, [page, status]);

  function update(next) {
    const merged = { status, page, ...next };
    const qs = {};
    if (merged.status) qs.status = merged.status;
    if (merged.page > 1) qs.page = merged.page;
    setParams(qs);
  }

  return (
    <section>
      <h1>指派給我的工單</h1>
      <div className="filter-bar" role="group" aria-label="依狀態篩選">
        <button type="button" className={`chip ${status === '' ? 'chip-active' : ''}`} onClick={() => update({ status: '', page: 1 })}>
          全部
        </button>
        {FILTERS.map((s) => (
          <button
            key={s}
            type="button"
            className={`chip ${status === s ? 'chip-active' : ''}`}
            aria-pressed={status === s}
            onClick={() => update({ status: s, page: 1 })}
          >
            {STATUS_LABELS[s]}
          </button>
        ))}
      </div>
      {error && <p className="form-error">{error.message}</p>}
      {loading && !data && <p className="muted">載入中…</p>}
      {data && (
        <>
          <TicketTable items={data.items} columns={['category', 'reporter']} emptyText="沒有符合的工單" />
          <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onChange={(p) => update({ page: p })} />
        </>
      )}
    </section>
  );
}
