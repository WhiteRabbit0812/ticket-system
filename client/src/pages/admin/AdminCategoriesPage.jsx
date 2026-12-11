import { useState } from 'react';
import { api } from '../../api/client.js';
import { useFlash } from '../../components/Flash.jsx';
import { useApi } from '../../useApi.js';

function nameError(name) {
  if (!name.trim()) return '請輸入分類名稱';
  if (name.trim().length > 50) return '分類名稱最多 50 字';
  return null;
}

/** 分類管理 (US6, T6.2): list, add, rename. */
export default function AdminCategoriesPage() {
  const { show } = useFlash();
  const categories = useApi((signal) => api.get('/admin/categories', { signal }), []);
  const [newName, setNewName] = useState('');
  const [addError, setAddError] = useState(null);
  const [adding, setAdding] = useState(false);

  async function handleAdd(e) {
    e.preventDefault();
    const err = nameError(newName);
    setAddError(err);
    if (err) return;
    setAdding(true);
    try {
      const created = await api.post('/admin/categories', { name: newName.trim() });
      show(`已新增分類「${created.name}」`, 'success');
      setNewName('');
      categories.reload();
    } catch (error) {
      setAddError(error.fields?.name ?? error.message);
    } finally {
      setAdding(false);
    }
  }

  return (
    <section>
      <h1>分類管理</h1>

      <form className="card form-inline" onSubmit={handleAdd} noValidate>
        <h2>新增分類</h2>
        <div className="inline-row">
          <label className="field grow">
            <span className="visually-hidden">分類名稱</span>
            <input
              placeholder="分類名稱，例如：網路問題"
              value={newName}
              maxLength={50}
              onChange={(e) => setNewName(e.target.value)}
              aria-invalid={Boolean(addError)}
              aria-label="分類名稱"
            />
            {addError && <span className="field-error">{addError}</span>}
          </label>
          <button type="submit" className="btn btn-primary" disabled={adding}>
            {adding ? '新增中…' : '新增'}
          </button>
        </div>
      </form>

      {categories.error && <p className="form-error">{categories.error.message}</p>}
      {categories.data && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">編號</th>
                <th scope="col">名稱</th>
                <th scope="col">狀態</th>
                <th scope="col">操作</th>
              </tr>
            </thead>
            <tbody>
              {categories.data.map((c) => (
                <CategoryRow key={c.id} category={c} onChanged={categories.reload} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function CategoryRow({ category, onChanged }) {
  const { show } = useFlash();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(category.name);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  async function save(e) {
    e.preventDefault();
    const err = nameError(name);
    setError(err);
    if (err) return;
    if (name.trim() === category.name) return setEditing(false);
    setSaving(true);
    try {
      await api.patch(`/admin/categories/${category.id}`, { name: name.trim() });
      show(`已改名為「${name.trim()}」`, 'success');
      setEditing(false);
      onChanged();
    } catch (error2) {
      setError(error2.fields?.name ?? error2.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <tr>
      <td>{category.id}</td>
      <td>
        {editing ? (
          <form className="inline-row" onSubmit={save} noValidate>
            <input
              value={name}
              maxLength={50}
              autoFocus
              aria-label={`${category.name} 的新名稱`}
              aria-invalid={Boolean(error)}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setName(category.name);
                  setError(null);
                  setEditing(false);
                }
              }}
            />
            <button type="submit" className="btn btn-small btn-primary" disabled={saving}>
              儲存
            </button>
            <button
              type="button"
              className="btn btn-small"
              onClick={() => {
                setName(category.name);
                setError(null);
                setEditing(false);
              }}
            >
              取消
            </button>
            {error && <span className="field-error">{error}</span>}
          </form>
        ) : (
          category.name
        )}
      </td>
      <td>{category.is_active ? '啟用中' : <span className="muted">已停用</span>}</td>
      <td className="actions">
        {!editing && (
          <button type="button" className="btn btn-small" onClick={() => setEditing(true)}>
            改名
          </button>
        )}
      </td>
    </tr>
  );
}
