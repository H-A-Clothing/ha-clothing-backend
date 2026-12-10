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

// Report SQL is intentionally isolated here; replace each aggregation with v_* views
// when feature/m7-financial-views is merged.
const REPORT_MONEY = "numeric(20,2)::text";
function reportDateColumn(value) {
  if (value !== "placed_at") throw new TypeError("Unsupported finance report date column");
  return value;
}

export async function getReportTotals({ from, to, statuses, orderDateColumn }) {
  const dateColumn = reportDateColumn(orderDateColumn);
  const { rows } = await query(`SELECT
    COALESCE(SUM(o.subtotal),0)::${REPORT_MONEY} AS gross_sales,
    COALESCE(SUM(o.discount_amount),0)::${REPORT_MONEY} AS discounts,
    COUNT(DISTINCT o.id)::int AS order_count,
    COALESCE(ROUND(SUM(o.subtotal-o.discount_amount)/NULLIF(COUNT(DISTINCT o.id),0),2),0)::${REPORT_MONEY} AS average_order_value,
    COALESCE((SELECT SUM(oi.unit_cost*oi.quantity) FROM order_items oi JOIN orders x ON x.id=oi.order_id WHERE x.status::text=ANY($3::text[]) AND x.${dateColumn}::date BETWEEN $1 AND $2),0)::${REPORT_MONEY} AS cogs,
    COALESCE((SELECT COUNT(*) FROM order_items oi JOIN orders x ON x.id=oi.order_id WHERE x.status::text=ANY($3::text[]) AND x.${dateColumn}::date BETWEEN $1 AND $2 AND COALESCE(oi.unit_cost,0)=0),0)::int AS missing_cost_count,
    COALESCE((SELECT SUM(p.provider_fee) FROM payments p JOIN orders x ON x.id=p.order_id WHERE x.status::text=ANY($3::text[]) AND p.status='succeeded' AND x.${dateColumn}::date BETWEEN $1 AND $2),0)::${REPORT_MONEY} AS payment_fees,
    COALESCE((SELECT SUM(e.amount) FROM expenses e WHERE e.expense_date BETWEEN $1 AND $2),0)::${REPORT_MONEY} AS expenses
   FROM orders o WHERE o.status::text=ANY($3::text[]) AND o.${dateColumn}::date BETWEEN $1 AND $2`, [from,to,statuses]);
  return rows[0];
}

export async function getExpenseReportGroups({ from, to }) {
  const { rows } = await query(`SELECT ec.name, COALESCE(SUM(e.amount),0)::${REPORT_MONEY} AS amount
    FROM expenses e JOIN expense_categories ec ON ec.id=e.category_id
    WHERE e.expense_date BETWEEN $1 AND $2 GROUP BY ec.id,ec.name ORDER BY ec.name`, [from,to]);
  return rows;
}

export async function getSalesReportRows({ from, to, statuses, orderDateColumn }, granularity) {
  const dateColumn = reportDateColumn(orderDateColumn);
  const dateTrunc = granularity === "month" ? "month" : granularity === "week" ? "week" : "day";
  const { rows } = await query(`SELECT to_char(date_trunc('${dateTrunc}',o.${dateColumn}),'YYYY-MM-DD') AS date,
      COUNT(DISTINCT o.id)::int AS orders,
      COALESCE(SUM(o.subtotal),0)::${REPORT_MONEY} AS gross_sales,
      COALESCE(SUM(o.discount_amount),0)::${REPORT_MONEY} AS discounts,
      COALESCE(SUM(o.subtotal-o.discount_amount),0)::${REPORT_MONEY} AS net_revenue,
      COALESCE(ROUND(SUM(o.subtotal-o.discount_amount)/NULLIF(COUNT(DISTINCT o.id),0),2),0)::${REPORT_MONEY} AS aov
    FROM orders o WHERE o.status::text=ANY($3::text[]) AND o.${dateColumn}::date BETWEEN $1 AND $2
    GROUP BY date_trunc('${dateTrunc}',o.${dateColumn}) ORDER BY date_trunc('${dateTrunc}',o.${dateColumn})`, [from,to,statuses]);
  return rows;
}

export async function getFinancialTrendRows({ from, to, statuses, orderDateColumn }, executor = query) {
  const dateColumn = reportDateColumn(orderDateColumn);
  const { rows } = await execute(executor, `WITH calendar AS (
      SELECT generate_series($1::date, $2::date, INTERVAL '1 day')::date AS report_date
    ), sales AS (
      SELECT o.${dateColumn}::date AS report_date,
        SUM(o.subtotal - o.discount_amount) AS net_revenue
      FROM orders o
      WHERE o.status::text = ANY($3::text[])
        AND o.${dateColumn}::date BETWEEN $1 AND $2
      GROUP BY o.${dateColumn}::date
    ), costs AS (
      SELECT o.${dateColumn}::date AS report_date,
        SUM(oi.unit_cost * oi.quantity) AS cogs,
        COUNT(*) FILTER (WHERE COALESCE(oi.unit_cost, 0) = 0)::int AS missing_cost_count
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
      WHERE o.status::text = ANY($3::text[])
        AND o.${dateColumn}::date BETWEEN $1 AND $2
      GROUP BY o.${dateColumn}::date
    ), fees AS (
      SELECT o.${dateColumn}::date AS report_date,
        SUM(p.provider_fee) AS payment_fees
      FROM payments p
      JOIN orders o ON o.id = p.order_id
      WHERE p.status = 'succeeded'
        AND o.status::text = ANY($3::text[])
        AND o.${dateColumn}::date BETWEEN $1 AND $2
      GROUP BY o.${dateColumn}::date
    ), expenses AS (
      SELECT e.expense_date AS report_date, SUM(e.amount) AS operating_expenses
      FROM expenses e
      WHERE e.expense_date BETWEEN $1 AND $2
      GROUP BY e.expense_date
    )
    SELECT to_char(calendar.report_date, 'YYYY-MM-DD') AS date,
      COALESCE(sales.net_revenue, 0)::${REPORT_MONEY} AS net_revenue,
      COALESCE(costs.cogs, 0)::${REPORT_MONEY} AS cogs,
      COALESCE(expenses.operating_expenses, 0)::${REPORT_MONEY} AS operating_expenses,
      COALESCE(fees.payment_fees, 0)::${REPORT_MONEY} AS payment_fees,
      COALESCE(costs.missing_cost_count, 0)::int AS missing_cost_count
    FROM calendar
    LEFT JOIN sales ON sales.report_date = calendar.report_date
    LEFT JOIN costs ON costs.report_date = calendar.report_date
    LEFT JOIN fees ON fees.report_date = calendar.report_date
    LEFT JOIN expenses ON expenses.report_date = calendar.report_date
    ORDER BY calendar.report_date`, [from, to, statuses]);
  return rows;
}

export async function getSalesReportBreakdowns({ from, to, statuses, orderDateColumn }) {
  const dateColumn = reportDateColumn(orderDateColumn);
  const [categories, methods] = await Promise.all([
    query(`SELECT c.name AS category,COALESCE(SUM(oi.line_total),0)::${REPORT_MONEY} AS amount
      FROM order_items oi JOIN orders o ON o.id=oi.order_id
      LEFT JOIN product_variants v ON v.id=oi.variant_id
      LEFT JOIN products p ON p.id=COALESCE(oi.product_id,v.product_id)
      LEFT JOIN categories c ON c.id=p.category_id
      WHERE o.status::text=ANY($3::text[]) AND o.${dateColumn}::date BETWEEN $1 AND $2
      GROUP BY c.id,c.name ORDER BY c.name`, [from,to,statuses]),
    query(`SELECT p.provider AS method,COALESCE(SUM(p.amount),0)::${REPORT_MONEY} AS amount
      FROM payments p JOIN orders o ON o.id=p.order_id
      WHERE p.status='succeeded' AND o.status::text=ANY($3::text[]) AND o.${dateColumn}::date BETWEEN $1 AND $2
      GROUP BY p.provider ORDER BY p.provider`, [from,to,statuses]),
  ]);
  return { categories: categories.rows, methods: methods.rows };
}

export async function getProductReportTotals({ from, to, statuses, orderDateColumn }) {
  const dateColumn = reportDateColumn(orderDateColumn);
  const { rows } = await query(`SELECT
      COALESCE(SUM(oi.line_total),0)::${REPORT_MONEY} AS revenue,
      COALESCE(SUM(oi.unit_cost*oi.quantity),0)::${REPORT_MONEY} AS cogs,
      COUNT(DISTINCT COALESCE(oi.product_id,v.product_id)) FILTER(WHERE oi.line_total-COALESCE(oi.unit_cost*oi.quantity,0)<0)::int AS loss_maker_count,
      COUNT(*) FILTER(WHERE COALESCE(oi.unit_cost,0)=0)::int AS missing_cost_count
    FROM order_items oi JOIN orders o ON o.id=oi.order_id LEFT JOIN product_variants v ON v.id=oi.variant_id
    WHERE o.status::text=ANY($3::text[]) AND o.${dateColumn}::date BETWEEN $1 AND $2`, [from,to,statuses]);
  return rows[0];
}

export async function getProductReportRows(filters, statuses, orderDateColumn) {
  const dateColumn = reportDateColumn(orderDateColumn);
  const orderBy = {
    profit_asc: "profit ASC NULLS LAST, product_name",
    profit_desc: "profit DESC NULLS LAST, product_name",
    revenue_desc: "revenue DESC, product_name",
    units_desc: "units DESC, product_name",
  }[filters.sort] ?? "profit ASC NULLS LAST, product_name";
  const search = filters.search ? `%${filters.search.replace(/[\\%_]/g,"\\$&")}%` : "";
  const [{ rows },count] = await Promise.all([
    query(`WITH product_rows AS (
      SELECT COALESCE(oi.product_id,v.product_id) AS product_id,oi.variant_id,
        COALESCE(p.name,oi.product_name) AS product_name,oi.sku,c.name AS category,
        COALESCE(SUM(oi.quantity),0)::int AS units,
        COALESCE(SUM(oi.line_total),0)::numeric(20,2) AS revenue,
        COALESCE(SUM(oi.unit_cost*oi.quantity),0)::${REPORT_MONEY} AS cogs,
        (COALESCE(SUM(oi.line_total),0)-COALESCE(SUM(oi.unit_cost*oi.quantity),0))::numeric(20,2) AS profit,
        COUNT(*) FILTER(WHERE COALESCE(oi.unit_cost,0)=0)::int AS missing_cost_count
      FROM order_items oi JOIN orders o ON o.id=oi.order_id
      LEFT JOIN product_variants v ON v.id=oi.variant_id
      LEFT JOIN products p ON p.id=COALESCE(oi.product_id,v.product_id)
      LEFT JOIN categories c ON c.id=p.category_id
      WHERE o.status::text=ANY($1::text[]) AND o.${dateColumn}::date BETWEEN $2 AND $3
        AND ($4::int IS NULL OR p.category_id=$4)
        AND ($5='' OR COALESCE(p.name,oi.product_name) ILIKE $6 ESCAPE '\\' OR COALESCE(oi.sku,'') ILIKE $6 ESCAPE '\\')
      GROUP BY COALESCE(oi.product_id,v.product_id),oi.variant_id,COALESCE(p.name,oi.product_name),oi.sku,c.name
    )
    SELECT * FROM product_rows ORDER BY ${orderBy} LIMIT $7 OFFSET $8`, [statuses,filters.from,filters.to,filters.categoryId,filters.search,search,filters.limit,filters.offset]),
    query(`SELECT COUNT(*)::int AS total FROM (
      SELECT COALESCE(oi.product_id,v.product_id),oi.variant_id,COALESCE(p.name,oi.product_name),oi.sku,c.name
      FROM order_items oi JOIN orders o ON o.id=oi.order_id
      LEFT JOIN product_variants v ON v.id=oi.variant_id
      LEFT JOIN products p ON p.id=COALESCE(oi.product_id,v.product_id)
      LEFT JOIN categories c ON c.id=p.category_id
      WHERE o.status::text=ANY($1::text[]) AND o.${dateColumn}::date BETWEEN $2 AND $3
        AND ($4::int IS NULL OR p.category_id=$4)
        AND ($5='' OR COALESCE(p.name,oi.product_name) ILIKE $6 ESCAPE '\\' OR COALESCE(oi.sku,'') ILIKE $6 ESCAPE '\\')
      GROUP BY COALESCE(oi.product_id,v.product_id),oi.variant_id,COALESCE(p.name,oi.product_name),oi.sku,c.name
    ) grouped`, [statuses,filters.from,filters.to,filters.categoryId,filters.search,search]),
  ]);
  return { rows, total: count.rows[0].total };
}

// Purchase-order and lot tables are absent from this branch's migrations. Keep
// the data access isolated so it can be wired when Member 5 merges those tables.
export async function getLotReportRows() { return { rows: [], total: 0 }; }

const PRODUCT_COST_SORTS = {
  productName: "product_name", currentUnitCost: '"currentUnitCost"', sellingPrice: '"sellingPrice"',
  marginPct: '"marginPct"', unitsInStock: '"unitsInStock"',
};

export async function listProductCosts(filters, { page, limit, offset, sort, order, marginThreshold }) {
  const values = [marginThreshold];
  const clauses = ["p.deleted_at IS NULL"];
  if (!filters.includeInactive) clauses.push("p.is_active = TRUE AND v.is_active = TRUE");
  const add = (value) => { values.push(value); return "$" + values.length; };
  if (filters.categoryId) clauses.push("p.category_id = " + add(filters.categoryId));
  if (filters.variantId) clauses.push("v.id = " + add(filters.variantId));
  if (filters.search) {
    const param = add("%" + filters.search.replace(/[\\%_]/g, "\\$&") + "%");
    clauses.push("(p.name ILIKE " + param + " OR v.sku ILIKE " + param + ")");
  }
  const where = clauses.join(" AND ");
  const sortBy = PRODUCT_COST_SORTS[sort] ?? PRODUCT_COST_SORTS.productName;
  const direction = order === "desc" ? "DESC" : "ASC";
  const base = `SELECT p.id AS product_id, p.name AS product_name, c.name AS category, p.category_id,
      v.id AS variant_id, v.sku, col.name AS color, v.size,
      CASE WHEN s.unit_cost > 0 AND EXISTS (SELECT 1 FROM stock_movements sm WHERE sm.variant_id=v.id AND sm.type='stock_in' AND sm.quantity_change>0) THEN s.unit_cost::numeric(12,2)::text END AS "currentUnitCost",
      COALESCE(p.sale_price,p.price)::numeric(12,2)::text AS "sellingPrice",
      COALESCE(s.quantity_on_hand,0)::int AS "unitsInStock", COALESCE(s.quantity_reserved,0)::int AS "reservedQuantity"
    FROM product_variants v JOIN products p ON p.id=v.product_id JOIN categories c ON c.id=p.category_id
    JOIN colors col ON col.id=v.color_id LEFT JOIN stock s ON s.variant_id=v.id WHERE ${where}`;
  const [{ rows }, { rows: countRows }] = await Promise.all([
    query(`WITH cost_base AS (${base}), costs AS (
       SELECT cost_base.*,
         CASE WHEN "currentUnitCost" IS NULL OR "sellingPrice"::numeric=0 THEN NULL ELSE ROUND((("sellingPrice"::numeric-"currentUnitCost"::numeric)/"sellingPrice"::numeric)*100,2) END AS "marginPct",
         CASE WHEN "currentUnitCost" IS NULL THEN ARRAY['missing_cost']::text[]
              WHEN "sellingPrice"::numeric < "currentUnitCost"::numeric THEN ARRAY['loss']::text[]
              WHEN "sellingPrice"::numeric > 0 AND ROUND((("sellingPrice"::numeric-"currentUnitCost"::numeric)/"sellingPrice"::numeric)*100,2) < $1 THEN ARRAY['low_margin']::text[]
              ELSE ARRAY[]::text[] END AS flags
       FROM cost_base)
       SELECT *, COUNT(*) OVER()::int AS total_variants FROM costs
       WHERE ($${values.length + 1}::boolean IS NULL OR ("currentUnitCost" IS NULL) = $${values.length + 1})
       AND ($${values.length + 2}::text IS NULL OR flags @> ARRAY[$${values.length + 2}]::text[])
       ORDER BY ${sortBy} ${direction} NULLS LAST, product_name ASC, variant_id ASC
       LIMIT $${values.length + 3} OFFSET $${values.length + 4}`,
      [...values, filters.missingCost ?? null, filters.flag ?? null, limit, offset]),
    query(`WITH cost_base AS (${base}) SELECT COUNT(*)::int AS total_variants,
       COUNT(*) FILTER (WHERE "currentUnitCost" IS NOT NULL)::int AS with_cost_count,
       COUNT(*) FILTER (WHERE "currentUnitCost" IS NULL)::int AS missing_cost_count
       FROM cost_base`, values),
  ]);
  const summary = countRows[0] ?? {};
  const total = rows[0]?.total_variants ?? summary.total_variants ?? 0;
  return { rows: rows.map(({ total_variants, ...row }) => row), summary: { ...summary, totalVariants: Number(total), averageMarginPct: null } };
}

export async function findProductCostByVariantId(variantId, marginThreshold) {
  const result = await listProductCosts({ variantId, includeInactive: true }, { page: 1, limit: 1, offset: 0, sort: "productName", order: "asc", marginThreshold });
  return result.rows[0] ?? null;
}

export async function findCurrentUnitCost(variantId, executor = query) {
  const { rows } = await execute(executor, `SELECT CASE WHEN s.unit_cost > 0 AND EXISTS (
      SELECT 1 FROM stock_movements sm WHERE sm.variant_id=s.variant_id AND sm.type='stock_in' AND sm.quantity_change>0)
      THEN s.unit_cost::numeric(12,2)::text END AS current_unit_cost FROM stock s WHERE s.variant_id=$1`, [variantId]);
  return rows[0]?.current_unit_cost ?? null;
}

export async function findCurrentUnitCosts(variantIds, executor = query) {
  if (!variantIds.length) return [];
  const { rows } = await execute(executor, `SELECT s.variant_id,
      CASE WHEN s.unit_cost > 0 AND EXISTS (SELECT 1 FROM stock_movements sm WHERE sm.variant_id=s.variant_id AND sm.type='stock_in' AND sm.quantity_change>0)
      THEN s.unit_cost::numeric(12,2)::text END AS current_unit_cost FROM stock s WHERE s.variant_id=ANY($1::int[])`, [variantIds]);
  return rows;
}
