// Finance business rules. Keep validation and multi-step writes inside service functions.
import { withTransaction } from "../../config/database.js";
import { AppError } from "../../utils/errors.js";
import * as repo from "./finance.repository.js";
import { parseExpenseListQuery, parseProductCostListQuery, validateCategory, validateExpense } from "./finance.validation.js";

// Product-cost reporting constants. Keep here because this checkout has no
// shared constants module.
export const COST_RULE = "latest_received";
export const LOW_MARGIN_THRESHOLD = 20;
export const PRODUCT_COST_CURRENCY = "LKR";
export const PRODUCT_COST_GAPS = [
  "Current unit cost uses stock.unit_cost, which the supplied DDL defines as the inventory valuation cost; the DDL has no per-receipt cost history to independently verify the latest-lot rule",
  "The supplied DDL has no purchase_orders, purchase_order_items, or suppliers tables; averageUnitCost, per-receipt unitCost, supplierName, lotLabel, and sourceCountry are unavailable",
  "Units bought and latest received date are derived from positive stock_movements rows whose type is stock_in; the DDL has no received_quantity, lot_label, source_country, currency, exchange_rate, or supplier_id fields",
  "Member 4 schema gap: product_variants.price_override is absent; sellingPrice therefore follows the available sale_price then price rule, and priceOverride is null",
  "Shared auth gap: auth.middleware.js and role.middleware.js are placeholders; the new routes fail closed and need trusted middleware to attach req.user with its admin role",
  "Member 2 schema mismatch: order_items has unit_cost, not unit_cost_at_sale; checkout must map the exported cost helper to its actual column",
];

const UNIQUE_VIOLATION = "23505";

function translateConflict(error) {
  if (error.code === UNIQUE_VIOLATION && error.constraint?.includes("reference_no")) {
    throw AppError.conflict("That reference / voucher number is already in use");
  }
  if (error.code === UNIQUE_VIOLATION && error.constraint?.includes("expense_categories_name")) {
    throw AppError.conflict("An expense category with that name already exists");
  }
  throw error;
}

function formatExpense(row) {
  if (!row) return null;
  return { ...row, amount: Number(row.amount) };
}

async function assertActiveCategory(categoryId, executor) {
  const category = await repo.findCategoryById(categoryId, executor);
  if (!category || !category.is_active) throw AppError.badRequest("Validation failed", { category_id: "Choose an active expense category" });
}

export async function listExpenses(query) {
  const { page, limit, offset, filters } = parseExpenseListQuery(query);
  const { rows, total, totalAmount } = await repo.listExpenses(filters, { limit, offset });
  return { data: rows.map(formatExpense), meta: { page, limit, total, totalAmount } };
}

export async function getExpense(id) {
  const expense = await repo.findExpenseById(id);
  if (!expense) throw AppError.notFound("Expense not found");
  return formatExpense(expense);
}

export async function createExpense(body, createdBy = null) {
  const data = validateExpense(body);
  try {
    const created = await withTransaction(async (client) => {
      await assertActiveCategory(data.category_id, client);
      const inserted = await repo.insertExpense(data, createdBy, client);
      return repo.findExpenseById(inserted.id, client);
    });
    return formatExpense(created);
  } catch (error) {
    translateConflict(error);
  }
}

export async function updateExpense(id, body) {
  const data = validateExpense(body, { partial: true });
  if (!Object.keys(data).length) throw AppError.badRequest("Nothing to update");
  try {
    const updated = await withTransaction(async (client) => {
      const existing = await repo.findExpenseById(id, client);
      if (!existing) throw AppError.notFound("Expense not found");
      if (data.category_id !== undefined && data.category_id !== existing.category_id) await assertActiveCategory(data.category_id, client);
      await repo.updateExpense(id, data, client);
      return repo.findExpenseById(id, client);
    });
    return formatExpense(updated);
  } catch (error) {
    translateConflict(error);
  }
}

export async function deleteExpense(id) {
  return withTransaction(async (client) => {
    const deleted = await repo.deleteExpense(id, client);
    if (!deleted) throw AppError.notFound("Expense not found");
    return { id: deleted.id };
  });
}

export const listExpenseCategories = (options) => repo.listCategories(options);

export async function createExpenseCategory(body) {
  const data = validateCategory(body);
  try {
    return await withTransaction(async (client) => {
      const existing = await repo.findCategoryByName(data.name, client);
      if (existing) {
        if (existing.is_active) throw AppError.conflict("An expense category with that name already exists");
        return repo.activateCategory(existing.id, client);
      }
      return repo.insertCategory(data, client);
    });
  } catch (error) {
    translateConflict(error);
  }
}

export async function removeExpenseCategory(id) {
  return withTransaction(async (client) => {
    const category = await repo.findCategoryById(id, client);
    if (!category || !category.is_active) throw AppError.notFound("Expense category not found");
    const removed = await repo.deactivateCategory(id, client);
    return removed;
  });
}

export async function listProductCosts(query) {
  const { page, limit, offset, filters, sort, order } = parseProductCostListQuery(query);
  const result = await repo.listProductCosts(filters, { page, limit, offset, sort, order, marginThreshold: LOW_MARGIN_THRESHOLD });
  return {
    currency: PRODUCT_COST_CURRENCY,
    costRule: COST_RULE,
    lowMarginThreshold: LOW_MARGIN_THRESHOLD,
    data: result.rows,
    summary: result.summary,
    meta: { page, limit, total: Number(result.summary.totalVariants ?? 0) },
    gaps: PRODUCT_COST_GAPS,
  };
}

function reportRange(query = {}) {
  let from = query.from, to = query.to;
  if (query.month !== undefined) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(query.month)) throw AppError.badRequest("Invalid report month");
    const [year, month] = query.month.split("-").map(Number);
    from = query.month + "-01";
    to = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  }
  if (!from || !to || !/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) throw AppError.badRequest("A valid from/to date range or month is required");
  const start = new Date(from + "T00:00:00.000Z"), end = new Date(to + "T00:00:00.000Z");
  const days = Math.round((end - start) / 86400000) + 1;
  return { from, to, previousTo: new Date(start.getTime() - 86400000).toISOString().slice(0, 10), previousFrom: new Date(start.getTime() - days * 86400000).toISOString().slice(0, 10) };
}

const n = (value) => Number(value ?? 0);
const change = (current, previous) => previous === 0 ? null : (current - previous) / Math.abs(previous) * 100;
const metric = (current, previous) => ({ current, previous, changePct: change(current, previous) });

export async function getProfitLossReport(query) {
  const range = reportRange(query);
  const [current, previous] = await Promise.all([
    repo.getProfitLossReport({ ...range, previousFrom: range.from, previousTo: range.to }),
    repo.getProfitLossReport({ ...range, from: range.previousFrom, to: range.previousTo, previousFrom: range.previousFrom, previousTo: range.previousTo }),
  ]);
  const values = (result) => {
    const revenue = n(result.current.revenue), cogs = n(result.current.cogs), expenses = n(result.expenses.current), fees = n(result.fees.current);
    return { revenue, cogs, gross: revenue - cogs, expenses, fees, net: revenue - cogs - expenses - fees };
  };
  const now = values(current), before = values(previous);
  return { currency: "LKR", range, lines: [
    { key: "sales", label: "Sales (Net of discounts)", current: now.revenue, previous: before.revenue, changePct: change(now.revenue, before.revenue), drilldown: { type: "orders" } },
    { key: "cogs", label: "Cost of Products (COGS)", current: -now.cogs, previous: -before.cogs, changePct: change(now.cogs, before.cogs), drilldown: { type: "costs" } },
    { key: "grossProfit", label: "Gross Profit", current: now.gross, previous: before.gross, changePct: change(now.gross, before.gross), drilldown: { type: "profitability" } },
    { key: "operatingExpenses", label: "Operating Expenses", current: -now.expenses, previous: -before.expenses, changePct: change(now.expenses, before.expenses), drilldown: { type: "expenses" } },
    { key: "paymentFees", label: "Payment Processing Fees", current: -now.fees, previous: -before.fees, changePct: change(now.fees, before.fees), drilldown: { type: "orders" } },
    { key: "netProfit", label: "Net Profit", current: now.net, previous: before.net, changePct: change(now.net, before.net) },
  ], summary: {
    netRevenue: metric(now.revenue, before.revenue),
    grossProfit: { ...metric(now.gross, before.gross), marginPct: now.revenue ? now.gross / now.revenue * 100 : null },
    operatingExpenses: metric(now.expenses, before.expenses),
    netProfit: { ...metric(now.net, before.net), marginPct: now.revenue ? now.net / now.revenue * 100 : null },
  } };
}

export async function getSalesReport(query) {
  const range = reportRange(query);
  const report = await repo.getSalesReport({ ...range, granularity: query.granularity === "month" ? "month" : "day" });
  const current = report.current, previous = report.previous;
  const aov = current.orderCount ? current.netRevenue / current.orderCount : 0;
  const categoryTotal = report.byCategory.reduce((sum, row) => sum + n(row.amount), 0);
  const paymentTotal = report.byPaymentMethod.reduce((sum, row) => sum + n(row.amount), 0);
  const topAmount = n(report.topChannel?.amount);
  return { currency: "LKR", range, granularity: query.granularity === "month" ? "month" : "day", rows: report.rows,
    summary: {
      grossRevenue: metric(current.grossRevenue, previous.grossRevenue),
      orderCount: metric(current.orderCount, previous.orderCount),
      averageOrderValue: metric(aov, previous.averageOrderValue),
      topChannel: report.topChannel ? { name: report.topChannel.channel, amount: topAmount, sharePct: current.grossRevenue ? topAmount / current.grossRevenue * 100 : 0 } : null,
    },
    byCategory: report.byCategory.map((row) => ({ ...row, sharePct: categoryTotal ? n(row.amount) / categoryTotal * 100 : 0 })),
    byPaymentMethod: report.byPaymentMethod.map((row) => ({ ...row, sharePct: paymentTotal ? n(row.amount) / paymentTotal * 100 : 0 })),
  };
}

export async function getProductProfitabilityReport(query) {
  const range = reportRange(query);
  const page = Math.max(1, Number(query.page) || 1), limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const result = await repo.getProductProfitabilityReport({ ...range, search: String(query.search ?? "").trim(), limit, offset: (page - 1) * limit });
  const revenue = n(result.totals?.revenue), cogs = n(result.totals?.cogs), profit = revenue - cogs;
  return { currency: "LKR", range, rows: result.rows.map((row) => ({ ...row, units: n(row.units), revenue: n(row.revenue), cogs: n(row.cogs), profit: n(row.profit), marginPct: row.marginPct == null ? null : n(row.marginPct), flags: n(row.profit) < 0 ? ["loss"] : [] })),
    summary: { totalRevenue: metric(revenue, result.previousRevenue), totalCogs: cogs, cogsPct: revenue ? cogs / revenue * 100 : null, grossProfit: profit, averageMarginPct: revenue ? profit / revenue * 100 : null, lossMakerCount: n(result.totals?.losses) },
    meta: { page, limit, total: Number(result.total) }, gaps: PRODUCT_COST_GAPS };
}

export async function getProductCost(variantId) {
  const row = await repo.findProductCostByVariantId(variantId, LOW_MARGIN_THRESHOLD);
  if (!row) throw AppError.notFound("Product variant not found");
  return { ...row, currency: PRODUCT_COST_CURRENCY, costRule: COST_RULE, lowMarginThreshold: LOW_MARGIN_THRESHOLD, gaps: PRODUCT_COST_GAPS };
}

/** Member 2 contract: current latest-received unit cost as a 2-decimal string or null. */
export async function getCurrentUnitCost(variantId, client) {
  return repo.findCurrentUnitCost(variantId, client);
}

/** Member 2 contract: one map entry per requested variant, suitable inside a transaction. */
export async function getCurrentUnitCosts(variantIds, client) {
  const rows = await repo.findCurrentUnitCosts(variantIds, client);
  const byId = new Map(rows.map((row) => [Number(row.variant_id), row.current_unit_cost ?? null]));
  return new Map(variantIds.map((variantId) => [variantId, byId.get(Number(variantId)) ?? null]));
}
