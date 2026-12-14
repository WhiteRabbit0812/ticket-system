import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { formatDateTime } from '../../format.js';
import { PRIORITY_LABELS, STATUS_LABELS } from '../../labels.js';
import { useApi } from '../../useApi.js';

const STATUS_ORDER = ['unassigned', 'assigned', 'in_progress', 'resolved', 'closed'];
const PRIORITY_ORDER = ['high', 'medium', 'low'];

/** Link to 工單管理 already filtered to one status (「未指派」 uses its quick filter). */
const statusLink = (s) => (s === 'unassigned' ? '/admin/tickets?unassigned=true' : `/admin/tickets?status=${s}`);

/** 儀表板 (US7): what is open, who is busy, what changed — the admin's landing page. */
export default function AdminDashboardPage() {
  const dash = useApi((signal) => api.get('/admin/dashboard', { signal }), []);

  if (dash.error) return <p className="form-error">{dash.error.message}</p>;
  if (!dash.data) return <p className="page-loading">載入中…</p>;
  const d = dash.data;
  const maxCategory = Math.max(1, ...d.by_category.map((c) => c.total));
  const maxLoad = Math.max(1, ...d.workload.map((w) => w.open));
  const maxPriority = Math.max(1, ...PRIORITY_ORDER.map((p) => d.open_by_priority[p]));

  return (
    <section className="dashboard">
      <div className="page-header">
        <h1>儀表板</h1>
        <Link to="/admin/tickets" className="btn btn-primary">
          前往工單管理
        </Link>
      </div>

      <div className="stat-grid">
        <div className="stat-card stat-total">
          <span className="stat-label">未結工單</span>
          <span className="stat-value">{d.open}</span>
          <span className="stat-sub">全部 {d.total} 張</span>
        </div>
        {STATUS_ORDER.map((s) => (
          <Link key={s} to={statusLink(s)} className={`stat-card stat-${s}`}>
            <span className="stat-label">{STATUS_LABELS[s]}</span>
            <span className="stat-value">{d.by_status[s]}</span>
            <span className="stat-sub">查看清單 →</span>
          </Link>
        ))}
      </div>

      <div className="status-strip" role="img" aria-label={STATUS_ORDER.map((s) => `${STATUS_LABELS[s]} ${d.by_status[s]} 張`).join('，')}>
        {STATUS_ORDER.filter((s) => d.by_status[s] > 0).map((s) => (
          <span key={s} className={`strip-seg seg-${s}`} style={{ flexGrow: d.by_status[s] }} title={`${STATUS_LABELS[s]} ${d.by_status[s]}`} />
        ))}
      </div>

      <div className="dash-grid">
        <div className="card">
          <h2>處理者負載</h2>
          <p className="muted small">每位處理者手上的未結工單（已指派＋處理中），改派前先看誰比較空。</p>
          {d.workload.length === 0 && <p className="muted">還沒有處理者</p>}
          <ul className="bar-list">
            {d.workload.map((w) => (
              <li key={w.id}>
                <Link to={`/admin/tickets?assignee_id=${w.id}`} className="bar-name">
                  {w.display_name}
                  {!w.is_active && <span className="muted">（已停用）</span>}
                </Link>
                <span className="bar-track">
                  <span className="bar-fill fill-assigned" style={{ width: `${(w.assigned / maxLoad) * 100}%` }} />
                  <span className="bar-fill fill-in_progress" style={{ width: `${(w.in_progress / maxLoad) * 100}%` }} />
                </span>
                <span className="bar-num">{w.open}</span>
              </li>
            ))}
          </ul>
          <p className="legend">
            <span className="dot fill-assigned" />已指派 <span className="dot fill-in_progress" />處理中
          </p>
        </div>

        <div className="card">
          <h2>未結工單優先度</h2>
          <ul className="bar-list">
            {PRIORITY_ORDER.map((p) => (
              <li key={p}>
                <Link to={`/admin/tickets?priority=${p}`} className="bar-name">
                  {PRIORITY_LABELS[p]}
                </Link>
                <span className="bar-track">
                  <span className={`bar-fill fill-priority-${p}`} style={{ width: `${(d.open_by_priority[p] / maxPriority) * 100}%` }} />
                </span>
                <span className="bar-num">{d.open_by_priority[p]}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="card">
          <h2>分類統計</h2>
          <ul className="bar-list">
            {d.by_category.map((c) => (
              <li key={c.id}>
                <Link to={`/admin/tickets?category_id=${c.id}`} className="bar-name">
                  {c.name}
                  {!c.is_active && <span className="muted">（停用）</span>}
                </Link>
                <span className="bar-track">
                  <span className="bar-fill fill-open" style={{ width: `${(c.open / maxCategory) * 100}%` }} />
                  <span className="bar-fill fill-done" style={{ width: `${((c.total - c.open) / maxCategory) * 100}%` }} />
                </span>
                <span className="bar-num">
                  {c.open}/{c.total}
                </span>
              </li>
            ))}
          </ul>
          <p className="legend">
            <span className="dot fill-open" />未結 <span className="dot fill-done" />已解決／已關閉
          </p>
        </div>

        <div className="card">
          <h2>最近改派</h2>
          {d.recent_reassigns.length === 0 ? (
            <p className="muted">還沒有改派紀錄</p>
          ) : (
            <ul className="activity">
              {d.recent_reassigns.map((r) => (
                <li key={r.id}>
                  <Link to={`/tickets/${r.ticket.id}`}>
                    #{r.ticket.id} {r.ticket.title}
                  </Link>
                  <span>
                    {r.from} → {r.to}：{r.reason}
                  </span>
                  <span className="muted small">{formatDateTime(r.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="small">
            <Link to="/admin/tickets/deleted">已刪除工單（{d.deleted_count}）</Link>
          </p>
        </div>
      </div>
    </section>
  );
}
