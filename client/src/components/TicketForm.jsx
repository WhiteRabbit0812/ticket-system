import { useState } from 'react';
import { api } from '../api/client.js';
import { assigneeLabel, formatBytes } from '../format.js';
import { PRIORITY_LABELS, STATUS_LABELS } from '../labels.js';
import { useApi } from '../useApi.js';

// Same limits as the server (SPEC 5.7).
const MAX_FILES = 5;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_EXT = ['.png', '.jpg', '.jpeg', '.pdf', '.txt'];
const ACCEPT = '.png,.jpg,.jpeg,.pdf,.txt,image/png,image/jpeg,application/pdf,text/plain';

/** Client-side checks mirroring SPEC 5.3 / 5.7. The server checks everything again. */
export function validateTicket(values, { files = [], showStatus = false } = {}) {
  const errors = {};
  const title = values.title.trim();
  if (!title) errors.title = '標題不能空白';
  else if (title.length > 100) errors.title = '標題最多 100 字';
  if (!values.description.trim()) errors.description = '請填寫問題描述';
  if (!PRIORITY_LABELS[values.priority]) errors.priority = '緊急程度不正確';
  if (!values.category_id) errors.category_id = '請選擇分類';
  if (showStatus && !STATUS_LABELS[values.status]) errors.status = '狀態不正確';
  if (files.length > MAX_FILES) errors.files = `最多只能上傳 ${MAX_FILES} 個檔案`;
  for (const f of files) {
    const ext = f.name.slice(f.name.lastIndexOf('.')).toLowerCase();
    if (!ALLOWED_EXT.includes(ext)) errors.files = '只能上傳 PNG、JPG、PDF 或 TXT 檔案';
    else if (f.size > MAX_FILE_BYTES) errors.files = '每個檔案不能超過 5 MB';
  }
  return errors;
}

/**
 * Shared ticket form (SPEC 7): create, reporter edit and admin edit.
 * onSubmit(values, files) may throw an ApiError; its field errors are shown inline.
 */
export default function TicketForm({
  initial,
  currentCategory, // { id, name } of the ticket's category, kept even if now disabled
  currentAssignee = null, // { id, display_name } when the ticket already has one
  showAssignee = true,
  showFiles = false,
  showStatus = false,
  statusOptions = [],
  submitLabel,
  onSubmit,
  onCancel,
}) {
  const [values, setValues] = useState(() => ({
    title: initial?.title ?? '',
    description: initial?.description ?? '',
    priority: initial?.priority ?? 'medium',
    category_id: initial?.category_id ? String(initial.category_id) : '',
    assignee_id: '',
    status: initial?.status ?? '',
  }));
  const [files, setFiles] = useState([]);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const categories = useApi((signal) => api.get('/categories', { signal }), []);
  const assignees = useApi(
    (signal) => (showAssignee && !currentAssignee ? api.get('/assignees', { signal }) : Promise.resolve([])),
    [showAssignee, Boolean(currentAssignee)],
  );

  const categoryOptions = [...(categories.data ?? [])];
  if (currentCategory && !categoryOptions.some((c) => c.id === currentCategory.id)) {
    categoryOptions.push({ ...currentCategory, name: `${currentCategory.name}（已停用）` });
  }

  const set = (field) => (e) => setValues((v) => ({ ...v, [field]: e.target.value }));

  async function handleSubmit(e) {
    e.preventDefault();
    const found = validateTicket(values, { files, showStatus });
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) return;

    setSubmitting(true);
    try {
      await onSubmit(
        {
          title: values.title.trim(),
          description: values.description.trim(),
          priority: values.priority,
          category_id: Number(values.category_id),
          ...(values.assignee_id ? { assignee_id: Number(values.assignee_id) } : {}),
          ...(showStatus ? { status: values.status } : {}),
        },
        files,
      );
    } catch (err) {
      setErrors(err.fields ?? {});
      setFormError(err.message);
      setSubmitting(false);
    }
  }

  const fieldError = (name) =>
    errors[name] ? (
      <span className="field-error" id={`${name}-error`}>
        {errors[name]}
      </span>
    ) : null;

  return (
    <form className="card form" onSubmit={handleSubmit} noValidate>
      {formError && (
        <p className="form-error" role="alert">
          {formError}
        </p>
      )}

      <label className="field">
        <span>標題</span>
        <input
          value={values.title}
          onChange={set('title')}
          maxLength={100}
          aria-invalid={Boolean(errors.title)}
          aria-describedby={errors.title ? 'title-error' : undefined}
        />
        {fieldError('title')}
      </label>

      <label className="field">
        <span>問題描述</span>
        <textarea
          rows={6}
          value={values.description}
          onChange={set('description')}
          aria-invalid={Boolean(errors.description)}
          aria-describedby={errors.description ? 'description-error' : undefined}
        />
        {fieldError('description')}
      </label>

      <div className="field-row">
        <label className="field">
          <span>緊急程度</span>
          <select value={values.priority} onChange={set('priority')}>
            {Object.entries(PRIORITY_LABELS).map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
          {fieldError('priority')}
        </label>

        <label className="field">
          <span>分類</span>
          <select
            value={values.category_id}
            onChange={set('category_id')}
            aria-invalid={Boolean(errors.category_id)}
            disabled={categories.loading}
          >
            <option value="">{categories.loading ? '載入中…' : '請選擇分類'}</option>
            {categoryOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {fieldError('category_id')}
        </label>

        {showStatus && (
          <label className="field">
            <span>狀態</span>
            <select value={values.status} onChange={set('status')}>
              {statusOptions.map((code) => (
                <option key={code} value={code}>
                  {STATUS_LABELS[code]}
                </option>
              ))}
            </select>
            {fieldError('status')}
          </label>
        )}
      </div>

      {showAssignee && (
        <label className="field">
          <span>處理者</span>
          {currentAssignee ? (
            <>
              <input value={currentAssignee.display_name} disabled />
              <span className="hint">已有處理者，如需更換請聯絡管理者改派。</span>
            </>
          ) : (
            <>
              <select value={values.assignee_id} onChange={set('assignee_id')} disabled={assignees.loading}>
                <option value="">不指定（由管理者指派）</option>
                {(assignees.data ?? []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {assigneeLabel(a)}
                  </option>
                ))}
              </select>
              <span className="hint">括號內是該處理者目前未結的工單數。</span>
            </>
          )}
          {fieldError('assignee_id')}
        </label>
      )}

      {showFiles && (
        <label className="field">
          <span>附件（選填，最多 5 個，每個 5 MB 以內；PNG、JPG、PDF、TXT）</span>
          <input type="file" multiple accept={ACCEPT} onChange={(e) => setFiles([...e.target.files])} />
          {files.length > 0 && (
            <ul className="file-list">
              {files.map((f) => (
                <li key={`${f.name}-${f.size}`}>
                  {f.name}（{formatBytes(f.size)}）
                </li>
              ))}
            </ul>
          )}
          {fieldError('files')}
        </label>
      )}

      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? '送出中…' : submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="btn" onClick={onCancel} disabled={submitting}>
            取消
          </button>
        )}
      </div>
    </form>
  );
}
