import { query } from "../../config/database.js";

function mapRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    referenceCode: row.reference_code,
    fullName: row.full_name,
    email: row.email,
    topic: row.topic,
    orderNumber: row.order_number,
    message: row.message,
    status: row.status,
    adminReply: row.admin_reply ?? null,
    repliedAt: row.replied_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const contactRepository = {
  async insertInquiry({ fullName, email, topic, orderNumber, message }) {
    const tempCode = `HA-TMP-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const inserted = await query(
      `INSERT INTO contact_inquiries (reference_code, full_name, email, topic, order_number, message)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id`,
      [tempCode, fullName, email, topic, orderNumber, message]
    );

    const id = inserted.rows[0].id;
    const referenceCode = `HA-${String(100000 + id)}`;

    const updated = await query(
      `UPDATE contact_inquiries
       SET reference_code = $1
       WHERE id = $2
       RETURNING *`,
      [referenceCode, id]
    );

    return mapRow(updated.rows[0]);
  },

  async findById(id) {
    const res = await query(`SELECT * FROM contact_inquiries WHERE id = $1`, [id]);
    return mapRow(res.rows[0]);
  },

  async listInquiries({ status, limit = 50, offset = 0 } = {}) {
    const params = [];
    let where = "";
    if (status && status !== "all") {
      params.push(status);
      where = `WHERE status = $${params.length}`;
    }

    const countRes = await query(
      `SELECT COUNT(*)::int AS total FROM contact_inquiries ${where}`,
      params
    );

    params.push(limit, offset);
    const rowsRes = await query(
      `SELECT * FROM contact_inquiries
       ${where}
       ORDER BY created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    return {
      items: rowsRes.rows.map(mapRow),
      total: countRes.rows[0]?.total ?? 0,
    };
  },

  async updateInquiryStatus(id, status) {
    const res = await query(
      `UPDATE contact_inquiries
       SET status = $1, updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [status, id]
    );
    return mapRow(res.rows[0]);
  },

  async saveInquiryReply(id, replyMessage) {
    const res = await query(
      `UPDATE contact_inquiries
       SET admin_reply = $1,
           replied_at = NOW(),
           status = 'resolved',
           updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [replyMessage, id]
    );
    return mapRow(res.rows[0]);
  },
};
