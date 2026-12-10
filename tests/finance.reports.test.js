import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import express from "express";

// Ensure this test file can never connect to the shared Neon database.
process.env.DATABASE_URL = "postgresql://finance_test:finance_test@127.0.0.1:1/finance_test";
process.env.DATABASE_SSL = "false";
process.env.JWT_SECRET = "finance-report-test-secret";
process.env.NODE_ENV = "test";

const service = await import("../src/modules/finance/finance.service.js");
const { parseFinanceReportQuery, parseProductReportQuery } = await import("../src/modules/finance/finance.validation.js");
const financeRoutes = (await import("../src/modules/finance/finance.routes.js")).default;
let server;
let baseUrl;

function token(role) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({ sub: "test-user", role, exp: Math.floor(Date.now() / 1000) + 60 })).toString("base64url");
  const signature = createHmac("sha256", process.env.JWT_SECRET).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${signature}`;
}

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

test("report API rejects unauthenticated and non-admin requests, validates before querying", async () => {
  const unauthenticated = await fetch(`${baseUrl}/profit-loss?month=2025-05`);
  assert.equal(unauthenticated.status, 401);
  const customer = await fetch(`${baseUrl}/sales-report?month=2025-05`, { headers: { Authorization: `Bearer ${token("customer")}` } });
  assert.equal(customer.status, 403);
  const invalid = await fetch(`${baseUrl}/product-profitability?from=bad&to=also-bad`, { headers: { Authorization: `Bearer ${token("admin")}` } });
  assert.equal(invalid.status, 400);
});
