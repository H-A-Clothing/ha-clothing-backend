import test from "node:test";
import assert from "node:assert/strict";
import express from "express";

process.env.DATABASE_URL ??= "postgresql://test:test@localhost:5432/test";
process.env.JWT_SECRET ??= "test-jwt-secret-key";

const { validateContactPayload, validateReplyPayload, validateStatusUpdate } = await import(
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

  assert.throws(() => validateReplyPayload({ replyMessage: "Hi" }), {
    message: /between 5 and 3000/i,
  });
});

test("contactService creates inquiry, sends email reply, and marks status resolved", async () => {
  const rows = [];
  const sentEmails = [];

  const mockRepo = {
    async insertInquiry(data) {
      const item = {
        id: rows.length + 1,
        referenceCode: `HA-${100001 + rows.length}`,
        ...data,
        status: "new",
        adminReply: null,
        repliedAt: null,
        createdAt: new Date().toISOString(),
      };
      rows.push(item);
      return item;
    },
    async findById(id) {
      return rows.find((r) => r.id === id) ?? null;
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
    async saveInquiryReply(id, replyMessage) {
      const found = rows.find((r) => r.id === id);
      if (!found) return null;
      found.adminReply = replyMessage;
      found.repliedAt = new Date().toISOString();
      found.status = "resolved";
      return found;
    },
  };

  const mockMailer = {
    async sendMail(mail) {
      sentEmails.push(mail);
    },
  };

  const service = createContactService(mockRepo, mockMailer);
  const created = await service.submitInquiry({
    fullName: "Kavindi Silva",
    email: "kavindi@example.com",
    topic: "Size & Fit Advice",
    message: "Could you share bust measurements for the linen blouse?",
  });

  assert.equal(created.inquiry.referenceCode, "HA-100001");
  assert.throws(() => validateStatusUpdate({ status: "invalid_status" }));

  const replied = await service.replyToInquiry(1, {
    replyMessage: "Hi Kavindi, size M has a 38-inch bust measurement and is currently in stock.",
  });

  assert.equal(replied.inquiry.status, "resolved");
  assert.match(replied.inquiry.adminReply, /38-inch bust/);
  assert.equal(sentEmails.length, 1);
  assert.equal(sentEmails[0].to, "kavindi@example.com");
  assert.match(sentEmails[0].subject, /HA-100001/);
});

test("POST /api/v1/contact creates inquiry and admin reply route blocks customer role with 403", async () => {
  const app = express();
  app.use(express.json());

  const controller = createContactController(
    createContactService(
      {
        async insertInquiry(data) {
          return { id: 1, referenceCode: "HA-100001", ...data, status: "new" };
        },
        async findById() {
          return { id: 1, referenceCode: "HA-100001", email: "a@b.com", fullName: "A", topic: "General Inquiry", message: "Hello there!" };
        },
        async saveInquiryReply(id, replyMessage) {
          return { id, adminReply: replyMessage, status: "resolved" };
        },
      },
      { async sendMail() {} }
    )
  );

  app.post("/api/v1/contact", controller.createInquiry);
  app.post(
    "/api/v1/contact/:id/reply",
    (req, _res, next) => {
      req.user = { id: 5, role: "customer" };
      next();
    },
    requireRole("admin"),
    controller.replyInquiry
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

    const replyRes = await fetch(`http://127.0.0.1:${port}/api/v1/contact/1/reply`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ replyMessage: "Yes, complimentary gift wrapping is available!" }),
    });
    assert.equal(replyRes.status, 403);
  } finally {
    server.close();
  }
});
