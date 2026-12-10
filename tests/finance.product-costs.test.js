import test from "node:test";
import assert from "node:assert/strict";

// Module imports construct the shared pg pool but these unit tests never
// connect. Keep the placeholder URL local and never inherit a Neon URL.
process.env.DATABASE_URL = "postgresql://test:test@127.0.0.1:5432/ha_test";
process.env.DATABASE_SSL = "false";

const validation = await import("../src/modules/finance/finance.validation.js");
const { requireFinanceAdmin } = await import("../src/modules/finance/finance.routes.js");
const { getCurrentUnitCost, getCurrentUnitCosts } = await import("../src/modules/finance/finance.service.js");

test("product-cost query defaults pagination and sorting", () => {
  assert.deepEqual(validation.parseProductCostListQuery({}), {
    page: 1, limit: 20, offset: 0, filters: {}, sort: "productName", order: "asc",
  });
});

test("product-cost query parses supported filters and pagination", () => {
  assert.deepEqual(validation.parseProductCostListQuery({
    categoryId: "4", search: " silk ", missingCost: "true", flag: "low_margin",
    includeInactive: "true", sort: "sellingPrice", order: "desc", page: "2", limit: "25",
  }), {
    page: 2, limit: 25, offset: 25,
    filters: { categoryId: 4, search: "silk", missingCost: true, flag: "low_margin", includeInactive: true },
    sort: "sellingPrice", order: "desc",
  });
});

test("invalid product-cost query values use the shared bad-request error", () => {
  for (const query of [
    { categoryId: "0" }, { search: "x".repeat(101) }, { missingCost: "yes" },
    { flag: "unknown" }, { includeInactive: "1" }, { sort: "arbitrary_sql" },
    { order: "sideways" }, { page: "0" }, { limit: "101" },
  ]) assert.throws(() => validation.parseProductCostListQuery(query), (error) => error.status === 400);
});

test("product-cost routes reject missing users and non-admin users", () => {
  const invoke = (user) => {
    let nextError;
    let nextCalled = false;
    requireFinanceAdmin({ user }, null, (error) => { nextCalled = true; nextError = error; });
    return { nextCalled, nextError };
  };
  assert.equal(invoke(undefined).nextError.status, 401);
  assert.equal(invoke({ role: "customer" }).nextError.status, 403);
  assert.deepEqual(invoke({ role: "admin" }), { nextCalled: true, nextError: undefined });
  assert.deepEqual(invoke({ roles: ["admin"] }), { nextCalled: true, nextError: undefined });
});

test("cost helpers read the inventory cost snapshot using an optional transaction client", async () => {
  const client = {
    query: async (_sql, params) => {
      if (Array.isArray(params[0])) return { rows: [{ variant_id: 25, current_unit_cost: "1200.00" }] };
      return { rows: params[0] === 25 ? [{ current_unit_cost: "1200.00" }] : [] };
    },
  };
  assert.equal(await getCurrentUnitCost(25, client), "1200.00");
  assert.equal(await getCurrentUnitCost(26, client), null);
  const costs = await getCurrentUnitCosts([25, 26], client);
  assert.deepEqual([...costs], [[25, "1200.00"], [26, null]]);
});
