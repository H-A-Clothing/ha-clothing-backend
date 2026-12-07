import test, { mock } from "node:test";
import assert from "node:assert/strict";

process.env.DATABASE_URL = "postgresql://product_test:product_test@127.0.0.1:1/product_test";
process.env.DATABASE_SSL = "false";
process.env.NODE_ENV = "test";

const service = await import("../src/modules/products/products.service.js");
const { pool } = await import("../src/config/database.js");

test("product deletion is soft and returns not found for an already removed product", async () => {
  const calls = [];
  let rows = [{ id: 42 }];
  const queryMock = mock.method(pool, "query", async (sql, params) => {
    calls.push({ sql, params });
    return { rows };
  });

  try {
    await service.deleteProduct(42);
    rows = [];
    await assert.rejects(service.deleteProduct(999), { status: 404, message: "Product not found" });
  } finally {
    queryMock.mock.restore();
  }

  assert.match(calls[0].sql, /UPDATE products/);
  assert.match(calls[0].sql, /SET is_active = false, deleted_at = NOW\(\)/);
  assert.match(calls[0].sql, /WHERE id = \$1 AND deleted_at IS NULL/);
  assert.doesNotMatch(calls[0].sql, /DELETE FROM/i);
  assert.deepEqual(calls.map(({ params }) => params), [[42], [999]]);
});
