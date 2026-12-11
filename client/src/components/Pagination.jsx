export default function Pagination({ page, pageSize, total, onChange }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total === 0) return null;
  return (
    <nav className="pagination" aria-label="分頁">
      <button type="button" className="btn" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        上一頁
      </button>
      <span>
        第 {page} / {pages} 頁，共 {total} 筆
      </span>
      <button type="button" className="btn" disabled={page >= pages} onClick={() => onChange(page + 1)}>
        下一頁
      </button>
    </nav>
  );
}
