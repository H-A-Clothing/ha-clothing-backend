// Finance business rules. Keep validation and multi-step writes inside service functions.
import { withTransaction } from "../../config/database.js";
import { AppError } from "../../utils/errors.js";
import * as repo from "./finance.repository.js";
import { parseExpenseListQuery, parseFinanceReportQuery, parseProductReportQuery, parseProductCostListQuery, validateCategory, validateExpense } from "./finance.validation.js";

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

// Finance reports configuration. Orders are consistently reported by placed_at,
// the date column present in the Member 2 migration (paid_at is absent).
export const REVENUE_STATUSES = ["paid", "processing", "dispatched", "delivered"];
export const ORDER_DATE_COLUMN = "placed_at";
export const EXPENSE_GROUPS = ["Marketing", "Delivery", "Packaging", "Fuel & travel", "Store costs", "Other"];
export const EXPENSE_GROUP_MAP = {
  marketing: "Marketing", boost: "Marketing", delivery: "Delivery", courier: "Delivery",
  packaging: "Packaging", ribbon: "Packaging", fuel: "Fuel & travel", transport: "Fuel & travel",
  travel: "Fuel & travel", rent: "Store costs", utilities: "Store costs", store: "Store costs",
};
export const LOW_MARGIN_THRESHOLD = 30;
export const LOW_STOCK_SELL_THROUGH = 80;
export const PRODUCT_COST_LOW_MARGIN_THRESHOLD = 20;
const REPORT_CURRENCY = "LKR";
const REPORT_GAPS = [
  "orders.sales_channel is absent; channel filters are ignored and channel breakdowns are empty",
  "orders uses placed_at, subtotal, discount_amount, tax_amount and total; the requested date/amount aliases are absent",
  "order_items uses unit_cost; unit_cost_at_sale and lot_id are absent",
  "payments uses provider_fee and provider; method and fee are absent",
  "expenses has no status or amount_lkr; stored amounts are reported as supplied",
  "expense_categories has no kind; expense group uses category-name mapping",
  "purchase_orders and purchase_order_items are absent; lot report has no rows",
  "v_order_financials, v_order_item_profit and v_daily_summary are absent",
  "orders and payments default to USD; no exchange-rate source exists for the LKR report contract",
];

// Use integer cents for money calculations; do not convert monetary totals to JS floats.
export function toCents(value) {
  if (typeof value === "bigint") return value;
  const [whole = "0", fraction = ""] = String(value ?? "0").split(".");
  const sign = whole.startsWith("-") ? -1n : 1n;
  const magnitude = whole.startsWith("-") ? whole.slice(1) : whole;
  return sign * (BigInt(magnitude || "0") * 100n + BigInt((fraction + "00").slice(0, 2)));
}
export function fromCents(value) {
  const cents = typeof value === "bigint"
    ? value
    : typeof value === "string" && value.includes(".")
      ? toCents(value)
      : BigInt(value);
  const sign = cents < 0n ? "-" : "";
  const magnitude = cents < 0n ? -cents : cents;
  return `${sign}${magnitude / 100n}.${String(magnitude % 100n).padStart(2, "0")}`;
}
const addMoney = (...values) => values.reduce((sum, value) => sum + toCents(value), 0n);
const minusMoney = (value) => fromCents(-toCents(value));
export function reportPercentChange(current, previous) {
  const prior = toCents(previous);
  if (prior === 0n) return null;
  return Number((Number(toCents(current) - prior) / Number(prior) * 100).toFixed(2));
}
export function reportMargin(profit, revenue) {
  const base = toCents(revenue);
  return base === 0n ? 0 : Number((Number(toCents(profit)) / Number(base) * 100).toFixed(2));
}
export function calculateReportProfit({ grossSales, discounts, cogs, operatingExpenses, paymentFees }) {
  const netRevenue = addMoney(grossSales, minusMoney(discounts));
  const grossProfit = addMoney(netRevenue, minusMoney(cogs));
  const netProfit = addMoney(grossProfit, minusMoney(operatingExpenses), minusMoney(paymentFees));
  return { netRevenue: fromCents(netRevenue), grossProfit: fromCents(grossProfit), netProfit: fromCents(netProfit) };
}
// Fallback allocation rule for a future lot query when order_items.lot_id is absent.
export function allocateLotsFIFO(quantity, lots) {
  let unsold = Number(quantity);
  return [...lots].sort((a,b) => String(a.receivedDate).localeCompare(String(b.receivedDate))).map((lot) => {
    const capacity = Number(lot.remaining ?? lot.receivedQuantity ?? 0);
    const allocated = Math.min(Math.max(unsold, 0), capacity);
    unsold -= allocated;
    return { ...lot, allocated };
  });
}
export function lotInventoryStatus({ lotProfit, remaining, lowStockThreshold = 3 }) {
  if (toCents(lotProfit) < 0n) return "loss_maker";
  if (Number(remaining) === 0) return "sold_out";
  if (Number(remaining) <= Number(lowStockThreshold)) return "low_stock";
  return "active";
}
export function sharesLargestRemainder(rows) {
  if (!rows.length) return [];
  const total = rows.reduce((sum,row) => sum + toCents(row.amount), 0n);
  if (total === 0n) return rows.map((row) => ({ ...row, sharePct: 0 }));
  const allocations = rows.map((row,index) => {
    const numerator = toCents(row.amount) * 10000n;
    return { index, points: numerator / total, remainder: numerator % total };
  });
  let remaining = Number(10000n - allocations.reduce((sum,item) => sum + item.points, 0n));
  allocations.sort((a,b) => a.remainder === b.remainder ? a.index-b.index : a.remainder > b.remainder ? -1 : 1);
  for (let index=0; index<remaining; index+=1) allocations[index].points += 1n;
  allocations.sort((a,b)=>a.index-b.index);
  return rows.map((row,index)=>({...row,sharePct:Number(allocations[index].points)/100}));
}
export function previousReportRange({ from, to }, month) {
  if (month) {
    const [year, monthNo] = month.split("-").map(Number);
    const end = new Date(Date.UTC(year, monthNo - 1, 0));
    const start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 1));
    return { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) };
  }
  const start = new Date(`${from}T00:00:00.000Z`);
  const end = new Date(`${to}T00:00:00.000Z`);
  const length = Math.floor((end - start) / 86400000) + 1;
  const previousEnd = new Date(start);
  previousEnd.setUTCDate(previousEnd.getUTCDate() - 1);
  const previousStart = new Date(previousEnd);
  previousStart.setUTCDate(previousStart.getUTCDate() - length + 1);
  return { from: previousStart.toISOString().slice(0, 10), to: previousEnd.toISOString().slice(0, 10) };
}
function expenseGroup(name) {
  const normalized = String(name ?? "").toLowerCase();
  return Object.entries(EXPENSE_GROUP_MAP).find(([key]) => normalized.includes(key))?.[1] ?? "Other";
}
export function metric(current, previous) {
  // Repository aggregates are decimal strings (for example "0.00"), while
  // intermediate report calculations use bigint cents. Normalize both forms
  // before formatting so zero-result periods are safe too.
  const currentCents = toCents(current);
  const previousCents = toCents(previous);
  return {
    current: fromCents(currentCents),
    previous: fromCents(previousCents),
    changePct: reportPercentChange(currentCents, previousCents),
  };
}
async function reportCalculations(range) {
  const [totals, expenseRows] = await Promise.all([
    repo.getReportTotals({ ...range, statuses: REVENUE_STATUSES, orderDateColumn: ORDER_DATE_COLUMN }),
    repo.getExpenseReportGroups(range),
  ]);
  const expenseGroups = Object.fromEntries(EXPENSE_GROUPS.map((name) => [name, 0n]));
  for (const row of expenseRows) expenseGroups[expenseGroup(row.name)] += toCents(row.amount);
  const expenses = expenseRows.reduce((sum, row) => sum + toCents(row.amount), 0n);
  const { netRevenue, grossProfit, netProfit } = calculateReportProfit({
    grossSales: totals.gross_sales, discounts: totals.discounts, cogs: totals.cogs,
    operatingExpenses: fromCents(expenses), paymentFees: totals.payment_fees,
  });
  return { totals, expenseGroups, expenses: fromCents(expenses), netRevenue, grossProfit, netProfit };
}

export async function getProfitLossReport(query) {
  const range = parseFinanceReportQuery(query);
  const previous = previousReportRange(range, query.month);
  const [currentReport, previousReport] = await Promise.all([reportCalculations(range), reportCalculations(previous)]);
  const current = currentReport.totals;
  const old = previousReport.totals;
  const rows = [];
  const push = (key, label, value, prior, type) => rows.push({
    key, label, current: fromCents(value), previous: fromCents(prior),
    changePct: reportPercentChange(value, prior),
    drilldown: { type, params: { from: range.from, to: range.to } },
  });
  const sales = toCents(current.gross_sales);
  const priorSales = toCents(old.gross_sales);
  const discounts = -toCents(current.discounts);
  const priorDiscounts = -toCents(old.discounts);
  push("sales", "Sales (gross)", sales, priorSales, "orders");
  push("discounts", "Discounts", discounts, priorDiscounts, "orders");
  const net = sales + discounts;
  const priorNet = priorSales + priorDiscounts;
  push("netRevenue", "Net Revenue", net, priorNet, "orders");
  const cogs = -toCents(current.cogs);
  const priorCogs = -toCents(old.cogs);
  push("cogs", "Cost of Products (COGS)", cogs, priorCogs, "costs");
  const grossProfit = net + cogs;
  const priorGrossProfit = priorNet + priorCogs;
  push("grossProfit", "Gross Profit", grossProfit, priorGrossProfit, "profitability");
  let expenseTotal = 0n;
  let priorExpenseTotal = 0n;
  for (const label of EXPENSE_GROUPS) {
    const amount = currentReport.expenseGroups[label];
    const priorAmount = previousReport.expenseGroups[label];
    expenseTotal += amount;
    priorExpenseTotal += priorAmount;
    push(label.toLowerCase().replace(/[^a-z]+/g, "_"), label, -amount, -priorAmount, "expenses");
  }
  const fees = -toCents(current.payment_fees);
  const priorFees = -toCents(old.payment_fees);
  push("paymentFees", "Payment fees", fees, priorFees, "orders");
  const netProfit = grossProfit - expenseTotal + fees;
  const priorNetProfit = priorGrossProfit - priorExpenseTotal + priorFees;
  push("netProfit", "Net Profit (What's left)", netProfit, priorNetProfit, "profitability");
  return {
    currency: REPORT_CURRENCY, range, previousRange: previous,
    summary: {
      netRevenue: { ...metric(net, priorNet), marginPct: reportMargin(grossProfit, net) },
      grossProfit: { ...metric(grossProfit, priorGrossProfit), marginPct: reportMargin(grossProfit, net) },
      operatingExpenses: metric(expenseTotal, priorExpenseTotal),
      netProfit: { ...metric(netProfit, priorNetProfit), marginPct: reportMargin(netProfit, net) },
    },
    lines: rows, missingCostCount: Number(current.missing_cost_count), gaps: REPORT_GAPS,
  };
}

export async function getSalesReport(query) {
  const range = parseFinanceReportQuery(query);
  const granularity = query.granularity ?? "day";
  if (!["day", "week", "month"].includes(granularity)) throw AppError.badRequest("Invalid report query", { granularity: "Granularity must be day, week, or month" });
  const previous = previousReportRange(range, query.month);
  const [current, old, rows, breakdowns] = await Promise.all([
    repo.getReportTotals({ ...range, statuses: REVENUE_STATUSES, orderDateColumn: ORDER_DATE_COLUMN }),
    repo.getReportTotals({ ...previous, statuses: REVENUE_STATUSES, orderDateColumn: ORDER_DATE_COLUMN }),
    repo.getSalesReportRows({ ...range, statuses: REVENUE_STATUSES, orderDateColumn: ORDER_DATE_COLUMN }, granularity),
    repo.getSalesReportBreakdowns({ ...range, statuses: REVENUE_STATUSES, orderDateColumn: ORDER_DATE_COLUMN }),
  ]);
  const categories = sharesLargestRemainder(breakdowns.categories);
  const methods = sharesLargestRemainder(breakdowns.methods);
  return {
    currency: REPORT_CURRENCY, range, granularity,
    summary: {
      grossRevenue: metric(current.gross_sales, old.gross_sales),
      orderCount: { current: current.order_count, previous: old.order_count, changePct: old.order_count ? Number(((current.order_count-old.order_count)/old.order_count*100).toFixed(2)) : null },
      averageOrderValue: metric(current.average_order_value, old.average_order_value),
      topChannel: { name: null, sharePct: null, amount: "0.00" },
    },
    rows: rows.map((row) => ({ date: row.date, orders: row.orders, grossSales: row.gross_sales, discounts: row.discounts, netRevenue: row.net_revenue, aov: row.aov })),
    byCategory: categories, byPaymentMethod: methods, byChannel: [],
    missingCostCount: Number(current.missing_cost_count), gaps: REPORT_GAPS,
  };
}

export function formatFinancialTrendRows(rows) {
  return rows.map((row) => {
    const netRevenue = toCents(row.net_revenue);
    const cogs = toCents(row.cogs);
    const operatingExpenses = toCents(row.operating_expenses);
    const paymentFees = toCents(row.payment_fees);
    return {
      date: row.date,
      netRevenue: fromCents(netRevenue),
      cogs: fromCents(cogs),
      operatingExpenses: fromCents(operatingExpenses),
      paymentFees: fromCents(paymentFees),
      netProfit: fromCents(netRevenue - cogs - operatingExpenses - paymentFees),
      missingCostCount: Number(row.missing_cost_count),
    };
  });
}

export async function getFinancialTrendReport(query) {
  const range = parseFinanceReportQuery(query);
  if (query.granularity !== undefined && query.granularity !== "day") {
    throw AppError.badRequest("Invalid report query", {
      granularity: "Granularity must be day",
    });
  }
  const rows = await repo.getFinancialTrendRows({
    ...range,
    statuses: REVENUE_STATUSES,
    orderDateColumn: ORDER_DATE_COLUMN,
  });
  const missingCostCount = rows.reduce(
    (total, row) => total + Number(row.missing_cost_count),
    0,
  );
  return {
    currency: null,
    range,
    granularity: "day",
    rows: formatFinancialTrendRows(rows),
    missingCostCount,
    warnings: [
      "Source currencies are not normalized; verify sales and expenses use the same currency before interpreting profit.",
      ...(missingCostCount > 0
        ? ["Items without a recorded unit cost are treated as zero in the profit calculation."]
        : []),
    ],
  };
}

export async function getProductProfitabilityReport(query) {
  const filters = parseProductReportQuery(query);
  const previous = previousReportRange(filters, query.month);
  const [current, old, result] = await Promise.all([
    repo.getProductReportTotals({ ...filters, statuses: REVENUE_STATUSES, orderDateColumn: ORDER_DATE_COLUMN }),
    repo.getProductReportTotals({ ...previous, statuses: REVENUE_STATUSES, orderDateColumn: ORDER_DATE_COLUMN }),
    filters.view === "lot" ? repo.getLotReportRows(filters, REVENUE_STATUSES) : repo.getProductReportRows(filters, REVENUE_STATUSES, ORDER_DATE_COLUMN),
  ]);
  const totalRevenue = toCents(current.revenue);
  const totalCogs = toCents(current.cogs);
  const profit = totalRevenue - totalCogs;
  const rows = filters.view === "lot" ? result.rows.map((row) => ({
    ...row, status: lotInventoryStatus({ lotProfit: row.lotProfit, remaining: row.remaining, lowStockThreshold: row.lowStockThreshold }),
  })) : result.rows.map((row) => {
    const rowProfit = toCents(row.profit);
    const rowMargin = reportMargin(rowProfit, row.revenue);
    return { ...row, marginPct: rowMargin, flags: [...(rowProfit < 0n ? ["loss"] : []), ...(rowMargin < LOW_MARGIN_THRESHOLD ? ["low_margin"] : [])] };
  });
  return {
    currency: REPORT_CURRENCY, range: { from: filters.from, to: filters.to }, view: filters.view,
    summary: {
      totalRevenue: metric(totalRevenue, old.revenue), totalCogs: fromCents(totalCogs),
      cogsPct: reportMargin(totalCogs, totalRevenue), grossProfit: fromCents(profit),
      averageMarginPct: reportMargin(profit, totalRevenue), lossMakerCount: Number(current.loss_maker_count),
    },
    rows, meta: { page: filters.page, limit: filters.limit, total: result.total },
    missingCostCount: Number(current.missing_cost_count), gaps: filters.view === "lot"
      ? [...REPORT_GAPS, "Lot rows cannot be returned until Member 5 purchase-order tables are merged"] : REPORT_GAPS,
  };
}

export async function listProductCosts(query) {
  const { page, limit, offset, filters, sort, order } = parseProductCostListQuery(query);
  const result = await repo.listProductCosts(filters, { page, limit, offset, sort, order, marginThreshold: PRODUCT_COST_LOW_MARGIN_THRESHOLD });
  return { currency: REPORT_CURRENCY, data: result.rows, summary: result.summary,
    meta: { page, limit, total: Number(result.summary.totalVariants ?? 0) } };
}

export async function getProductCost(variantId) {
  const row = await repo.findProductCostByVariantId(variantId, PRODUCT_COST_LOW_MARGIN_THRESHOLD);
  if (!row) throw AppError.notFound("Product variant not found");
  return { ...row, currency: REPORT_CURRENCY };
}

export async function getCurrentUnitCost(variantId, client) {
  return repo.findCurrentUnitCost(variantId, client);
}

export async function getCurrentUnitCosts(variantIds, client) {
  const rows = await repo.findCurrentUnitCosts(variantIds, client);
  const byId = new Map(rows.map((row) => [Number(row.variant_id), row.current_unit_cost ?? null]));
  return new Map(variantIds.map((id) => [id, byId.get(Number(id)) ?? null]));
}

function csvCell(value) {
  const text = value == null ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
  return `"${text.replaceAll('"', '""')}"`;
}
export function buildFinanceCsv(rows, headers = []) {
  const keys = rows.length ? Object.keys(rows[0]) : headers;
  return [keys.map(csvCell).join(","), ...rows.map((row) => keys.map((key) => csvCell(row[key])).join(","))].join("\r\n");
}
export async function exportFinanceReport(report, query) {
  if (query.format && query.format !== "csv") throw AppError.badRequest("Only CSV export is available");
  if (report === "profit-loss") {
    const data = await getProfitLossReport(query);
    return buildFinanceCsv(data.lines, ["key","label","current","previous","changePct","drilldown"]);
  }
  if (report === "sales-report") {
    const data = await getSalesReport(query);
    return buildFinanceCsv(data.rows, ["date","orders","grossSales","discounts","netRevenue","aov"]);
  }
  if (report === "product-profitability") {
    const data = await getProductProfitabilityReport(query);
    return buildFinanceCsv(data.rows, ["product_id","variant_id","product_name","sku","category","units","revenue","cogs","profit","marginPct","flags"]);
  }
  throw AppError.badRequest("Unknown report. Use profit-loss, sales-report, or product-profitability");
}
