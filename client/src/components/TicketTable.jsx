import { Link } from 'react-router-dom';
import { formatDateTime } from '../format.js';
import { PriorityBadge, StatusBadge } from './Badges.jsx';

/**
 * Ticket list table. `columns` picks which optional columns to show;
 * `actions(ticket)` renders an extra cell (admin buttons in stage 2).
 */
export default function TicketTable({ items, columns = ['assignee'], actions, emptyText = '目前沒有工單' }) {
  if (items.length === 0) return <p className="empty">{emptyText}</p>;
  const show = (c) => columns.includes(c);

  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th scope="col">編號</th>
            <th scope="col">標題</th>
            <th scope="col">狀態</th>
            <th scope="col">緊急程度</th>
            {show('category') && <th scope="col">分類</th>}
            {show('reporter') && <th scope="col">回報者</th>}
            {show('assignee') && <th scope="col">處理者</th>}
            <th scope="col">更新時間</th>
            {actions && <th scope="col">操作</th>}
          </tr>
        </thead>
        <tbody>
          {items.map((t) => (
            <tr key={t.id}>
              <td>#{t.id}</td>
              <td>
                <Link to={`/tickets/${t.id}`}>{t.title}</Link>
              </td>
              <td>
                <StatusBadge status={t.status} />
              </td>
              <td>
                <PriorityBadge priority={t.priority} />
              </td>
              {show('category') && <td>{t.category.name}</td>}
              {show('reporter') && <td>{t.reporter.display_name}</td>}
              {show('assignee') && <td>{t.assignee?.display_name ?? <span className="muted">未指派</span>}</td>}
              <td>{formatDateTime(t.updated_at)}</td>
              {actions && <td className="actions">{actions(t)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
