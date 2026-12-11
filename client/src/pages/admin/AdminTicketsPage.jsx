import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { AdminDialogs, canAssign, useAdminDialogs } from '../../components/AdminTicketDialogs.jsx';
import Pagination from '../../components/Pagination.jsx';
import TicketTable from '../../components/TicketTable.jsx';
import { PRIORITY_LABELS, STATUS_LABELS } from '../../labels.js';
import { useApi } from '../../useApi.js';

const PAGE_SIZE = 20;
const FILTER_KEYS = ['status', 'priority', 'category_id', 'assignee_id', 'q', 'unassigned'];

/** 工單管理 (T1.2): filters, 「未指派」 quick filter with count, paging, per-row admin actions. */
export default function AdminTicketsPage() {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get('page')) || 1);
  const filters = Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) ?? '']));
  const [keyword, setKeyword] = useState(filters.q);
  const dialogs = useAdminDialogs();

  const tickets = useApi((signal) => {
    const qs = new URLSearchParams({ page, page_size: PAGE_SIZE });
    for (const k of FILTER_KEYS) if (filters[k]) qs.set(k, filters[k]);
    return api.get(`/admin/tickets?${qs}`, { signal });
  }, [params.toString()]);
  const categories = useApi((signal) => api.get('/admin/categories', { signal }), []);
  const assignees = useApi((signal) => api.get('/assignees', { signal }), []);

  function update(changes) {
    const next = { ...filters, ...changes };
    const qs = {};
    for (const k of FILTER_KEYS) if (next[k]) qs[k] = next[k];
    if (changes.page && changes.page > 1) qs.page = changes.page;
    setParams(qs);
  }

  const onlyUnassigned = filters.unassigned === 'true';
  const unassignedCount = tickets.data?.unassigned_count;

  return (
    <section>
      <div className="page-header">
        <h1>工單管理</h1>
      </div>

      <div className="filter-bar">
        <button
          type="button"
          className={`chip ${onlyUnassigned ? 'chip-active' : ''}`}
          aria-pressed={onlyUnassigned}
          onClick={() => update({ unassigned: onlyUnassigned ? '' : 'true', status: '' })}
        >
          未指派{unassignedCount !== undefined && `（${unassignedCount}）`}
        </button>

        <label className="inline-field">
          <span>狀態</span>
          <select
            value={filters.status}
            disabled={onlyUnassigned}
            onChange={(e) => update({ status: e.target.value, unassigned: '' })}
          >
            <option value="">全部</option>
            {Object.entries(STATUS_LABELS).map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
        </label>

        <label className="inline-field">
          <span>緊急程度</span>
          <select value={filters.priority} onChange={(e) => update({ priority: e.target.value })}>
            <option value="">全部</option>
            {Object.entries(PRIORITY_LABELS).map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
        </label>

        <label className="inline-field">
          <span>分類</span>
          <select value={filters.category_id} onChange={(e) => update({ category_id: e.target.value })}>
            <option value="">全部</option>
            {(categories.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {!c.is_active && '（已停用）'}
              </option>
            ))}
          </select>
        </label>

        <label className="inline-field">
          <span>處理者</span>
          <select value={filters.assignee_id} onChange={(e) => update({ assignee_id: e.target.value })}>
            <option value="">全部</option>
            {(assignees.data ?? []).map((a) => (
              <option key={a.id} value={a.id}>
                {a.display_name}
              </option>
            ))}
          </select>
        </label>

        <form
          className="search-form"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            update({ q: keyword.trim() });
          }}
        >
          <input
            type="search"
            placeholder="搜尋標題或描述"
            aria-label="關鍵字"
            value={keyword}
            maxLength={100}
            onChange={(e) => setKeyword(e.target.value)}
          />
          <button type="submit" className="btn">
            搜尋
          </button>
        </form>

        {FILTER_KEYS.some((k) => filters[k]) && (
          <button
            type="button"
            className="btn btn-link"
            onClick={() => {
              setKeyword('');
              setParams({});
            }}
          >
            清除篩選
          </button>
        )}
      </div>

      {tickets.error && <p className="form-error">{tickets.error.message}</p>}
      {tickets.loading && !tickets.data && <p className="muted">載入中…</p>}
      {tickets.data && (
        <>
          <TicketTable
            items={tickets.data.items}
            columns={['category', 'reporter', 'assignee']}
            emptyText="沒有符合條件的工單"
            actions={(t) => (
              <>
                {canAssign(t) && (
                  <button type="button" className="btn btn-small" onClick={() => dialogs.openAssign(t)}>
                    {t.assignee ? '改派' : '指派'}
                  </button>
                )}
                <Link className="btn btn-small" to={`/admin/tickets/${t.id}/edit`}>
                  編輯
                </Link>
                <button type="button" className="btn btn-small btn-danger-outline" onClick={() => dialogs.openDelete(t)}>
                  刪除
                </button>
              </>
            )}
          />
          <Pagination page={page} pageSize={PAGE_SIZE} total={tickets.data.total} onChange={(p) => update({ page: p })} />
        </>
      )}

      <AdminDialogs state={dialogs} onAssigned={tickets.reload} onDeleted={tickets.reload} />
    </section>
  );
}
