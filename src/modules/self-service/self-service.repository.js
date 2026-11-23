import { query } from '../../config/database.js';

// Pass a transaction client to run inside a transaction; otherwise the pool is used.
const db = (client) => client ?? { query };

// unit_cost and other internal columns are deliberately not selected.
const ORDER_COLS = `id, order_number, status, customer_email, delivery_method,
  shipping_name, shipping_phone, shipping_line1, shipping_line2, shipping_city,
  shipping_district, shipping_postal_code, shipping_country,
  subtotal, discount_code, discount_amount, shipping_fee, tax_amount, total, currency,
  placed_at, dispatched_at, delivered_at, cancelled_at, updated_at`;

// ---------- orders ----------

export async function countOrders(userId, client) {
  const { rows } = await db(client).query(
    'SELECT COUNT(*)::int AS count FROM orders WHERE user_id = $1',
    [userId],
  );
  return rows[0].count;
}

export async function listOrders(userId, limit, offset, client) {
  const { rows } = await db(client).query(
    `SELECT o.id, o.order_number, o.status, o.total, o.currency, o.delivery_method,
            o.placed_at, o.delivered_at, o.cancelled_at,
            COALESCE((SELECT SUM(quantity) FROM order_items WHERE order_id = o.id), 0)::int
              AS item_count
     FROM orders o
     WHERE o.user_id = $1
     ORDER BY o.placed_at DESC, o.id DESC
     LIMIT $2 OFFSET $3`,
    [userId, limit, offset],
  );
  return rows;
}

// Always scoped to userId: a customer can never load someone else's order.
export async function findOrder(id, userId, client, lock = false) {
  const { rows } = await db(client).query(
    `SELECT ${ORDER_COLS} FROM orders WHERE id = $1 AND user_id = $2${lock ? ' FOR UPDATE' : ''}`,
    [id, userId],
  );
  return rows[0] ?? null;
}

export async function listOrderItems(orderId, client) {
  const { rows } = await db(client).query(
    `SELECT id, product_id, variant_id, product_name, sku, size, color,
            quantity, unit_price, line_total
     FROM order_items WHERE order_id = $1 ORDER BY id`,
    [orderId],
  );
  return rows;
}

export async function listOrderPayments(orderId, client) {
  const { rows } = await db(client).query(
    `SELECT id, reference, provider, status, amount, currency, refunded_amount, paid_at, created_at
     FROM payments WHERE order_id = $1 ORDER BY created_at DESC, id DESC`,
    [orderId],
  );
  return rows;
}

// ---------- cancellations ----------

export async function listCancellations(userId, orderId, client) {
  const params = [userId];
  let filter = '';
  if (orderId) {
    params.push(orderId);
    filter = ' AND c.order_id = $2';
  }
  const { rows } = await db(client).query(
    `SELECT c.id, c.order_id, o.order_number, c.reason, c.status, c.processed_at, c.created_at
     FROM cancellations c
     JOIN orders o ON o.id = c.order_id
     WHERE c.user_id = $1${filter}
     ORDER BY c.created_at DESC, c.id DESC`,
    params,
  );
  return rows;
}

export async function hasPendingCancellation(orderId, client) {
  const { rows } = await db(client).query(
    "SELECT 1 FROM cancellations WHERE order_id = $1 AND status = 'pending'",
    [orderId],
  );
  return rows.length > 0;
}

export async function createCancellation(orderId, userId, reason, client) {
  const { rows } = await db(client).query(
    `INSERT INTO cancellations (order_id, user_id, reason)
     VALUES ($1, $2, $3)
     RETURNING id, order_id, reason, status, created_at`,
    [orderId, userId, reason],
  );
  return rows[0];
}

// ---------- returns and exchanges ----------

export async function findOrderItemsByIds(orderId, ids, client) {
  const { rows } = await db(client).query(
    'SELECT id, quantity FROM order_items WHERE order_id = $1 AND id = ANY($2::int[])',
    [orderId, ids],
  );
  return rows;
}

// Quantity already covered by return requests that were not rejected.
export async function returnedQuantities(orderId, client) {
  const { rows } = await db(client).query(
    `SELECT ri.order_item_id, SUM(ri.quantity)::int AS quantity
     FROM return_items ri
     JOIN returns r ON r.id = ri.return_id
     WHERE r.order_id = $1 AND r.status <> 'rejected'
     GROUP BY ri.order_item_id`,
    [orderId],
  );
  return rows;
}

export async function findActiveVariantIds(ids, client) {
  const { rows } = await db(client).query(
    'SELECT id FROM product_variants WHERE id = ANY($1::int[]) AND is_active = true',
    [ids],
  );
  return rows.map((r) => r.id);
}

export async function createReturn(orderId, { type, reason }, client) {
  const { rows } = await db(client).query(
    `INSERT INTO returns (order_id, type, reason)
     VALUES ($1, $2, $3)
     RETURNING id, order_id, type, reason, status, created_at`,
    [orderId, type, reason],
  );
  return rows[0];
}

export async function createReturnItem(returnId, item, client) {
  await db(client).query(
    `INSERT INTO return_items (return_id, order_item_id, quantity, reason, exchange_variant_id)
     VALUES ($1, $2, $3, $4, $5)`,
    [returnId, item.order_item_id, item.quantity, item.reason ?? null, item.exchange_variant_id ?? null],
  );
}

export async function listReturns(userId, orderId, client) {
  const params = [userId];
  let filter = '';
  if (orderId) {
    params.push(orderId);
    filter = ' AND r.order_id = $2';
  }
  const { rows: returns } = await db(client).query(
    `SELECT r.id, r.order_id, o.order_number, r.type, r.reason, r.status,
            r.processed_at, r.created_at
     FROM returns r
     JOIN orders o ON o.id = r.order_id
     WHERE o.user_id = $1${filter}
     ORDER BY r.created_at DESC, r.id DESC`,
    params,
  );
  if (returns.length === 0) return [];

  const { rows: items } = await db(client).query(
    `SELECT ri.return_id, ri.order_item_id, oi.product_name, oi.size, oi.color,
            ri.quantity, ri.reason, ri.exchange_variant_id
     FROM return_items ri
     JOIN order_items oi ON oi.id = ri.order_item_id
     WHERE ri.return_id = ANY($1::int[])
     ORDER BY ri.id`,
    [returns.map((r) => r.id)],
  );

  return returns.map((r) => ({
    ...r,
    items: items
      .filter((i) => i.return_id === r.id)
      .map(({ return_id: _ignored, ...rest }) => rest),
  }));
}

// ---------- refund status (read from payments until M6's refunds table exists) ----------

export async function listRefunds(userId, client) {
  const { rows } = await db(client).query(
    `SELECT p.id AS payment_id, p.reference, o.id AS order_id, o.order_number,
            p.status AS payment_status, p.amount, p.refunded_amount, p.currency, p.updated_at
     FROM payments p
     JOIN orders o ON o.id = p.order_id
     WHERE o.user_id = $1
       AND (p.refunded_amount > 0 OR p.status IN ('refunded', 'partially_refunded'))
     ORDER BY p.updated_at DESC, p.id DESC`,
    [userId],
  );
  return rows;
}

// ---------- reviews ----------

export async function findOrderItemForReview(orderItemId, userId, client) {
  const { rows } = await db(client).query(
    `SELECT oi.id, oi.product_id, o.status AS order_status
     FROM order_items oi
     JOIN orders o ON o.id = oi.order_id
     WHERE oi.id = $1 AND o.user_id = $2`,
    [orderItemId, userId],
  );
  return rows[0] ?? null;
}

export async function createReview(userId, productId, data, client) {
  const { rows } = await db(client).query(
    `INSERT INTO reviews (user_id, product_id, order_item_id, rating, title, comment)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id, product_id, order_item_id, rating, title, comment, status, created_at`,
    [userId, productId, data.order_item_id, data.rating, data.title ?? null, data.comment ?? null],
  );
  return rows[0];
}

export async function listReviews(userId, client) {
  const { rows } = await db(client).query(
    `SELECT r.id, r.product_id, p.name AS product_name, r.order_item_id,
            r.rating, r.title, r.comment, r.status, r.created_at
     FROM reviews r
     JOIN products p ON p.id = r.product_id
     WHERE r.user_id = $1
     ORDER BY r.created_at DESC, r.id DESC`,
    [userId],
  );
  return rows;
}
