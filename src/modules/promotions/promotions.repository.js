// Promotion and discount code SQL queries only.
// Functions that take `client` can run inside a transaction (see withTransaction).
import { query } from "../../config/database.js";

const run = (client) => (client ? (text, params) => client.query(text, params) : query);

function updateById(table, id, data, client) {
  const keys = Object.keys(data);
  const sets = keys.map((key, i) => `${key} = $${i + 1}`).join(", ");
  return run(client)(`UPDATE ${table} SET ${sets} WHERE id = $${keys.length + 1} RETURNING *`, [...Object.values(data), id]);
}

// A promotion row plus its computed status and number of codes.
const PROMOTION_BASE = `
  SELECT p.*,
         (SELECT COUNT(*)::int FROM discount_codes dc WHERE dc.promotion_id = p.id) AS code_count,
         CASE WHEN NOT p.is_active THEN 'inactive'
              WHEN p.ends_at < now() THEN 'expired'
              WHEN p.starts_at > now() THEN 'upcoming'
              ELSE 'active' END AS status
  FROM promotions p`;

// ---- Promotions ----
export async function listPromotions({ status, search }, { limit, offset }) {
  const where = [];
  const params = [];
  if (status) {
    params.push(status);
    where.push(`s.status = $${params.length}`);
  }
  if (search) {
    params.push(`%${search.replace(/[\\%_]/g, "\\$&")}%`);
    where.push(`s.name ILIKE $${params.length}`);
  }
  const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const { rows } = await query(
    `SELECT * FROM (${PROMOTION_BASE}) s ${clause}
     ORDER BY s.starts_at DESC, s.id DESC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, offset]
  );
  const { rows: counted } = await query(`SELECT COUNT(*)::int AS total FROM (${PROMOTION_BASE}) s ${clause}`, params);
  return { rows, total: counted[0].total };
}

export async function findPromotionById(id, client) {
  const { rows } = await run(client)(`SELECT * FROM (${PROMOTION_BASE}) s WHERE s.id = $1`, [id]);
  return rows[0] ?? null;
}

export async function insertPromotion(data, client) {
  const { rows } = await run(client)(
    `INSERT INTO promotions (name, description, discount_type, discount_value, starts_at, ends_at, applies_to_sale_items, is_active)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
    [
      data.name, data.description ?? null, data.discount_type, data.discount_value,
      data.starts_at, data.ends_at, data.applies_to_sale_items ?? false, data.is_active ?? true,
    ]
  );
  return rows[0];
}

export async function updatePromotion(id, data, client) {
  const { rows } = await updateById("promotions", id, data, client);
  return rows[0] ?? null;
}

export async function getScope(promotionId, client) {
  const exec = run(client);
  const [products, categories] = await Promise.all([
    exec("SELECT product_id FROM promotion_products WHERE promotion_id = $1 ORDER BY product_id", [promotionId]),
    exec("SELECT category_id FROM promotion_categories WHERE promotion_id = $1 ORDER BY category_id", [promotionId]),
  ]);
  return { productIds: products.rows.map((r) => r.product_id), categoryIds: categories.rows.map((r) => r.category_id) };
}

// Replaces the chosen set(s). Pass undefined to leave one untouched.
export async function replaceScope(promotionId, { productIds, categoryIds }, client) {
  const exec = run(client);
  if (productIds !== undefined) {
    await exec("DELETE FROM promotion_products WHERE promotion_id = $1", [promotionId]);
    if (productIds.length) {
      await exec("INSERT INTO promotion_products (promotion_id, product_id) SELECT $1, unnest($2::int[])", [promotionId, productIds]);
    }
  }
  if (categoryIds !== undefined) {
    await exec("DELETE FROM promotion_categories WHERE promotion_id = $1", [promotionId]);
    if (categoryIds.length) {
      await exec("INSERT INTO promotion_categories (promotion_id, category_id) SELECT $1, unnest($2::int[])", [promotionId, categoryIds]);
    }
  }
}

export async function findExistingProductIds(ids) {
  const { rows } = await query("SELECT id FROM products WHERE id = ANY($1::int[])", [ids]);
  return rows.map((r) => r.id);
}

export async function findExistingCategoryIds(ids) {
  const { rows } = await query("SELECT id FROM categories WHERE id = ANY($1::int[])", [ids]);
  return rows.map((r) => r.id);
}

// ---- Discount codes ----
export async function listCodes({ promotionId, isActive, search }, { limit, offset }) {
  const where = [];
  const params = [];
  if (promotionId) {
    params.push(promotionId);
    where.push(`dc.promotion_id = $${params.length}`);
  }
  if (isActive !== undefined) {
    params.push(isActive);
    where.push(`dc.is_active = $${params.length}`);
  }
  if (search) {
    params.push(`%${search.replace(/[\\%_]/g, "\\$&")}%`);
    where.push(`dc.code ILIKE $${params.length}`);
  }
  const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const { rows } = await query(
    `SELECT dc.*, p.name AS promotion_name
     FROM discount_codes dc JOIN promotions p ON p.id = dc.promotion_id
     ${clause}
     ORDER BY dc.created_at DESC, dc.id DESC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, offset]
  );
  const { rows: counted } = await query(`SELECT COUNT(*)::int AS total FROM discount_codes dc ${clause}`, params);
  return { rows, total: counted[0].total };
}

export async function listCodesForPromotion(promotionId) {
  const { rows } = await query("SELECT * FROM discount_codes WHERE promotion_id = $1 ORDER BY code", [promotionId]);
  return rows;
}

export async function findCodeById(id) {
  const { rows } = await query("SELECT * FROM discount_codes WHERE id = $1", [id]);
  return rows[0] ?? null;
}

export async function findCodeByCode(code) {
  const { rows } = await query("SELECT * FROM discount_codes WHERE code = $1", [code]);
  return rows[0] ?? null;
}

export async function insertCode({ promotion_id, code, usage_limit = null, min_order_amount = 0, is_active = true }) {
  const { rows } = await query(
    `INSERT INTO discount_codes (promotion_id, code, usage_limit, min_order_amount, is_active)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [promotion_id, code, usage_limit, min_order_amount, is_active]
  );
  return rows[0];
}

export async function updateCode(id, data) {
  const { rows } = await updateById("discount_codes", id, data);
  return rows[0] ?? null;
}

// ---- Coupon check and redemption ----
export async function findCodeWithPromotion(code) {
  const { rows } = await query(
    `SELECT dc.id AS code_id, dc.code, dc.usage_limit, dc.times_used, dc.min_order_amount, dc.is_active AS code_active,
            p.id AS promotion_id, p.name AS promotion_name, p.discount_type, p.discount_value,
            p.starts_at, p.ends_at, p.applies_to_sale_items, p.is_active AS promotion_active
     FROM discount_codes dc JOIN promotions p ON p.id = dc.promotion_id
     WHERE dc.code = $1`,
    [code]
  );
  return rows[0] ?? null;
}

export async function findPricedVariants(variantIds) {
  const { rows } = await query(
    `SELECT v.id AS variant_id, v.is_active AS variant_active,
            p.id AS product_id, p.category_id, p.price, p.sale_price, p.is_active AS product_active
     FROM product_variants v JOIN products p ON p.id = v.product_id
     WHERE v.id = ANY($1::int[])`,
    [variantIds]
  );
  return rows;
}

// Adds one use only if the limit has not been reached. Returns null when it has.
export async function incrementCodeUsage(code, client) {
  const { rows } = await run(client)(
    `UPDATE discount_codes SET times_used = times_used + 1
     WHERE code = $1 AND is_active AND (usage_limit IS NULL OR times_used < usage_limit)
     RETURNING id, code, times_used, usage_limit`,
    [code]
  );
  return rows[0] ?? null;
}

// ---- Performance (uses the code and amounts Member 2 saves on each order) ----
export async function getCodePerformance(promotionId) {
  const { rows } = await query(
    `SELECT dc.id, dc.code, dc.usage_limit, dc.times_used,
            COUNT(o.id) FILTER (WHERE o.status NOT IN ('pending_payment', 'cancelled', 'refunded'))::int AS orders,
            COALESCE(SUM(o.total) FILTER (WHERE o.status NOT IN ('pending_payment', 'cancelled', 'refunded')), 0) AS revenue,
            COALESCE(SUM(o.discount_amount) FILTER (WHERE o.status NOT IN ('pending_payment', 'cancelled', 'refunded')), 0) AS discount_given,
            COUNT(o.id) FILTER (WHERE o.status IN ('cancelled', 'refunded'))::int AS cancelled_orders
     FROM discount_codes dc
     LEFT JOIN orders o ON UPPER(o.discount_code) = dc.code
     WHERE dc.promotion_id = $1
     GROUP BY dc.id
     ORDER BY dc.code`,
    [promotionId]
  );
  return rows;
}