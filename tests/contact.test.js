import test from "node:test";
import assert from "node:assert/strict";
import express from "express";

process.env.DATABASE_URL ??= "postgresql://test:test@localhost:5432/test";
process.env.JWT_SECRET ??= "test-jwt-secret-key";

const { validateContactPayload, validateStatusUpdate } = await import(
  "../src/modules/contact/contact.validation.js"
);
const { createContactService } = await import("../src/modules/contact/contact.service.js");
const { createContactController } = await import("../src/modules/contact/contact.controller.js");
const { requireRole } = await import("../src/middleware/role.middleware.js");

test("validateContactPayload accepts valid inquiries and rejects invalid email or short messages", () => {
  const valid = validateContactPayload({
    fullName: "Nethmi Perera",
    email: "NETHMI@Example.com",
    topic: "Order & Delivery",
    orderNumber: "ORD-1024",
    message: "When will my parcel arrive in Kandy?",
  });

  assert.equal(valid.email, "nethmi@example.com");
  assert.equal(valid.orderNumber, "ORD-1024");

  assert.throws(
    () =>
      validateContactPayload({
        fullName: "Nethmi",
        email: "bad-email",
        topic: "Order & Delivery",
        message: "Valid message content here.",
      }),
    { message: /valid email address/i }
  );

  assert.throws(
    () =>
      validateContactPayload({
        fullName: "Nethmi",
        email: "nethmi@example.com",
        topic: "Order & Delivery",
        message: "Too short",
      }),
    { message: /between 10 and 3000/i }
  );
});

test("contactService creates inquiry with reference code and updates status", async () => {
  const rows = [];
  const mockRepo = {
    async insertInquiry(data) {
      const item = {
        id: rows.length + 1,
        referenceCode: `HA-${100001 + rows.length}`,
        ...data,
        status: "new",
        createdAt: new Date().toISOString(),
      };
      rows.push(item);
      return item;
    },
    async listInquiries() {
      return { items: rows, total: rows.length };
    },
    async updateInquiryStatus(id, status) {
      const found = rows.find((r) => r.id === id);
      if (!found) return null;
      found.status = status;
      return found;
    },
  };

  const service = createContactService(mockRepo);
  const created = await service.submitInquiry({
    fullName: "Kavindi Silva",
    email: "kavindi@example.com",
    topic: "Size & Fit Advice",
    message: "Could you share bust measurements for the linen blouse?",
  });

  assert.equal(created.inquiry.referenceCode, "HA-100001");
  assert.equal(created.inquiry.status, "new");

  assert.throws(() => validateStatusUpdate({ status: "invalid_status" }));
  const updated = await service.changeInquiryStatus(1, { status: "resolved" });
  assert.equal(updated.inquiry.status, "resolved");
});

test("POST /api/v1/contact creates inquiry and admin route blocks customer role with 403", async () => {
  const app = express();
  app.use(express.json());

  const controller = createContactController(
    createContactService({
      async insertInquiry(data) {
        return { id: 1, referenceCode: "HA-100001", ...data, status: "new" };
      },
      async listInquiries() {
        return { items: [], total: 0 };
      },
    })
  );

  app.post("/api/v1/contact", controller.createInquiry);
  app.get(
    "/api/v1/contact",
    (req, _res, next) => {
      req.user = { id: 5, role: "customer" };
      next();
    },
    requireRole("admin"),
    controller.listInquiries
  );

  const server = app.listen(0);
  const port = server.address().port;
  try {
    const postRes = await fetch(`http://127.0.0.1:${port}/api/v1/contact`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: "Senuri Fernando",
        email: "senuri@example.com",
        topic: "General Inquiry",
        message: "Do you offer gift wrapping at the Kurunegala store?",
      }),
    });
    assert.equal(postRes.status, 201);
    const data = await postRes.json();
    assert.equal(data.inquiry.referenceCode, "HA-100001");

    const getRes = await fetch(`http://127.0.0.1:${port}/api/v1/contact`);
    assert.equal(getRes.status, 403);
  } finally {
    server.close();
  }
});
