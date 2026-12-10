// Finance request and response handling.
import * as service from "./finance.service.js";
import { parseId } from "./finance.validation.js";

const handle = (fn) => (req, res, next) => fn(req, res, next).catch(next);

export const listExpenses = handle(async (req, res) => {
  res.json(await service.listExpenses(req.query));
});

export const getExpense = handle(async (req, res) => {
  res.json({ data: await service.getExpense(parseId(req.params.id)) });
});

export const createExpense = handle(async (req, res) => {
  res.status(201).json({ data: await service.createExpense(req.body, req.user?.id ?? null) });
});

export const updateExpense = handle(async (req, res) => {
  res.json({ data: await service.updateExpense(parseId(req.params.id), req.body) });
});

export const deleteExpense = handle(async (req, res) => {
  await service.deleteExpense(parseId(req.params.id));
  res.status(204).end();
});

export const listExpenseCategories = handle(async (req, res) => {
  res.json({ data: await service.listExpenseCategories({ includeInactive: req.query.includeInactive === "true" }) });
});

export const createExpenseCategory = handle(async (req, res) => {
  res.status(201).json({ data: await service.createExpenseCategory(req.body) });
});

export const removeExpenseCategory = handle(async (req, res) => {
  res.json({ data: await service.removeExpenseCategory(parseId(req.params.id)) });
});

/** GET /api/v1/finance/profit-loss?month=YYYY-MM or ?from=YYYY-MM-DD&to=YYYY-MM-DD */
export const getProfitLossReport = handle(async (req, res) => {
  res.json({ data: await service.getProfitLossReport(req.query) });
});

/** GET /api/v1/finance/sales-report with granularity=day|week|month. */
export const getSalesReport = handle(async (req, res) => {
  res.json({ data: await service.getSalesReport(req.query) });
});

export const getFinancialTrendReport = handle(async (req, res) => {
  res.json({ data: await service.getFinancialTrendReport(req.query) });
});

/** GET /api/v1/finance/product-profitability with view, category, search, sort and pagination filters. */
export const getProductProfitabilityReport = handle(async (req, res) => {
  res.json({ data: await service.getProductProfitabilityReport(req.query) });
});

export const listProductCosts = handle(async (req, res) => {
  res.json(await service.listProductCosts(req.query));
});

export const getProductCost = handle(async (req, res) => {
  res.json({ data: await service.getProductCost(parseId(req.params.variantId)) });
});

/** GET /api/v1/finance/export/:report; streams the requested report as escaped CSV. */
export const exportFinanceReport = handle(async (req, res) => {
  const csv = await service.exportFinanceReport(req.params.report, req.query);
  res.type("text/csv").set("Content-Disposition", `attachment; filename="${req.params.report}.csv"`).send(csv);
});
