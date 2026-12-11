import { useCallback, useState } from 'react';
import { api } from '../api/client.js';
import { assigneeLabel } from '../format.js';
import { useApi } from '../useApi.js';
import { useFlash } from './Flash.jsx';
import Modal from './Modal.jsx';

/**
 * 指派／改派 dialog (T2.2, D2). With an existing assignee it becomes 改派 and
 * 「改派原因」 is required (T2.3). The server checks everything again (SPEC 5.2).
 */
export function AssignDialog({ ticket, onClose, onDone }) {
  const { show } = useFlash();
  const isReassign = Boolean(ticket.assignee);
  const assignees = useApi((signal) => api.get('/assignees', { signal }), []);
  const [assigneeId, setAssigneeId] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);

  const options = (assignees.data ?? []).filter((a) => a.id !== ticket.assignee?.id);

  async function handleSubmit(e) {
    e.preventDefault();
    const found = {};
    if (!assigneeId) found.assignee_id = '請選擇處理者';
    if (isReassign && !reason.trim()) found.reason = '請填寫改派原因';
    else if (reason.trim().length > 255) found.reason = '改派原因最多 255 字';
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length) return;

    setSaving(true);
    try {
      await api.patch(`/admin/tickets/${ticket.id}/assignee`, {
        assignee_id: Number(assigneeId),
        ...(isReassign ? { reason: reason.trim() } : {}),
      });
      show(isReassign ? '改派成功' : '指派成功', 'success');
      onDone();
    } catch (err) {
      setErrors(err.fields ?? {});
      setFormError(err.message);
      setSaving(false);
    }
  }

  return (
    <Modal
      title={`${isReassign ? '改派' : '指派'}工單 #${ticket.id}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={saving}>
            取消
          </button>
          <button type="submit" form="assign-form" className="btn btn-primary" disabled={saving}>
            {saving ? '處理中…' : '確認'}
          </button>
        </>
      }
    >
      <form id="assign-form" onSubmit={handleSubmit} noValidate>
        <p className="muted">{ticket.title}</p>
        {formError && (
          <p className="form-error" role="alert">
            {formError}
          </p>
        )}
        {isReassign && (
          <p>
            目前處理者：<strong>{ticket.assignee.display_name}</strong>
          </p>
        )}
        <label className="field">
          <span>{isReassign ? '新處理者' : '處理者'}</span>
          <select
            value={assigneeId}
            onChange={(e) => setAssigneeId(e.target.value)}
            disabled={assignees.loading}
            aria-invalid={Boolean(errors.assignee_id)}
          >
            <option value="">{assignees.loading ? '載入中…' : '請選擇處理者'}</option>
            {options.map((a) => (
              <option key={a.id} value={a.id}>
                {assigneeLabel(a)}
              </option>
            ))}
          </select>
          <span className="hint">括號內是目前未結的工單數。</span>
          {errors.assignee_id && <span className="field-error">{errors.assignee_id}</span>}
        </label>
        {isReassign && (
          <label className="field">
            <span>改派原因（必填）</span>
            <textarea
              rows={3}
              maxLength={255}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              aria-invalid={Boolean(errors.reason)}
              aria-required="true"
            />
            {errors.reason && <span className="field-error">{errors.reason}</span>}
          </label>
        )}
      </form>
    </Modal>
  );
}

/** Delete confirmation (T4.2, AC4.1): 取消 does nothing; only 確定刪除 calls the API. */
export function DeleteDialog({ ticket, onClose, onDone }) {
  const { show } = useFlash();
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState(null);

  async function handleDelete() {
    setDeleting(true);
    try {
      await api.delete(`/admin/tickets/${ticket.id}`);
      show(`已刪除工單 #${ticket.id}`, 'success');
      onDone();
    } catch (err) {
      setError(err.message);
      setDeleting(false);
    }
  }

  return (
    <Modal
      title="刪除工單"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={deleting}>
            取消
          </button>
          <button type="button" className="btn btn-danger" onClick={handleDelete} disabled={deleting}>
            {deleting ? '刪除中…' : '確定刪除'}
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
        確定要刪除工單 #{ticket.id}「{ticket.title}」嗎？
      </p>
    </Modal>
  );
}

/** Which admin dialog is open: { type: 'assign' | 'delete', ticket } or null. */
export function useAdminDialogs() {
  const [dialog, setDialog] = useState(null);
  const openAssign = useCallback((ticket) => setDialog({ type: 'assign', ticket }), []);
  const openDelete = useCallback((ticket) => setDialog({ type: 'delete', ticket }), []);
  const close = useCallback(() => setDialog(null), []);
  return { dialog, openAssign, openDelete, close };
}

/** The open dialog, if any. onAssigned / onDeleted run after a successful action. */
export function AdminDialogs({ state, onAssigned, onDeleted }) {
  const { dialog, close } = state;
  if (!dialog) return null;
  if (dialog.type === 'assign') {
    return (
      <AssignDialog
        ticket={dialog.ticket}
        onClose={close}
        onDone={() => {
          close();
          onAssigned?.();
        }}
      />
    );
  }
  return (
    <DeleteDialog
      ticket={dialog.ticket}
      onClose={close}
      onDone={() => {
        close();
        onDeleted?.();
      }}
    />
  );
}

/** Whether a ticket can still be assigned / reassigned (SPEC 5.1: not resolved / closed). */
export function canAssign(ticket) {
  return !['resolved', 'closed'].includes(ticket.status);
}
