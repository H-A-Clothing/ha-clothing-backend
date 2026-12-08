import { query as defaultQuery } from "../../config/database.js";

export const DEFAULT_CONFIG_MAP = {
  store: {
    storeName: "H&A Clothing",
    tagline: "Curated Contemporary Womenswear",
    supportEmail: "support@haclothing.lk",
    phone: "+94 74 387 5049",
    whatsapp: "0743875049",
    address: "Negombo Road, Piduruwella, Kurunegala",
    city: "Kurunegala",
    currency: "LKR",
    businessHours: "Mon - Sat: 9:00 AM - 7:00 PM",
  },
  delivery: {
    standardFee: 350,
    expressFee: 650,
    freeShippingThreshold: 10000,
    estimatedStandardDays: "2-4 Business Days",
    estimatedExpressDays: "1-2 Business Days",
    islandwideDelivery: true,
    deliveryNotes: "Orders placed before 2:00 PM are dispatched the same working day.",
  },
  payment: {
    payhereEnabled: true,
    stripeEnabled: true,
    codEnabled: true,
    codMaxOrderAmount: 25000,
    bankTransferEnabled: true,
    bankDetails:
      "Commercial Bank - Kurunegala Branch | A/C: 8001234567 | H&A Clothing (Pvt) Ltd",
    taxRatePercent: 0,
  },
  policies: {
    returnWindowDays: 14,
    returnPolicy:
      "Items may be returned or exchanged within 14 days of delivery in unworn condition with original tags attached.",
    shippingPolicy:
      "Islandwide courier delivery across Sri Lanka. Free standard shipping applies on orders above LKR 10,000.",
    privacyPolicy:
      "H&A Clothing respects your privacy and uses customer data strictly for order fulfillment and customer support.",
    termsOfService:
      "All prices are listed in Sri Lankan Rupees (LKR) and are inclusive of applicable local charges.",
  },
};

export function createSystemRepository(queryFn = defaultQuery) {
  return {
    async getAllSettings() {
      const { rows } = await queryFn(
        "SELECT section, config, updated_by, updated_at FROM store_settings"
      );

      const merged = structuredClone(DEFAULT_CONFIG_MAP);
      for (const row of rows) {
        if (merged[row.section]) {
          merged[row.section] = {
            ...merged[row.section],
            ...(typeof row.config === "string" ? JSON.parse(row.config) : row.config),
          };
        }
      }
      return merged;
    },

    async upsertSetting(section, config, actorUserId = null) {
      const { rows } = await queryFn(
        `INSERT INTO store_settings (section, config, updated_by)
         VALUES ($1, $2::jsonb, $3)
         ON CONFLICT (section)
         DO UPDATE SET
           config = EXCLUDED.config,
           updated_by = EXCLUDED.updated_by,
           updated_at = NOW()
         RETURNING section, config, updated_by, updated_at`,
        [section, JSON.stringify(config), actorUserId]
      );

      const saved = rows[0];
      return {
        section: saved.section,
        config: typeof saved.config === "string" ? JSON.parse(saved.config) : saved.config,
        updated_by: saved.updated_by,
        updated_at: saved.updated_at,
      };
    },

    async insertAuditLog(entry) {
      const { rows } = await queryFn(
        `INSERT INTO audit_logs (
           actor_user_id, actor_email, actor_role, module, action,
           entity_type, entity_id, summary, metadata, ip_address
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10)
         RETURNING *`,
        [
          entry.actorUserId ?? null,
          entry.actorEmail || "system@haclothing.lk",
          entry.actorRole || "admin",
          entry.module,
          entry.action,
          entry.entityType ?? null,
          entry.entityId != null ? String(entry.entityId) : null,
          entry.summary,
          JSON.stringify(entry.metadata || {}),
          entry.ipAddress ?? null,
        ]
      );

      return rows[0];
    },

    async listAuditLogs({ module, search, limit, offset }) {
      const conditions = [];
      const params = [];

      if (module && module !== "all") {
        params.push(module);
        conditions.push(`module = $${params.length}`);
      }

      if (search) {
        params.push(`%${search}%`);
        const idx = params.length;
        conditions.push(
          `(summary ILIKE $${idx} OR action ILIKE $${idx} OR actor_email ILIKE $${idx})`
        );
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

      const countResult = await queryFn(
        `SELECT COUNT(*)::int AS count FROM audit_logs ${whereClause}`,
        params
      );
      const total = countResult.rows[0]?.count ?? 0;

      const dataParams = [...params, limit, offset];
      const limitIdx = params.length + 1;
      const offsetIdx = params.length + 2;

      const itemsResult = await queryFn(
        `SELECT * FROM audit_logs
         ${whereClause}
         ORDER BY created_at DESC, id DESC
         LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        dataParams
      );

      return {
        items: itemsResult.rows,
        total,
        limit,
        offset,
      };
    },
  };
}

export const defaultSystemRepository = createSystemRepository();