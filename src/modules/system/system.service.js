import { defaultSystemRepository } from "./system.repository.js";
import { validateAuditQuery, validateSectionPayload } from "./system.validation.js";

const SECTION_LABELS = {
  store: "Store Information",
  delivery: "Delivery & Shipping",
  payment: "Payment Methods",
  policies: "Store Policies",
};

export function createSystemService(repo = defaultSystemRepository) {
  async function recordAuditEvent({
    actor = {},
    module,
    action,
    entityType = null,
    entityId = null,
    summary,
    metadata = {},
    ipAddress = null,
  }) {
    try {
      return await repo.insertAuditLog({
        actorUserId: actor.id ?? null,
        actorEmail: actor.email || "admin@haclothing.lk",
        actorRole: actor.role || "admin",
        module,
        action,
        entityType,
        entityId,
        summary,
        metadata,
        ipAddress,
      });
    } catch {
      return null;
    }
  }

  return {
    recordAuditEvent,

    async getAllSettings() {
      return repo.getAllSettings();
    },

    async updateSectionSettings(section, rawPayload, actor = {}, ipAddress = null) {
      const cleanConfig = validateSectionPayload(section, rawPayload);
      const saved = await repo.upsertSetting(section, cleanConfig, actor.id ?? null);

      await recordAuditEvent({
        actor,
        module: "settings",
        action: `UPDATE_${section.toUpperCase()}_SETTINGS`,
        entityType: "store_settings",
        entityId: section,
        summary: `Updated ${SECTION_LABELS[section] || section} configuration`,
        metadata: { section, updatedFields: Object.keys(cleanConfig) },
        ipAddress,
      });

      const allSettings = await repo.getAllSettings();
      return {
        updatedSection: saved,
        settings: allSettings,
      };
    },

    async getAuditLogs(rawQuery) {
      const filters = validateAuditQuery(rawQuery);
      return repo.listAuditLogs(filters);
    },

    async logCustomEvent(body, actor = {}, ipAddress = null) {
      if (!body?.module || !body?.action || !body?.summary) {
        const err = new Error("module, action, and summary are required.");
        err.status = 400;
        throw err;
      }

      return recordAuditEvent({
        actor,
        module: String(body.module).trim().toLowerCase(),
        action: String(body.action).trim().toUpperCase(),
        entityType: body.entityType || null,
        entityId: body.entityId || null,
        summary: String(body.summary).trim(),
        metadata: body.metadata || {},
        ipAddress,
      });
    },
  };
}

export const systemService = createSystemService();
export const recordAuditEvent = systemService.recordAuditEvent;