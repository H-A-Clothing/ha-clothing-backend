import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import express from "express";

process.env.DATABASE_URL = "postgresql://admin_test:admin_test@127.0.0.1:1/admin_test";
process.env.DATABASE_SSL = "false";
process.env.JWT_SECRET = "admin-route-test-secret";
process.env.NODE_ENV = "test";

const [productsRoutes, promotionsRoutes, productImagesRoutes, orderOpsRoutes, financeRoutes, adminRoutes, systemRoutes, analyticsRoutes] =
  await Promise.all([
    import("../src/modules/products/products.routes.js"),
    import("../src/modules/promotions/promotions.routes.js"),
    import("../src/modules/product-images/product-images.routes.js"),
    import("../src/modules/order-ops/order-ops.routes.js"),
    import("../src/modules/finance/finance.routes.js"),
    import("../src/modules/admin/admin.routes.js"),
    import("../src/modules/system/system.routes.js"),
    import("../src/modules/analytics/analytics.routes.js"),
  ]).then((modules) => modules.map((module) => module.default));

let server;
let baseUrl;

before(async () => {
  const app = express();
  app.use(express.json());
  app.use("/api/v1/admin", orderOpsRoutes);
  app.use("/api/v1/admin", productsRoutes);
  app.use("/api/v1/admin", promotionsRoutes);
  app.use("/api/v1/admin", productImagesRoutes);
  app.use("/api/v1/admin", adminRoutes);
  app.use("/api/v1/admin/system", systemRoutes);
  app.use("/api/v1/admin/analytics", analyticsRoutes);
  app.use("/api/v1/finance", financeRoutes);
  app.use((error, req, res, next) => res.status(error.status ?? 500).json({ message: error.message }));
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
});

after(async () => {
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

test("admin API route groups reject requests without authentication", async () => {
  const cases = [
    ["GET", "/admin/products"],
    ["GET", "/admin/promotions"],
    ["GET", "/admin/orders"],
    ["GET", "/admin/orders/1"],
    ["POST", "/admin/products/1/images"],
    ["GET", "/admin/roles"],
    ["GET", "/admin/profile"],
    ["GET", "/admin/system/settings"],
    ["GET", "/admin/analytics/dashboard"],
    ["GET", "/finance/profit-loss"],
    ["GET", "/finance/expenses"],
  ];

  for (const [method, path] of cases) {
    const response = await fetch(`${baseUrl}${path}`, { method });
    assert.equal(response.status, 401, `${method} ${path} should require authentication`);
  }
});
