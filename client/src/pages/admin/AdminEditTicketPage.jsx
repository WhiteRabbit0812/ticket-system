import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useFlash } from '../../components/Flash.jsx';
import TicketForm from '../../components/TicketForm.jsx';
import { useApi } from '../../useApi.js';

/**
 * 管理者全域編輯 (US3, T3.2): the shared ticket form with the original values plus a status field.
 * Status options keep 「未指派 ⇔ 沒有處理者」 (SPEC 5.1); the assignee itself changes only via 指派／改派.
 */
export default function AdminEditTicketPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { show } = useFlash();
  const { data: ticket, error, loading } = useApi((signal) => api.get(`/tickets/${id}`, { signal }), [id]);

  if (loading && !ticket) return <p className="muted">載入中…</p>;
  if (error) return <p className="form-error">{error.status === 404 ? '找不到這張工單' : error.message}</p>;

  const statusOptions = ticket.assignee ? ['assigned', 'in_progress', 'resolved', 'closed'] : ['unassigned'];

  async function handleSubmit(values) {
    await api.put(`/admin/tickets/${ticket.id}`, values);
    show('已儲存變更', 'success');
    navigate(`/tickets/${ticket.id}`);
  }

  return (
    <section>
      <h1>編輯工單 #{ticket.id}（管理者）</h1>
      <p className="muted">
        處理者：{ticket.assignee?.display_name ?? '未指派'}
        （如需變更請在工單管理或工單詳情使用「指派／改派」）
      </p>
      <TicketForm
        initial={{ ...ticket, category_id: ticket.category.id }}
        currentCategory={ticket.category}
        showAssignee={false}
        showStatus
        statusOptions={statusOptions}
        submitLabel="儲存"
        onSubmit={handleSubmit}
        onCancel={() => navigate(-1)}
      />
    </section>
  );
}
