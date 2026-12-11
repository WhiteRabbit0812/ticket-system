import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useFlash } from '../components/Flash.jsx';
import TicketForm from '../components/TicketForm.jsx';
import { useApi } from '../useApi.js';

/** Reporter edits their own ticket (SPEC 5.3, 7). */
export default function EditTicketPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { show } = useFlash();
  const { data: ticket, error, loading } = useApi((signal) => api.get(`/tickets/${id}`, { signal }), [id]);

  if (loading && !ticket) return <p className="muted">載入中…</p>;
  if (error) return <p className="form-error">{error.status === 404 ? '找不到這張工單' : error.message}</p>;
  if (ticket.reporter.id !== user.id) return <p className="form-error">只能編輯自己建立的工單</p>;
  if (ticket.status === 'closed') return <p className="form-error">已關閉的工單不能編輯</p>;

  async function handleSubmit(values) {
    await api.patch(`/tickets/${ticket.id}`, values);
    show('已儲存變更', 'success');
    navigate(`/tickets/${ticket.id}`);
  }

  return (
    <section>
      <h1>
        編輯工單 #{ticket.id}
      </h1>
      <TicketForm
        initial={{ ...ticket, category_id: ticket.category.id }}
        currentCategory={ticket.category}
        currentAssignee={ticket.assignee}
        submitLabel="儲存"
        onSubmit={handleSubmit}
        onCancel={() => navigate(`/tickets/${ticket.id}`)}
      />
    </section>
  );
}
