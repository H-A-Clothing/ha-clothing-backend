// Finance SQL queries only. Dynamic UPDATE columns are passed from validation allowlists.
import { query } from "../../config/database.js";

const expenseColumns = new Set(["category_id", "beneficiary", "description", "amount", "expense_date", "payment_method", "reference_no", "notes"]);

// The pool query helper is a function, while pg transactions provide a Client
// with a .query method. Accept both so transaction-bound repository calls work.
function execute(executor, text, params) {
  if (typeof executor === "function") return executor(text, params);
  if (executor && typeof executor.query === "function") return executor.query(text, params);
  throw new TypeError("A database query executor is required");
}

function makeFilters(filters) {
  const clauses = [];
  const params = [];
  if (filters.from) { params.push(filters.from); clauses.push(`e.expense_date >= $${params.length}`); }
  if (filters.to) { params.push(filters.to); clauses.push(`e.expense_date <= $${params.length}`); }
  if (filters.categoryId) { params.push(filters.categoryId); clauses.push(`e.category_id = $${params.length}`); }
  if (filters.search) {
    params.push(`%${filters.search.replace(/[\\%_]/g, "\\$&")}%`);
    clauses.push(`(e.reference_no ILIKE $${params.length} OR e.beneficiary ILIKE $${params.length} OR COALESCE(e.description, '') ILIKE $${params.length} OR c.name ILIKE $${params.length})`);
  }
  return { where: clauses.length ? `WHERE ${clauses.join(" AND ")}` : "", params };
}

export async function listExpenses(filters, { limit, offset }) {
  const { where, params } = makeFilters(filters);
  const [result, count] = await Promise.all([
    query(
      `SELECT e.id, e.category_id, c.name AS category_name, e.beneficiary, e.description,
              e.amount, to_char(e.expense_date, 'YYYY-MM-DD') AS expense_date, e.payment_method, e.reference_no, e.notes,
              e.created_at, e.updated_at
       FROM expenses e JOIN expense_categories c ON c.id = e.category_id
       ${where}
       ORDER BY e.expense_date DESC, e.id DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
    query(`SELECT COUNT(*)::int AS total, COALESCE(SUM(e.amount), 0)::numeric(12,2)::text AS total_amount FROM expenses e JOIN expense_categories c ON c.id = e.category_id ${where}`, params),
  ]);
  return { rows: result.rows, total: count.rows[0].total, totalAmount: Number(count.rows[0].total_amount) };
}

const REPORTABLE_ORDER_STATUSES = ["paid", "processing", "dispatched", "delivered"];

export async function getProfitLossReport({ from, to, previousFrom, previousTo }) {
  const [{ rows: orderRows }, { rows: expenseRows }, { rows: feeRows }] = await Promise.all([
    query(`SELECT (SELECT COALESCE(SUM(o.subtotal - o.discount_amount), 0)::numeric(14,2)::text
                   FROM orders o WHERE o.status::text = ANY($1::text[]) AND o.placed_at::date BETWEEN $2 AND $3) AS revenue,
                  (SELECT COALESCE(SUM(oi.quantity * COALESCE(oi.unit_cost, 0)), 0)::numeric(14,2)::text
                   FROM orders o JOIN order_items oi ON oi.order_id = o.id
                   WHERE o.status::text = ANY($1::text[]) AND o.placed_at::date BETWEEN $2 AND $3) AS cogs`, [REPORTABLE_ORDER_STATUSES, from, to]),
    query(`SELECT COALESCE(SUM(amount) FILTER (WHERE expense_date BETWEEN $1 AND $2), 0)::numeric(14,2)::text AS current,
                  COALESCE(SUM(amount) FILTER (WHERE expense_date BETWEEN $3 AND $4), 0)::numeric(14,2)::text AS previous
           FROM expenses`, [from, to, previousFrom, previousTo]),
    query(`SELECT COALESCE(SUM(p.provider_fee) FILTER (WHERE o.placed_at::date BETWEEN $1 AND $2), 0)::numeric(14,2)::text AS current,
                  COALESCE(SUM(p.provider_fee) FILTER (WHERE o.placed_at::date BETWEEN $3 AND $4), 0)::numeric(14,2)::text AS previous
           FROM payments p JOIN orders o ON o.id = p.order_id
           WHERE p.status = 'succeeded'`, [from, to, previousFrom, previousTo]),
  ]);
  // Return raw period values; report assembly and percentage deltas live in the service layer.
  return { current: orderRows[0] ?? { revenue: "0", cogs: "0" }, expenses: expenseRows[0], fees: feeRows[0] };
}

export async function getSalesReport({ from, to, previousFrom, previousTo, granularity }) {
  const { rows } = await query(
    `SELECT to_char(date_trunc($1, o.placed_at AT TIME ZONE 'Asia/Colombo'), CASE WHEN $1 = 'month' THEN 'YYYY-MM' ELSE 'YYYY-MM-DD' END) AS date,
            COUNT(DISTINCT o.id)::int AS orders,
            COALESCE(SUM(o.subtotal), 0)::numeric(14,2)::text AS "grossSales",
            COALESCE(SUM(o.discount_amount), 0)::numeric(14,2)::text AS discounts,
            COALESCE(SUM(o.subtotal - o.discount_amount), 0)::numeric(14,2)::text AS "netRevenue",
            COALESCE(AVG(o.total), 0)::numeric(14,2)::text AS aov
     FROM orders o WHERE o.status::text = ANY($2::text[]) AND o.placed_at::date BETWEEN $3 AND $4
     GROUP BY 1 ORDER BY 1`, [granularity, REPORTABLE_ORDER_STATUSES, from, to]);
  const { rows: prev } = await query(
    `SELECT COALESCE(SUM(o.subtotal), 0)::numeric(14,2)::text AS gross_revenue, COUNT(*)::int AS order_count,
            COALESCE(AVG(o.total), 0)::numeric(14,2)::text AS average_order_value
     FROM orders o WHERE o.status::text = ANY($1::text[]) AND o.placed_at::date BETWEEN $2 AND $3`,
    [REPORTABLE_ORDER_STATUSES, previousFrom, previousTo]);
  const { rows: channel } = await query(
    `SELECT COALESCE(o.delivery_method, 'unknown') AS channel, COUNT(*)::int AS count, COALESCE(SUM(o.total), 0)::numeric(14,2)::text AS amount
     FROM orders o WHERE o.status::text = ANY($1::text[]) AND o.placed_at::date BETWEEN $2 AND $3
     GROUP BY 1 ORDER BY SUM(o.total) DESC LIMIT 1`, [REPORTABLE_ORDER_STATUSES, from, to]);
  const [{ rows: categories }, { rows: methods }] = await Promise.all([
    query(`SELECT c.name AS category, COALESCE(SUM(oi.line_total),0)::numeric(14,2)::text AS amount
           FROM orders o JOIN order_items oi ON oi.order_id=o.id LEFT JOIN products p ON p.id=oi.product_id LEFT JOIN categories c ON c.id=p.category_id
           WHERE o.status::text = ANY($1::text[]) AND o.placed_at::date BETWEEN $2 AND $3 GROUP BY c.name ORDER BY SUM(oi.line_total) DESC`, [REPORTABLE_ORDER_STATUSES, from, to]),
    query(`SELECT p.provider AS method, COALESCE(SUM(p.amount),0)::numeric(14,2)::text AS amount
           FROM payments p JOIN orders o ON o.id=p.order_id WHERE p.status='succeeded' AND o.placed_at::date BETWEEN $1 AND $2
           GROUP BY p.provider ORDER BY SUM(p.amount) DESC`, [from, to]),
  ]);
  const current = rows.reduce((acc, row) => ({
    grossRevenue: acc.grossRevenue + Number(row.grossSales), orderCount: acc.orderCount + row.orders,
    netRevenue: acc.netRevenue + Number(row.netRevenue),
  }), { grossRevenue: 0, orderCount: 0, netRevenue: 0 });
  const prevRow = prev[0] ?? {};
  return {
    current, previous: { grossRevenue: Number(prevRow.gross_revenue ?? 0), orderCount: Number(prevRow.order_count ?? 0), averageOrderValue: Number(prevRow.average_order_value ?? 0) },
    rows, topChannel: channel[0] ?? null,
    byCategory: categories.map((row) => ({ ...row, amount: Number(row.amount) })),
    byPaymentMethod: methods.map((row) => ({ ...row, amount: Number(row.amount) })),
  };
}

export async function getProductProfitabilityReport({ from, to, previousFrom, previousTo, search, limit, offset }) {
  const searchParams = search ? [`%${search.replace(/[\\%_]/g, "\\$&")}%`] : [];
  const whereSearch = search ? `AND (oi.product_name ILIKE $5 OR oi.sku ILIKE $5)` : "";
  const countSearch = search ? `AND (oi.product_name ILIKE $4 OR oi.sku ILIKE $4)` : "";
  const { rows } = await query(
    `SELECT oi.product_id, oi.variant_id, oi.product_name, oi.sku, c.name AS category,
            SUM(oi.quantity)::int AS units,
            SUM(oi.line_total)::numeric(14,2)::text AS revenue,
            SUM(oi.quantity * COALESCE(oi.unit_cost,0))::numeric(14,2)::text AS cogs,
            (SUM(oi.line_total) - SUM(oi.quantity * COALESCE(oi.unit_cost,0)))::numeric(14,2)::text AS profit,
            CASE WHEN SUM(oi.line_total)=0 THEN 0 ELSE ROUND(((SUM(oi.line_total)-SUM(oi.quantity*COALESCE(oi.unit_cost,0)))/SUM(oi.line_total))*100,2) END AS "marginPct"
     FROM orders o JOIN order_items oi ON oi.order_id=o.id LEFT JOIN products p ON p.id=oi.product_id LEFT JOIN categories c ON c.id=p.category_id
     WHERE o.status::text=ANY($1::text[]) AND o.placed_at::date BETWEEN $2 AND $3 ${whereSearch}
     GROUP BY oi.product_id,oi.variant_id,oi.product_name,oi.sku,c.name ORDER BY SUM(oi.line_total) DESC LIMIT $4 OFFSET $${search ? 6 : 5}`,
    [REPORTABLE_ORDER_STATUSES, from, to, limit, ...searchParams, offset]);
  const [{ rows: totals }, { rows: previous }, { rows: count }] = await Promise.all([
    query(`SELECT COALESCE(SUM(oi.line_total),0)::numeric(14,2)::text AS revenue,
                  COALESCE(SUM(oi.quantity*COALESCE(oi.unit_cost,0)),0)::numeric(14,2)::text AS cogs,
                  COUNT(DISTINCT oi.product_id)::int AS products,
                  COUNT(DISTINCT oi.product_id) FILTER (WHERE oi.line_total < oi.quantity*COALESCE(oi.unit_cost,0))::int AS losses
           FROM orders o JOIN order_items oi ON oi.order_id=o.id WHERE o.status::text=ANY($1::text[]) AND o.placed_at::date BETWEEN $2 AND $3`, [REPORTABLE_ORDER_STATUSES, from, to]),
    query(`SELECT COALESCE(SUM(oi.line_total),0)::numeric(14,2)::text AS revenue FROM orders o JOIN order_items oi ON oi.order_id=o.id WHERE o.status::text=ANY($1::text[]) AND o.placed_at::date BETWEEN $2 AND $3`, [REPORTABLE_ORDER_STATUSES, previousFrom, previousTo]),
    query(`SELECT COUNT(DISTINCT oi.product_id)::int AS total FROM orders o JOIN order_items oi ON oi.order_id=o.id WHERE o.status::text=ANY($1::text[]) AND o.placed_at::date BETWEEN $2 AND $3 ${countSearch}`, [REPORTABLE_ORDER_STATUSES, from, to, ...searchParams]),
  ]);
  return { rows, totals: totals[0], previousRevenue: Number(previous[0]?.revenue ?? 0), total: count[0]?.total ?? 0 };
}

export async function findExpenseById(id, executor = query) {
  const { rows } = await execute(executor,
    `SELECT e.id, e.category_id, c.name AS category_name, e.beneficiary, e.description,
            e.amount, to_char(e.expense_date, 'YYYY-MM-DD') AS expense_date, e.payment_method, e.reference_no, e.notes,
            e.created_at, e.updated_at
     FROM expenses e JOIN expense_categories c ON c.id = e.category_id
     WHERE e.id = $1`,
    [id]
  );
  return rows[0] ?? null;
}

export async function insertExpense(data, createdBy, executor) {
  const { rows } = await execute(executor,
    `INSERT INTO expenses (category_id, beneficiary, description, amount, expense_date, payment_method, reference_no, notes, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
    [data.category_id, data.beneficiary, data.description, data.amount, data.expense_date, data.payment_method, data.reference_no, data.notes, createdBy]
  );
  return rows[0];
}

export async function updateExpense(id, data, executor) {
  const entries = Object.entries(data);
  const safeEntries = entries.filter(([key]) => expenseColumns.has(key));
  const values = safeEntries.map(([, value]) => value);
  const setters = safeEntries.map(([key], index) => `${key} = $${index + 1}`).join(", ");
  const { rows } = await execute(executor,
    `UPDATE expenses SET ${setters} WHERE id = $${values.length + 1} RETURNING *`,
    [...values, id]
  );
  return rows[0] ?? null;
}

export async function deleteExpense(id, executor) {
  const { rows } = await execute(executor, "DELETE FROM expenses WHERE id = $1 RETURNING id", [id]);
  return rows[0] ?? null;
}

export async function listCategories({ includeInactive = false } = {}, executor = query) {
  const { rows } = await execute(executor,
    `SELECT c.id, c.name, c.is_active, c.created_at, c.updated_at,
            COUNT(e.id)::int AS expense_count
     FROM expense_categories c LEFT JOIN expenses e ON e.category_id = c.id
     ${includeInactive ? "" : "WHERE c.is_active = TRUE"}
     GROUP BY c.id ORDER BY c.name`
  );
  return rows;
}

export async function findCategoryById(id, executor = query) {
  const { rows } = await execute(executor, "SELECT id, name, is_active FROM expense_categories WHERE id = $1", [id]);
  return rows[0] ?? null;
}

export async function findCategoryByName(name, executor = query) {
  const { rows } = await execute(executor, "SELECT id, name, is_active FROM expense_categories WHERE lower(name) = lower($1)", [name]);
  return rows[0] ?? null;
}

export async function insertCategory({ name }, executor) {
  const { rows } = await execute(executor, "INSERT INTO expense_categories (name) VALUES ($1) RETURNING id, name, is_active", [name]);
  return rows[0];
}

export async function deactivateCategory(id, executor) {
  const { rows } = await execute(executor, "UPDATE expense_categories SET is_active = FALSE WHERE id = $1 AND is_active = TRUE RETURNING id, name, is_active", [id]);
  return rows[0] ?? null;
}

export async function activateCategory(id, executor) {
  const { rows } = await execute(executor, "UPDATE expense_categories SET is_active = TRUE WHERE id = $1 RETURNING id, name, is_active", [id]);
  return rows[0] ?? null;
}

// Product-cost SQL follows the supplied database DDL. stock.unit_cost is the
// only current cost snapshot; stock_movements records received stock-in events.
const PRODUCT_COST_BASE = `
  SELECT p.id AS "productId", p.category_id AS "categoryId", p.deleted_at AS "deletedAt",
         p.is_active AS "productIsActive", v.is_active AS "variantIsActive",
         p.name AS "productName", c.name AS "categoryName",
         v.id AS "variantId", v.sku, v.size, col.name AS color,
         CASE WHEN received."unitsBought" > 0 AND s.unit_cost > 0 THEN s.unit_cost::numeric(10,2) END AS current_cost,
         NULL::numeric(10,2) AS average_cost,
         NULL::text AS "lotLabel", NULL::text AS "sourceCountry", received."receivedDate",
         COALESCE(received."unitsBought", 0)::int AS "unitsBought",
         COALESCE(s.quantity_on_hand, 0)::int AS "unitsInStock",
         COALESCE(s.quantity_reserved, 0)::int AS "reservedQuantity",
         p.price::numeric(10,2)::text AS "regularPrice",
         p.sale_price::numeric(10,2)::text AS "salePrice",
         NULL::text AS "priceOverride",
         COALESCE(p.sale_price, p.price)::numeric(10,2)::text AS "sellingPrice"
  FROM product_variants v
  JOIN products p ON p.id = v.product_id
  JOIN categories c ON c.id = p.category_id
  JOIN colors col ON col.id = v.color_id
  LEFT JOIN stock s ON s.variant_id = v.id
  LEFT JOIN LATERAL (
    SELECT COALESCE(SUM(sm.quantity_change) FILTER (WHERE sm.type = 'stock_in' AND sm.quantity_change > 0), 0)::int AS "unitsBought",
           to_char((MAX(sm.created_at) FILTER (WHERE sm.type = 'stock_in' AND sm.quantity_change > 0)) AT TIME ZONE 'Asia/Colombo', 'YYYY-MM-DD') AS "receivedDate"
    FROM stock_movements sm
    WHERE sm.variant_id = v.id
  ) received ON TRUE
`;

const PRODUCT_COST_SORT_COLUMNS = {
  productName: '"productName"',
  currentUnitCost: '"currentUnitCost"::numeric',
  sellingPrice: '"sellingPrice"::numeric',
  marginPct: '"marginPct"::numeric',
  unitsInStock: '"unitsInStock"',
};

function productCostFilters(filters, paramOffset = 0) {
  const clauses = [];
  const params = [];
  const add = (value) => { params.push(value); return `$${params.length + paramOffset}`; };
  clauses.push('"deletedAt" IS NULL');
  if (!filters.includeInactive) clauses.push('"productIsActive" = TRUE AND "variantIsActive" = TRUE');
  if (filters.categoryId) clauses.push(`"categoryId" = ${add(filters.categoryId)}`);
  if (filters.variantId) clauses.push(`"variantId" = ${add(filters.variantId)}`);
  if (filters.search) {
    const escaped = `%${filters.search.replace(/[\\%_]/g, "\\$&")}%`;
    const value = add(escaped);
    clauses.push(`("productName" ILIKE ${value} OR sku ILIKE ${value})`);
  }
  if (filters.missingCost !== undefined) clauses.push(filters.missingCost ? 'NOT "hasCost"' : '"hasCost"');
  if (filters.flag) clauses.push(`flags @> ARRAY[${add(filters.flag)}]::text[]`);
  return { where: clauses.length ? `WHERE ${clauses.join(" AND ")}` : "", params };
}

export async function listProductCosts(filters, { page, limit, offset, sort, order, marginThreshold }) {
  const { where, params } = productCostFilters(filters, 1);
  const direction = order === "desc" ? "DESC" : "ASC";
  const sortColumn = PRODUCT_COST_SORT_COLUMNS[sort] ?? PRODUCT_COST_SORT_COLUMNS.productName;
  const limitParam = `$${params.length + 2}`;
  const offsetParam = `$${params.length + 3}`;
  const sql = `
    WITH base AS (${PRODUCT_COST_BASE}),
    cost_rows AS (
      SELECT base.*,
             current_cost::numeric(10,2)::text AS "currentUnitCost",
             average_cost::numeric(10,2)::text AS "averageUnitCost",
             CASE WHEN current_cost IS NULL THEN NULL::numeric(10,2)::text
                  ELSE ("sellingPrice"::numeric - current_cost)::numeric(10,2)::text END AS "profitPerUnit",
             CASE WHEN current_cost IS NULL OR current_cost <= 0 OR "sellingPrice"::numeric = 0 THEN NULL::numeric(7,2)::text
                  ELSE ROUND((("sellingPrice"::numeric - current_cost) / "sellingPrice"::numeric) * 100, 2)::numeric(7,2)::text END AS "marginPct",
             (current_cost IS NOT NULL AND current_cost > 0) AS "hasCost",
             ARRAY_REMOVE(ARRAY[
               CASE WHEN current_cost IS NULL OR current_cost <= 0 THEN 'missing_cost'::text END,
               CASE WHEN current_cost > 0 AND "sellingPrice"::numeric < current_cost THEN 'loss'::text END,
               CASE WHEN current_cost > 0 AND "sellingPrice"::numeric > 0
                         AND ROUND((("sellingPrice"::numeric - current_cost) / "sellingPrice"::numeric) * 100, 2) < $1
                    THEN 'low_margin'::text END
             ], NULL) AS flags
      FROM base
    ),
    filtered AS (SELECT * FROM cost_rows ${where}),
    summary AS (
      SELECT COUNT(*)::int AS total_variants,
             COUNT(*) FILTER (WHERE "hasCost")::int AS with_cost_count,
             COUNT(*) FILTER (WHERE NOT "hasCost")::int AS missing_cost_count,
             COUNT(*) FILTER (WHERE flags @> ARRAY['loss']::text[])::int AS loss_count,
             AVG(NULLIF("marginPct", '')::numeric)::numeric(7,2)::text AS average_margin_pct
      FROM filtered
    ),
    page_rows AS (
      SELECT * FROM filtered
      ORDER BY "hasCost" ASC, ${sortColumn} ${direction} NULLS LAST, "productName" ASC, "variantId" ASC
      LIMIT ${limitParam} OFFSET ${offsetParam}
    )
    SELECT json_build_object(
             'totalVariants', summary.total_variants,
             'withCostCount', summary.with_cost_count,
             'missingCostCount', summary.missing_cost_count,
             'lossCount', summary.loss_count,
             'averageMarginPct', summary.average_margin_pct
           ) AS summary,
           COALESCE(json_agg(to_jsonb(page_rows) - 'hasCost' - 'current_cost' - 'average_cost' - 'categoryId' - 'deletedAt' - 'productIsActive' - 'variantIsActive') FILTER (WHERE page_rows."variantId" IS NOT NULL), '[]'::json) AS rows
    FROM summary LEFT JOIN page_rows ON TRUE
    GROUP BY summary.total_variants, summary.with_cost_count, summary.missing_cost_count, summary.loss_count, summary.average_margin_pct`;
  const { rows } = await query(sql, [marginThreshold, ...params, limit, offset]);
  return { summary: rows[0]?.summary ?? {}, rows: rows[0]?.rows ?? [] };
}

export async function findProductCostByVariantId(variantId, marginThreshold) {
  const result = await listProductCosts({ variantId, includeInactive: true }, {
    page: 1, limit: 1, offset: 0, sort: "productName", order: "asc", marginThreshold,
  });
  if (!result.rows[0]) return null;
  const lots = await listProductCostReceipts(variantId);
  return { ...result.rows[0], lots };
}

export async function listProductCostReceipts(variantId, executor = query) {
  const { rows } = await execute(executor,
    `SELECT CASE WHEN sm.reference_type = 'purchase_order' THEN sm.reference_id END AS "purchaseOrderId",
            NULL::text AS "lotLabel", NULL::text AS "sourceCountry",
            to_char(sm.created_at AT TIME ZONE 'Asia/Colombo', 'YYYY-MM-DD') AS "receivedDate",
            sm.quantity_change::int AS "receivedQuantity",
            NULL::text AS "unitCost", NULL::text AS "supplierName"
     FROM stock_movements sm
     WHERE sm.variant_id = $1 AND sm.type = 'stock_in' AND sm.quantity_change > 0
     ORDER BY sm.created_at DESC, sm.id DESC`,
    [variantId]
  );
  return rows;
}

export async function findCurrentUnitCost(variantId, executor = query) {
  const { rows } = await execute(executor,
    `SELECT CASE WHEN s.unit_cost > 0 AND EXISTS (
                  SELECT 1 FROM stock_movements sm
                  WHERE sm.variant_id = s.variant_id AND sm.type = 'stock_in' AND sm.quantity_change > 0
                ) THEN s.unit_cost::numeric(10,2)::text END AS current_unit_cost
     FROM stock s WHERE s.variant_id = $1`,
    [variantId]
  );
  return rows[0]?.current_unit_cost ?? null;
}

export async function findCurrentUnitCosts(variantIds, executor = query) {
  if (!variantIds.length) return [];
  const { rows } = await execute(executor,
    `SELECT s.variant_id,
            CASE WHEN s.unit_cost > 0 AND EXISTS (
                   SELECT 1 FROM stock_movements sm
                   WHERE sm.variant_id = s.variant_id AND sm.type = 'stock_in' AND sm.quantity_change > 0
                 ) THEN s.unit_cost::numeric(10,2)::text END AS current_unit_cost
     FROM stock s WHERE s.variant_id = ANY($1::int[])`,
    [variantIds]
  );
  return rows;
}
