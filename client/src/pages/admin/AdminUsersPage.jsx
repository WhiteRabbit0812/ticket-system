import { useState } from 'react';
import { api } from '../../api/client.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useFlash } from '../../components/Flash.jsx';
import Modal from '../../components/Modal.jsx';
import { formatDateTime } from '../../format.js';
import { ROLE_LABELS } from '../../labels.js';
import { useApi } from '../../useApi.js';

const USERNAME_RE = /^[A-Za-z0-9_]{3,50}$/;

function passwordError(pw) {
  if (pw.length < 8) return '密碼至少 8 個字元';
  if (pw.length > 72 || new TextEncoder().encode(pw).length > 72) return '密碼最多 72 個字元';
  return null;
}

/** 帳號管理 (US5, T5.2): list, create form, role dropdown, enable/disable, edit name / reset password. */
export default function AdminUsersPage() {
  const { user: me } = useAuth();
  const { show } = useFlash();
  const [roleFilter, setRoleFilter] = useState('');
  const [activeFilter, setActiveFilter] = useState('');
  const [editing, setEditing] = useState(null);
  const users = useApi((signal) => {
    const qs = new URLSearchParams();
    if (roleFilter) qs.set('role', roleFilter);
    if (activeFilter) qs.set('is_active', activeFilter);
    return api.get(`/admin/users?${qs}`, { signal });
  }, [roleFilter, activeFilter]);

  async function patch(user, changes, message) {
    try {
      await api.patch(`/admin/users/${user.id}`, changes);
      show(message, 'success');
      users.reload();
    } catch (err) {
      if (err.status !== 401 && err.status !== 403) show(err.message);
      users.reload();
    }
  }

  return (
    <section>
      <h1>帳號管理</h1>

      <CreateUserForm onCreated={users.reload} />

      <div className="filter-bar">
        <label className="inline-field">
          <span>角色</span>
          <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
            <option value="">全部</option>
            {Object.entries(ROLE_LABELS).map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="inline-field">
          <span>狀態</span>
          <select value={activeFilter} onChange={(e) => setActiveFilter(e.target.value)}>
            <option value="">全部</option>
            <option value="true">啟用中</option>
            <option value="false">已停用</option>
          </select>
        </label>
      </div>

      {users.error && <p className="form-error">{users.error.message}</p>}
      {users.data && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">帳號</th>
                <th scope="col">顯示名稱</th>
                <th scope="col">角色</th>
                <th scope="col">狀態</th>
                <th scope="col">建立時間</th>
                <th scope="col">操作</th>
              </tr>
            </thead>
            <tbody>
              {users.data.map((u) => {
                const isMe = u.id === me.id;
                return (
                  <tr key={u.id} className={u.is_active ? '' : 'row-disabled'}>
                    <td>{u.username}</td>
                    <td>
                      {u.display_name}
                      {isMe && <span className="muted">（你）</span>}
                    </td>
                    <td>
                      <select
                        aria-label={`${u.username} 的角色`}
                        value={u.role}
                        disabled={isMe}
                        title={isMe ? '不能變更自己的角色' : undefined}
                        onChange={(e) =>
                          patch(u, { role: e.target.value }, `已將 ${u.display_name} 的角色改為${ROLE_LABELS[e.target.value]}`)
                        }
                      >
                        {Object.entries(ROLE_LABELS).map(([code, label]) => (
                          <option key={code} value={code}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>{u.is_active ? '啟用中' : <span className="text-danger">已停用</span>}</td>
                    <td>{formatDateTime(u.created_at)}</td>
                    <td className="actions">
                      <button
                        type="button"
                        className={`btn btn-small ${u.is_active ? 'btn-danger-outline' : ''}`}
                        disabled={isMe}
                        title={isMe ? '不能停用自己' : undefined}
                        onClick={() =>
                          patch(u, { is_active: !u.is_active }, `已${u.is_active ? '停用' : '啟用'} ${u.display_name}`)
                        }
                      >
                        {u.is_active ? '停用' : '啟用'}
                      </button>
                      <button type="button" className="btn btn-small" onClick={() => setEditing(u)}>
                        編輯
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <EditUserDialog
          user={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            users.reload();
          }}
        />
      )}
    </section>
  );
}

function CreateUserForm({ onCreated }) {
  const { show } = useFlash();
  const empty = { username: '', display_name: '', password: '', role: 'reporter' };
  const [values, setValues] = useState(empty);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setValues((v) => ({ ...v, [k]: e.target.value }));

  async function handleSubmit(e) {
    e.preventDefault();
    const found = {};
    if (!USERNAME_RE.test(values.username.trim())) found.username = '帳號須為 3–50 個英文字母、數字或底線';
    if (!values.display_name.trim()) found.display_name = '請輸入顯示名稱';
    const pwErr = passwordError(values.password);
    if (pwErr) found.password = pwErr;
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length) return;

    setSaving(true);
    try {
      const created = await api.post('/admin/users', {
        ...values,
        username: values.username.trim(),
        display_name: values.display_name.trim(),
      });
      show(`已新增帳號 ${created.username}`, 'success');
      setValues(empty);
      onCreated();
    } catch (err) {
      setErrors(err.fields ?? {});
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const err = (k) => errors[k] && <span className="field-error">{errors[k]}</span>;

  return (
    <form className="card form-inline" onSubmit={handleSubmit} noValidate>
      <h2>新增帳號</h2>
      {formError && (
        <p className="form-error" role="alert">
          {formError}
        </p>
      )}
      <div className="field-row">
        <label className="field">
          <span>帳號</span>
          <input value={values.username} onChange={set('username')} autoComplete="off" aria-invalid={Boolean(errors.username)} />
          {err('username')}
        </label>
        <label className="field">
          <span>顯示名稱</span>
          <input value={values.display_name} onChange={set('display_name')} aria-invalid={Boolean(errors.display_name)} />
          {err('display_name')}
        </label>
        <label className="field">
          <span>密碼（8–72 字元）</span>
          <input
            type="password"
            value={values.password}
            onChange={set('password')}
            autoComplete="new-password"
            aria-invalid={Boolean(errors.password)}
          />
          {err('password')}
        </label>
        <label className="field">
          <span>角色</span>
          <select value={values.role} onChange={set('role')}>
            {Object.entries(ROLE_LABELS).map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
          {err('role')}
        </label>
      </div>
      <button type="submit" className="btn btn-primary" disabled={saving}>
        {saving ? '新增中…' : '新增帳號'}
      </button>
    </form>
  );
}

function EditUserDialog({ user, onClose, onSaved }) {
  const { show } = useFlash();
  const [displayName, setDisplayName] = useState(user.display_name);
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    const found = {};
    if (!displayName.trim()) found.display_name = '請輸入顯示名稱';
    if (password) {
      const pwErr = passwordError(password);
      if (pwErr) found.password = pwErr;
    }
    setErrors(found);
    if (Object.keys(found).length) return;

    const changes = {};
    if (displayName.trim() !== user.display_name) changes.display_name = displayName.trim();
    if (password) changes.password = password;
    if (Object.keys(changes).length === 0) return onClose();

    setSaving(true);
    try {
      await api.patch(`/admin/users/${user.id}`, changes);
      show(password ? `已更新 ${user.username}，密碼已重設` : `已更新 ${user.username}`, 'success');
      onSaved();
    } catch (err) {
      setErrors(err.fields ?? {});
      setFormError(err.message);
      setSaving(false);
    }
  }

  return (
    <Modal
      title={`編輯帳號 ${user.username}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={saving}>
            取消
          </button>
          <button type="submit" form="edit-user-form" className="btn btn-primary" disabled={saving}>
            {saving ? '儲存中…' : '儲存'}
          </button>
        </>
      }
    >
      <form id="edit-user-form" onSubmit={handleSubmit} noValidate>
        {formError && (
          <p className="form-error" role="alert">
            {formError}
          </p>
        )}
        <label className="field">
          <span>顯示名稱</span>
          <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} aria-invalid={Boolean(errors.display_name)} />
          {errors.display_name && <span className="field-error">{errors.display_name}</span>}
        </label>
        <label className="field">
          <span>重設密碼（不改請留空）</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            aria-invalid={Boolean(errors.password)}
          />
          {errors.password && <span className="field-error">{errors.password}</span>}
        </label>
      </form>
    </Modal>
  );
}
