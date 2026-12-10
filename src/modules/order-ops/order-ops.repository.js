import { query } from "../../config/database.js";

function statusFilter(status, params) {
  if (!status) return "";
  params.push(status);
  return ` WHERE status = $${params.length}`;
}

export async function countOrders(status) {
  const params = [];
  const filter = statusFilter(status, params);
  const { rows } = await query(
    `SELECT COUNT(*)::int AS total FROM orders${filter}`,
    params,
  );
  return rows[0].total;
}

export async function listOrders({ status, limit, offset }) {
  const params = [];
  const filter = statusFilter(status, params);
  params.push(limit, offset);
  const limitIndex = params.length - 1;
  const offsetIndex = params.length;
  const { rows } = await query(
    `SELECT id, order_number, customer_email, status, total, currency, placed_at
     FROM orders${filter}
     ORDER BY placed_at DESC, id DESC
     LIMIT $${limitIndex} OFFSET $${offsetIndex}`,
    params,
  );
  return rows;
}

export async function findOrderById(id) {
  const { rows } = await query(
    `SELECT id, order_number, customer_email, status, delivery_method,
            shipping_name, shipping_phone, shipping_line1, shipping_line2,
            shipping_city, shipping_district, shipping_postal_code, shipping_country,
            subtotal, discount_amount, shipping_fee, tax_amount, total, currency, placed_at
     FROM orders
     WHERE id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

export async function listOrderItems(orderId) {
  const { rows } = await query(
    `SELECT id, product_name, sku, size, color, quantity, unit_price, line_total
     FROM order_items
     WHERE order_id = $1
     ORDER BY id`,
    [orderId],
  );
  return rows;
}
