import test from "node:test";
import assert from "node:assert/strict";
import express from "express";

process.env.DATABASE_URL ??= "postgresql://test:test@localhost:5432/test";
process.env.JWT_SECRET ??= "test-jwt-secret-key";

const {
  validateAuditQuery,
  validateSectionName,
  validateSectionPayload,
} = await import("../src/modules/system/system.validation.js");
const { createSystemService } = await import("../src/modules/system/system.service.js");
const { createSystemController } = await import("../src/modules/system/system.controller.js");
const { DEFAULT_CONFIG_MAP } = await import("../src/modules/system/system.repository.js");
const { requireAdmin } = await import("../src/middleware/role.middleware.js");

test("validateSectionName accepts valid sections and rejects unknown ones", () => {
  assert.doesNotThrow(() => validateSectionName("store"));
  assert.doesNotThrow(() => validateSectionName("delivery"));
  assert.doesNotThrow(() => validateSectionName("payment"));
  assert.doesNotThrow(() => validateSectionName("policies"));

  assert.throws(() => validateSectionName("unknown_tab"), {
    message: /Invalid settings section/,
  });
});

test("validateSectionPayload validates store email and negative delivery fees", () => {
  assert.throws(
    () =>
      validateSectionPayload("store", {
        storeName: "H&A Clothing",
        supportEmail: "not-an-email",
        address: "Kurunegala",
      }),
    { message: /valid support email/i }
  );

  assert.throws(
    () =>
      validateSectionPayload("delivery", {
        standardFee: -100,
        expressFee: 650,
        freeShippingThreshold: 10000,
      }),
    { message: /Standard delivery fee/i }
  );

  const validDelivery = validateSectionPayload("delivery", {
    standardFee: 400,
    expressFee: 750,
    freeShippingThreshold: 12000,
    islandwideDelivery: true,
  });
  assert.equal(validDelivery.standardFee, 400);
  assert.equal(validDelivery.freeShippingThreshold, 12000);
});

test("systemService updates settings and automatically records an audit log entry", async () => {
  const storeState = structuredClone(DEFAULT_CONFIG_MAP);
  const auditEntries = [];

  const mockRepo = {
    async getAllSettings() {
      return storeState;
    },
    async upsertSetting(section, config, actorUserId) {
      storeState[section] = config;
      return { section, config, updated_by: actorUserId, updated_at: new Date().toISOString() };
    },
    async insertAuditLog(entry) {
      const row = {
        id: auditEntries.length + 1,
        actor_user_id: entry.actorUserId ?? null,
        actor_email: entry.actorEmail,
        actor_role: entry.actorRole,
        module: entry.module,
        action: entry.action,
        entity_type: entry.entityType,
        entity_id: entry.entityId,
        summary: entry.summary,
        metadata: entry.metadata,
        created_at: new Date().toISOString(),
      };
      auditEntries.push(row);
      return row;
    },
    async listAuditLogs({ module, search, limit, offset }) {
      const filtered = auditEntries.filter((item) => {
        if (module && module !== "all" && item.module !== module) return false;
        if (search && !item.summary.toLowerCase().includes(search.toLowerCase())) return false;
        return true;
      });
      return { items: filtered.slice(offset, offset + limit), total: filtered.length, limit, offset };
    },
  };

  const service = createSystemService(mockRepo);
  const result = await service.updateSectionSettings(
    "delivery",
    {
      standardFee: 450,
      expressFee: 800,
      freeShippingThreshold: 15000,
      islandwideDelivery: true,
    },
    { id: 1, email: "senuri@haclothing.lk", role: "admin" },
    "127.0.0.1"
  );

  assert.equal(result.settings.delivery.standardFee, 450);
  assert.equal(auditEntries.length, 1);
  assert.equal(auditEntries[0].module, "settings");
  assert.equal(auditEntries[0].action, "UPDATE_DELIVERY_SETTINGS");
  assert.equal(auditEntries[0].actor_email, "senuri@haclothing.lk");

  const query = validateAuditQuery({ module: "settings", limit: "10", offset: "0" });
  const logs = await service.getAuditLogs(query);
  assert.equal(logs.total, 1);
});

test("requireAdmin blocks customer role with 403 on system routes", async () => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = { id: 99, email: "customer@example.com", role: "customer" };
    next();
  });

  const dummyController = createSystemController({
    async getAllSettings() {
      return DEFAULT_CONFIG_MAP;
    },
  });

  app.get("/api/v1/admin/system/settings", requireAdmin, dummyController.getSettings);

  const server = app.listen(0);
  const port = server.address().port;
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/v1/admin/system/settings`);
    assert.equal(res.status, 403);
  } finally {
    server.close();
  }
});
