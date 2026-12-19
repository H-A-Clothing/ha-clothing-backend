import test, { mock } from "node:test";
import assert from "node:assert/strict";

process.env.DATABASE_URL = "postgresql://orders_test:orders_test@127.0.0.1:1/orders_test";
process.env.DATABASE_SSL = "false";

const service = await import("../src/modules/order-ops/order-ops.service.js");
const { validateOrderIdParam, validateOrderQuery } =
  await import("../src/modules/order-ops/order-ops.validation.js");
const { requireAnyPermission } =
  await import("../src/modules/order-ops/order-ops.access.js");
const { pool } = await import("../src/config/database.js");

test("order query validation applies pagination defaults and accepts a known status", () => {
  assert.deepEqual(validateOrderQuery({}), {
    value: { page: 1, limit: 20, status: undefined },
    errors: [],
  });
  assert.deepEqual(validateOrderQuery({ page: "2", limit: "5", status: "paid" }), {
    value: { page: 2, limit: 5, status: "paid" },
    errors: [],
  });
  assert.equal(validateOrderQuery({ status: "unknown" }).errors[0].field, "status");
  assert.equal(validateOrderQuery({ page: "0" }).errors[0].field, "page");
  assert.equal(validateOrderQuery({ limit: "101" }).errors[0].field, "limit");
});

test("order id validation rejects non-positive and non-integer identifiers", () => {
  assert.deepEqual(validateOrderIdParam({ id: "14" }), {
    value: { id: 14 },
    errors: [],
  });
  assert.equal(validateOrderIdParam({ id: "1.5" }).errors[0].field, "id");
  assert.equal(validateOrderIdParam({ id: "0" }).errors[0].field, "id");
});

test("listOrders queries database rows with status and pagination, then maps the UI fields", async () => {
  const calls = [];
  const queryMock = mock.method(pool, "query", async (sql, params) => {
    calls.push({ sql, params });
    if (sql.includes("COUNT(*)")) return { rows: [{ total: 6 }] };
    return {
      rows: [{
        id: 42,
        order_number: "HA-10042",
        customer_email: "customer@example.com",
        status: "paid",
        total: "12500.00",
        currency: "LKR",
        placed_at: "2026-12-10T09:00:00.000Z",
      }],
    };
  });

  try {
    const result = await service.listOrders({ page: 2, limit: 2, status: "paid" });
    assert.deepEqual(result, {
      orders: [{
        id: "42",
        number: "HA-10042",
        customerEmail: "customer@example.com",
        placedAt: "2026-12-10T09:00:00.000Z",
        status: "paid",
        total: "12500.00",
        currency: "LKR",
      }],
      pagination: { page: 2, limit: 2, total: 6 },
    });
    assert.deepEqual(calls.map(({ params }) => params), [["paid"], ["paid", 2, 2]]);
    assert.match(calls[1].sql, /ORDER BY placed_at DESC, id DESC/);
  } finally {
    queryMock.mock.restore();
  }
});

test("getOrder returns stored order, shipping, and item details", async () => {
  const calls = [];
  const queryMock = mock.method(pool, "query", async (sql, params) => {
    calls.push({ sql, params });
    if (sql.includes("FROM orders")) {
      return {
        rows: [{
          id: 42,
          order_number: "HA-10042",
          customer_email: "customer@example.com",
          status: "paid",
          delivery_method: "standard",
          shipping_name: "Test Customer",
          shipping_phone: "+94770000000",
          shipping_line1: "10 Main Street",
          shipping_line2: null,
          shipping_city: "Colombo",
          shipping_district: "Colombo",
          shipping_postal_code: "00100",
          shipping_country: "Sri Lanka",
          subtotal: "12000.00",
          discount_amount: "0.00",
          shipping_fee: "500.00",
          tax_amount: "0.00",
          total: "12500.00",
          currency: "LKR",
          placed_at: "2026-12-10T09:00:00.000Z",
        }],
      };
    }
    return {
      rows: [{
        id: 7,
        product_name: "Linen Shirt",
        sku: "LINEN-M",
        size: "M",
        color: "Sand",
        quantity: 2,
        unit_price: "6000.00",
        line_total: "12000.00",
      }],
    };
  });

  try {
    const result = await service.getOrder(42);
    assert.deepEqual(result.order, {
      id: "42",
      number: "HA-10042",
      customerEmail: "customer@example.com",
      placedAt: "2026-12-10T09:00:00.000Z",
      status: "paid",
      items: [{
        id: "7",
        product: "Linen Shirt",
        sku: "LINEN-M",
        size: "M",
        colour: "Sand",
        quantity: 2,
        unitPrice: "6000.00",
        total: "12000.00",
      }],
      subtotal: "12000.00",
      discount: "0.00",
      deliveryFee: "500.00",
      taxAmount: "0.00",
      total: "12500.00",
      currency: "LKR",
      delivery: {
        Recipient: "Test Customer",
        Method: "standard",
        Phone: "+94770000000",
        Address: "10 Main Street, Colombo, Colombo, 00100, Sri Lanka",
        Email: "customer@example.com",
      },
    });
    assert.deepEqual(calls.map(({ params }) => params), [[42], [42]]);
  } finally {
    queryMock.mock.restore();
  }
});

test("getOrder returns not found for an order missing from the database", async () => {
  const queryMock = mock.method(pool, "query", async () => ({ rows: [] }));
  try {
    await assert.rejects(service.getOrder(404), {
      status: 404,
      message: "Order not found",
    });
  } finally {
    queryMock.mock.restore();
  }
});

test("the API app mounts admin order endpoints behind authentication", async () => {
  const { app } = await import("../src/app.js");
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));

  try {
    const response = await fetch(
      `http://127.0.0.1:${server.address().port}/api/v1/admin/orders`,
    );
    assert.equal(response.status, 401);
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

const requireOrderAccess = requireAnyPermission("orders:read", "orders:manage");

function runMiddleware(middleware, req) {
  return new Promise((resolve) => {
    middleware(req, {}, (err) => resolve(err || null));
  });
}

test("order access allows admin without listed permissions", async () => {
  const err = await runMiddleware(requireOrderAccess, {
    user: { id: 1, role: "admin" },
  });
  assert.equal(err, null);
});

test("order access allows order_manager with orders:manage", async () => {
  const err = await runMiddleware(requireOrderAccess, {
    user: { id: 2, role: "order_manager", permissions: ["orders:manage"] },
  });
  assert.equal(err, null);
});

test("order access allows staff with orders:read", async () => {
  const err = await runMiddleware(requireOrderAccess, {
    user: { id: 3, role: "staff", permissions: ["orders:read"] },
  });
  assert.equal(err, null);
});

test("order access denies customer without permissions with 403", async () => {
  const err = await runMiddleware(requireOrderAccess, {
    user: { id: 4, role: "customer", permissions: [] },
  });
  assert.ok(err);
  assert.equal(err.status, 403);
});

test("order access denies unauthenticated requests with 401", async () => {
  const err = await runMiddleware(requireOrderAccess, {});
  assert.ok(err);
  assert.equal(err.status, 401);
});
