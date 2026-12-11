import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api/client.js';
import Pagination from '../components/Pagination.jsx';
import TicketTable from '../components/TicketTable.jsx';
import { useApi } from '../useApi.js';

const PAGE_SIZE = 20;

export default function ReportedTicketsPage() {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get('page')) || 1);
  const { data, error, loading } = useApi(
    (signal) => api.get(`/tickets/reported?page=${page}&page_size=${PAGE_SIZE}`, { signal }),
    [page],
  );

  return (
    <section>
      <div className="page-header">
        <h1>我建立的工單</h1>
        <Link to="/tickets/new" className="btn btn-primary">
          建立工單
        </Link>
      </div>
      {error && <p className="form-error">{error.message}</p>}
      {loading && !data && <p className="muted">載入中…</p>}
      {data && (
        <>
          <TicketTable items={data.items} columns={['category', 'assignee']} emptyText="你還沒有建立任何工單" />
          <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onChange={(p) => setParams({ page: p })} />
        </>
      )}
    </section>
  );
}
