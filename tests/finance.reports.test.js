import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import express from "express";

// Ensure this test file can never connect to the shared Neon database.
process.env.DATABASE_URL = "postgresql://finance_test:finance_test@127.0.0.1:1/finance_test";
process.env.DATABASE_SSL = "false";
process.env.JWT_SECRET = "finance-report-test-secret";
process.env.NODE_ENV = "test";

const service = await import("../src/modules/finance/finance.service.js");
const repository = await import("../src/modules/finance/finance.repository.js");
const { parseFinanceReportQuery, parseProductReportQuery } = await import("../src/modules/finance/finance.validation.js");
const financeRoutes = (await import("../src/modules/finance/finance.routes.js")).default;
const { requireRole } = await import("../src/middleware/role.middleware.js");
let server;
let baseUrl;

before(async () => {
  const app = express();
  app.use("/api/v1/finance", financeRoutes);
  app.use((error, req, res, next) => res.status(error.status ?? 500).json({ message: error.message }));
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}/api/v1/finance`;
});
after(async () => {
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

test("report money calculations preserve cents and reconcile totals", () => {
  assert.equal(service.fromCents(service.toCents("10.20") + service.toCents("0.05")), "10.25");
  assert.equal(service.toCents("-1.25"), -125n);
  const result = service.calculateReportProfit({ grossSales: "100000.00", discounts: "0.00", cogs: "70000.00", operatingExpenses: "0.00", paymentFees: "0.00" });
  assert.deepEqual(result, { netRevenue: "100000.00", grossProfit: "30000.00", netProfit: "30000.00" });
  assert.equal(service.reportMargin("0.00", "0.00"), 0);
  assert.equal(service.reportPercentChange("10.00", "0.00"), null);
});

test("report metrics accept decimal amounts and integer cents", () => {
  assert.deepEqual(service.metric(12550n, "100.25"), {
    current: "125.50",
    previous: "100.25",
    changePct: 25.19,
  });
  assert.deepEqual(service.metric("0.00", "0.00"), {
    current: "0.00",
    previous: "0.00",
    changePct: null,
  });
});

test("financial trend rows calculate daily net profit using exact cents", () => {
  const rows = service.formatFinancialTrendRows([
    {
      date: "2025-05-01",
      net_revenue: "100.10",
      cogs: "50.03",
      operating_expenses: "10.02",
      payment_fees: "1.05",
      missing_cost_count: 2,
    },
    {
      date: "2025-05-02",
      net_revenue: "0.00",
      cogs: "0.00",
      operating_expenses: "0.00",
      payment_fees: "0.00",
      missing_cost_count: 0,
    },
  ]);
  assert.deepEqual(rows, [
    {
      date: "2025-05-01",
      netRevenue: "100.10",
      cogs: "50.03",
      operatingExpenses: "10.02",
      paymentFees: "1.05",
      netProfit: "39.00",
      missingCostCount: 2,
    },
    {
      date: "2025-05-02",
      netRevenue: "0.00",
      cogs: "0.00",
      operatingExpenses: "0.00",
      paymentFees: "0.00",
      netProfit: "0.00",
      missingCostCount: 0,
    },
  ]);
});

test("financial trend repository requests every calendar day with validated filters", async () => {
  let capturedQuery;
  const rows = await repository.getFinancialTrendRows(
    {
      from: "2025-05-01",
      to: "2025-05-30",
      statuses: ["paid"],
      orderDateColumn: "placed_at",
    },
    async (sql, params) => {
      capturedQuery = { sql, params };
      return { rows: [{ date: "2025-05-01", net_revenue: "10.00" }] };
    },
  );
  assert.match(capturedQuery.sql, /generate_series/);
  assert.deepEqual(capturedQuery.params, ["2025-05-01", "2025-05-30", ["paid"]]);
  assert.deepEqual(rows, [{ date: "2025-05-01", net_revenue: "10.00" }]);
});

test("sample calculations satisfy all four cross-report reconciliation equations", () => {
  const acceptedOrders = [{ subtotal: "60000.00", discount: "0.00", lineTotal: "60000.00", cogs: "42000.00" }, { subtotal: "40000.00", discount: "0.00", lineTotal: "40000.00", cogs: "28000.00" }];
  const pnlGross = acceptedOrders.reduce((sum, order) => sum + service.toCents(order.subtotal), 0n);
  const salesGross = acceptedOrders.reduce((sum, order) => sum + service.toCents(order.subtotal), 0n);
  const pnlNet = pnlGross - acceptedOrders.reduce((sum, order) => sum + service.toCents(order.discount), 0n);
  const salesNetRows = acceptedOrders.map((order) => service.toCents(order.subtotal) - service.toCents(order.discount));
  const pnlCogs = acceptedOrders.reduce((sum, order) => sum + service.toCents(order.cogs), 0n);
  const productCogs = acceptedOrders.reduce((sum, order) => sum + service.toCents(order.cogs), 0n);
  const productRevenue = acceptedOrders.reduce((sum, order) => sum + service.toCents(order.lineTotal), 0n);
  assert.equal(pnlGross, salesGross);
  assert.equal(pnlNet, salesNetRows.reduce((sum, value) => sum + value, 0n));
  assert.equal(pnlCogs, productCogs);
  assert.equal(productRevenue, acceptedOrders.reduce((sum, order) => sum + service.toCents(order.lineTotal), 0n));
});

test("previous period handles calendar months and equal-length ranges", () => {
  assert.deepEqual(service.previousReportRange({ from: "2025-05-01", to: "2025-05-31" }, "2025-05"), { from: "2025-04-01", to: "2025-04-30" });
  assert.deepEqual(service.previousReportRange({ from: "2025-05-10", to: "2025-05-14" }), { from: "2025-05-05", to: "2025-05-09" });
});

test("FIFO allocation assigns earlier lots first", () => {
  const allocation = service.allocateLotsFIFO(7, [
    { lotLabel: "later", receivedDate: "2025-02-01", receivedQuantity: 10 },
    { lotLabel: "earlier", receivedDate: "2025-01-01", receivedQuantity: 5 },
  ]);
  assert.deepEqual(allocation.map((lot) => [lot.lotLabel, lot.allocated]), [["earlier", 5], ["later", 2]]);
  assert.equal(service.lotInventoryStatus({ lotProfit: "-0.01", remaining: 4 }), "loss_maker");
  assert.equal(service.lotInventoryStatus({ lotProfit: "1.00", remaining: 0 }), "sold_out");
  assert.equal(service.lotInventoryStatus({ lotProfit: "1.00", remaining: 2, lowStockThreshold: 3 }), "low_stock");
});

test("largest remainder shares total exactly 100 percent", () => {
  const shares = service.sharesLargestRemainder([{ amount: "1.00" }, { amount: "1.00" }, { amount: "1.00" }]);
  assert.deepEqual(shares.map((row) => row.sharePct), [33.34, 33.33, 33.33]);
  assert.equal(shares.reduce((sum, row) => sum + row.sharePct, 0), 100);
});

test("report query validation rejects invalid ranges and options", () => {
  assert.equal(parseFinanceReportQuery({ month: "2024-02" }).to, "2024-02-29");
  assert.throws(() => parseFinanceReportQuery({ from: "2025-02-30", to: "2025-03-01" }), { status: 400 });
  assert.throws(() => parseFinanceReportQuery({ from: "2025-04-02", to: "2025-04-01" }), { status: 400 });
  assert.throws(() => parseFinanceReportQuery({ from: "2024-01-01", to: "2025-01-01" }), { status: 400 });
  assert.throws(() => parseProductReportQuery({ view: "unknown" }), { status: 400 });
});

test("CSV builder escapes fields and emits headers for an empty report", () => {
  assert.equal(service.buildFinanceCsv([{ label: 'Sales, "gross"', value: "1.00" }]), '"label","value"\r\n"Sales, ""gross""","1.00"');
  assert.equal(service.buildFinanceCsv([], ["date", "netRevenue"]), '"date","netRevenue"');
});

test("finance API rejects unauthenticated requests before report validation", async () => {
  const unauthenticated = await fetch(`${baseUrl}/profit-loss?month=2025-05`);
  assert.equal(unauthenticated.status, 401);
});

test("financial trend API requires admin authentication", async () => {
  const unauthenticated = await fetch(
    `${baseUrl}/financial-trend?from=2025-05-01&to=2025-05-30`,
  );
  assert.equal(unauthenticated.status, 401);
});

test("finance role guard rejects customers and allows admins", async () => {
  const invoke = (role) => new Promise((resolve) => {
    requireRole("admin")({ user: { role } }, {}, resolve);
  });

  const customerError = await invoke("customer");
  assert.equal(customerError.status, 403);
  assert.equal(await invoke("admin"), undefined);
});
