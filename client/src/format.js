/** 'YYYY-MM-DD HH:MM:SS' (from the API) → 'YYYY-MM-DD HH:MM'. */
export function formatDateTime(value) {
  if (!value) return '';
  return String(value).slice(0, 16);
}

export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** 「小明（3）」 — assignee with open ticket count (SPEC 7). */
export function assigneeLabel(a) {
  return `${a.display_name}（${a.open_ticket_count}）`;
}
