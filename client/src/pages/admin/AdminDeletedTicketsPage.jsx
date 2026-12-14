import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { StatusBadge, PriorityBadge } from '../../components/Badges.jsx';
import { useFlash } from '../../components/Flash.jsx';
import Modal from '../../components/Modal.jsx';
import Pagination from '../../components/Pagination.jsx';
import { formatDateTime } from '../../format.js';
import { useApi } from '../../useApi.js';

const PAGE_SIZE = 20;

/** 已刪除工單 (US8): soft-deleted tickets, who deleted them, and a restore button. */
export default function AdminDeletedTicketsPage() {
  const { show } = useFlash();
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get('page')) || 1);
  const [target, setTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const list = useApi(
    (signal) => api.get(`/admin/tickets/deleted?page=${page}&page_size=${PAGE_SIZE}`, { signal }),
    [page],
  );

  async function restore() {
    setBusy(true);
    setError(null);
    try {
      await api.post(`/admin/tickets/${target.id}/restore`);
      show(`已還原工單 #${target.id}`, 'success');
      setTarget(null);
      list.reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <div className="page-header">
        <h1>已刪除工單</h1>
      </div>
      <p className="muted">刪除是軟刪除：資料還在資料庫裡，只是所有清單都看不到。還原後狀態、處理者、留言和附件都和刪除前一樣。</p>

      {list.error && <p className="form-error">{list.error.message}</p>}
      {list.data && list.data.items.length === 0 && <p className="empty">目前沒有已刪除的工單</p>}
      {list.data && list.data.items.length > 0 && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">編號</th>
                <th scope="col">標題</th>
                <th scope="col">狀態</th>
                <th scope="col">優先度</th>
                <th scope="col">處理者</th>
                <th scope="col">刪除者</th>
                <th scope="col">刪除時間</th>
                <th scope="col">操作</th>
              </tr>
            </thead>
            <tbody>
              {list.data.items.map((t) => (
                <tr key={t.id}>
                  <td>#{t.id}</td>
                  <td>{t.title}</td>
                  <td>
                    <StatusBadge status={t.status} />
                  </td>
                  <td>
                    <PriorityBadge priority={t.priority} />
                  </td>
                  <td>{t.assignee?.display_name ?? <span className="muted">—</span>}</td>
                  <td>{t.deleted_by?.display_name ?? '—'}</td>
                  <td>{formatDateTime(t.deleted_at)}</td>
                  <td className="actions">
                    <button type="button" className="btn btn-small btn-primary" onClick={() => setTarget(t)}>
                      還原
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {list.data && (
        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          total={list.data.total}
          onChange={(p) => setParams(p > 1 ? { page: String(p) } : {})}
        />
      )}

      {target && (
        <Modal
          title="還原工單"
          onClose={() => !busy && setTarget(null)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setTarget(null)} disabled={busy}>
                取消
              </button>
              <button type="button" className="btn btn-primary" onClick={restore} disabled={busy}>
                {busy ? '還原中…' : '確定還原'}
              </button>
            </>
          }
        >
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <p>
            確定要還原工單 #{target.id}「{target.title}」嗎？還原後回報者和處理者會再看到這張工單。
          </p>
        </Modal>
      )}
    </section>
  );
}
