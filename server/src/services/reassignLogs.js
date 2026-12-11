/**
 * Insert one reassign_logs row (T2.3, D3). Kept in its own module so the rollback test
 * (X-D3-3) can make exactly this statement fail.
 */
export async function insertReassignLog(conn, { ticketId, fromAssigneeId, toAssigneeId, reason, operatedBy }) {
  await conn.execute(
    `INSERT INTO reassign_logs (ticket_id, from_assignee_id, to_assignee_id, reason, operated_by)
     VALUES (?, ?, ?, ?, ?)`,
    [ticketId, fromAssigneeId, toAssigneeId, reason, operatedBy],
  );
}
