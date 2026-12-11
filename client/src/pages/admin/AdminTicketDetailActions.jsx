import { Link, useNavigate } from 'react-router-dom';
import { AdminDialogs, canAssign, useAdminDialogs } from '../../components/AdminTicketDialogs.jsx';
import TicketDetailPage from '../TicketDetailPage.jsx';

/** Ticket detail with the admin buttons (指派／改派, 編輯, 刪除) for admins. */
export default function TicketDetailWithAdminActions() {
  const navigate = useNavigate();
  const dialogs = useAdminDialogs();

  return (
    <TicketDetailPage
      adminActions={(ticket, reload) => (
        <>
          {canAssign(ticket) && (
            <button type="button" className="btn" onClick={() => dialogs.openAssign(ticket)}>
              {ticket.assignee ? '改派' : '指派'}
            </button>
          )}
          <Link className="btn" to={`/admin/tickets/${ticket.id}/edit`}>
            編輯
          </Link>
          <button type="button" className="btn btn-danger-outline" onClick={() => dialogs.openDelete(ticket)}>
            刪除
          </button>
          <AdminDialogs state={dialogs} onAssigned={reload} onDeleted={() => navigate('/admin/tickets')} />
        </>
      )}
    />
  );
}
