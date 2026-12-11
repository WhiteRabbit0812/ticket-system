import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { PriorityBadge, StatusBadge } from '../components/Badges.jsx';
import { useFlash } from '../components/Flash.jsx';
import { formatBytes, formatDateTime } from '../format.js';
import { ROLE_LABELS, STATUS_LABELS } from '../labels.js';
import { useApi } from '../useApi.js';

// Assignee's next step for each status (SPEC 5.1, D4).
const ASSIGNEE_ACTIONS = {
  assigned: { to: 'in_progress', label: '開始處理' },
  in_progress: { to: 'resolved', label: '完成修復' },
  resolved: { to: 'closed', label: '關閉' },
};

/**
 * Ticket detail (SPEC 7): info, attachments, status buttons, reassign history (T2.3), comments.
 * `adminActions(ticket, reload)` lets the admin pages add their buttons (stage 2).
 */
export default function TicketDetailPage({ adminActions }) {
  const { id } = useParams();
  const { user } = useAuth();
  const { show } = useFlash();
  const { data: ticket, error, loading, reload } = useApi((signal) => api.get(`/tickets/${id}`, { signal }), [id]);
  const [busy, setBusy] = useState(false);

  if (loading && !ticket) return <p className="muted">載入中…</p>;
  if (error) {
    return (
      <section>
        <h1>{error.status === 404 ? '找不到這張工單' : error.status === 403 ? '權限不足' : '無法載入工單'}</h1>
        <p className="muted">
          {error.status === 404
            ? '這張工單不存在或已被刪除。'
            : error.status === 403
              ? '你沒有權限查看這張工單。'
              : error.message}
        </p>
      </section>
    );
  }

  const isOwnReporter = user.role === 'reporter' && ticket.reporter.id === user.id;
  const isOwnAssignee = user.role === 'assignee' && ticket.assignee?.id === user.id;
  let statusAction = null;
  if (isOwnAssignee) statusAction = ASSIGNEE_ACTIONS[ticket.status] ?? null;
  else if (user.role === 'admin' && ticket.status === 'resolved') statusAction = ASSIGNEE_ACTIONS.resolved;

  async function changeStatus(to) {
    setBusy(true);
    try {
      await api.patch(`/tickets/${ticket.id}/status`, { status: to });
      show(`狀態已更新為「${STATUS_LABELS[to]}」`, 'success');
      reload();
    } catch (err) {
      if (err.status !== 401 && err.status !== 403) show(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function download(attachment) {
    try {
      const res = await api.raw(`/tickets/${ticket.id}/attachments/${attachment.id}`);
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = attachment.original_name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      if (err.status !== 401 && err.status !== 403) show(err.message);
    }
  }

  return (
    <article className="ticket-detail">
      <div className="page-header">
        <h1>
          #{ticket.id} {ticket.title}
        </h1>
        <div className="actions">
          {statusAction && (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => changeStatus(statusAction.to)}>
              {statusAction.label}
            </button>
          )}
          {isOwnReporter && ticket.status !== 'closed' && (
            <Link className="btn" to={`/tickets/${ticket.id}/edit`}>
              編輯
            </Link>
          )}
          {user.role === 'admin' && adminActions?.(ticket, reload)}
        </div>
      </div>

      <dl className="meta card">
        <div>
          <dt>狀態</dt>
          <dd>
            <StatusBadge status={ticket.status} />
          </dd>
        </div>
        <div>
          <dt>緊急程度</dt>
          <dd>
            <PriorityBadge priority={ticket.priority} />
          </dd>
        </div>
        <div>
          <dt>分類</dt>
          <dd>{ticket.category.name}</dd>
        </div>
        <div>
          <dt>回報者</dt>
          <dd>{ticket.reporter.display_name}</dd>
        </div>
        <div>
          <dt>處理者</dt>
          <dd>{ticket.assignee?.display_name ?? <span className="muted">未指派</span>}</dd>
        </div>
        <div>
          <dt>建立時間</dt>
          <dd>{formatDateTime(ticket.created_at)}</dd>
        </div>
        <div>
          <dt>更新時間</dt>
          <dd>{formatDateTime(ticket.updated_at)}</dd>
        </div>
      </dl>

      <section className="card">
        <h2>問題描述</h2>
        <p className="pre-wrap">{ticket.description}</p>
      </section>

      <section className="card">
        <h2>附件</h2>
        {ticket.attachments.length === 0 ? (
          <p className="muted">沒有附件</p>
        ) : (
          <ul className="file-list">
            {ticket.attachments.map((a) => (
              <li key={a.id}>
                <button type="button" className="link-button" onClick={() => download(a)}>
                  {a.original_name}
                </button>{' '}
                <span className="muted">（{formatBytes(a.size_bytes)}）</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>改派紀錄</h2>
        {ticket.reassign_logs.length === 0 ? (
          <p className="muted">沒有改派紀錄</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">時間</th>
                  <th scope="col">處理者變更</th>
                  <th scope="col">原因</th>
                  <th scope="col">操作者</th>
                </tr>
              </thead>
              <tbody>
                {ticket.reassign_logs.map((log) => (
                  <tr key={log.id}>
                    <td>{formatDateTime(log.created_at)}</td>
                    <td>
                      {log.from_assignee.display_name} → {log.to_assignee.display_name}
                    </td>
                    <td>{log.reason}</td>
                    <td>{log.operated_by.display_name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Comments ticket={ticket} onAdded={reload} />
    </article>
  );
}

function Comments({ ticket, onAdded }) {
  const { show } = useFlash();
  const [content, setContent] = useState('');
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    const text = content.trim();
    if (!text) return setError('請輸入留言內容');
    if (text.length > 2000) return setError('留言最多 2000 字');
    setSending(true);
    setError(null);
    try {
      await api.post(`/tickets/${ticket.id}/comments`, { content: text });
      setContent('');
      show('已送出留言', 'success');
      onAdded();
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="card">
      <h2>留言／處理紀錄</h2>
      {ticket.comments.length === 0 ? (
        <p className="muted">還沒有留言</p>
      ) : (
        <ol className="comments">
          {ticket.comments.map((c) => (
            <li key={c.id}>
              <div className="comment-meta">
                <strong>{c.author.display_name}</strong>
                <span className="muted">
                  （{ROLE_LABELS[c.author.role]}） {formatDateTime(c.created_at)}
                </span>
              </div>
              <p className="pre-wrap">{c.content}</p>
            </li>
          ))}
        </ol>
      )}
      <form onSubmit={handleSubmit} noValidate>
        <label className="field">
          <span>新增留言</span>
          <textarea
            rows={3}
            value={content}
            maxLength={2000}
            onChange={(e) => setContent(e.target.value)}
            aria-invalid={Boolean(error)}
          />
          <span className="hint">{content.length} / 2000</span>
          {error && <span className="field-error">{error}</span>}
        </label>
        <button type="submit" className="btn btn-primary" disabled={sending}>
          {sending ? '送出中…' : '送出留言'}
        </button>
      </form>
    </section>
  );
}
