// Code → 繁體中文 display labels (SPEC 4).

export const ROLE_LABELS = {
  reporter: '回報者',
  assignee: '處理者',
  admin: '管理者',
};

export const STATUS_LABELS = {
  unassigned: '未指派',
  assigned: '已指派',
  in_progress: '處理中',
  resolved: '已解決',
  closed: '已關閉',
};

export const PRIORITY_LABELS = {
  low: '低',
  medium: '中',
  high: '高',
};

/** Where each role lands after login (SPEC 7, `/`). */
export const HOME_BY_ROLE = {
  reporter: '/tickets/reported',
  assignee: '/tickets/assigned',
  admin: '/admin/dashboard',
};
