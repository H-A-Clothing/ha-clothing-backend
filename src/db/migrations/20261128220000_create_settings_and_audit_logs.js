import { addUpdatedAtTrigger } from "../helpers.js";

const DEFAULT_SETTINGS = [
  {
    section: "store",
    config: JSON.stringify({
      storeName: "H&A Clothing",
      tagline: "Curated Contemporary Womenswear",
      supportEmail: "support@haclothing.lk",
      phone: "+94 74 387 5049",
      whatsapp: "0743875049",
      address: "Negombo Road, Piduruwella, Kurunegala",
      city: "Kurunegala",
      currency: "LKR",
      businessHours: "Mon - Sat: 9:00 AM - 7:00 PM",
    }),
  },
  {
    section: "delivery",
    config: JSON.stringify({
      standardFee: 350,
      expressFee: 650,
      freeShippingThreshold: 10000,
      estimatedStandardDays: "2-4 Business Days",
      estimatedExpressDays: "1-2 Business Days",
      islandwideDelivery: true,
      deliveryNotes: "Orders placed before 2:00 PM are dispatched the same working day.",
    }),
  },
  {
    section: "payment",
    config: JSON.stringify({
      payhereEnabled: true,
      stripeEnabled: true,
      codEnabled: true,
      codMaxOrderAmount: 25000,
      bankTransferEnabled: true,
      bankDetails:
        "Commercial Bank - Kurunegala Branch | A/C: 8001234567 | H&A Clothing (Pvt) Ltd",
      taxRatePercent: 0,
    }),
  },
  {
    section: "policies",
    config: JSON.stringify({
      returnWindowDays: 14,
      returnPolicy:
        "Items may be returned or exchanged within 14 days of delivery in unworn condition with original tags attached.",
      shippingPolicy:
        "Islandwide courier delivery across Sri Lanka. Free standard shipping applies on orders above LKR 10,000.",
      privacyPolicy:
        "H&A Clothing respects your privacy and uses customer data strictly for order fulfillment and customer support.",
      termsOfService:
        "All prices are listed in Sri Lankan Rupees (LKR) and are inclusive of applicable local charges.",
    }),
  },
];

export async function up(knex) {
  await knex.schema.createTable("store_settings", (table) => {
    table.increments("id").primary();
    table.string("section", 50).notNullable().unique();
    table.jsonb("config").notNullable().defaultTo("{}");
    table
      .integer("updated_by")
      .nullable()
      .references("id")
      .inTable("users")
      .onDelete("SET NULL");
    table.timestamp("created_at", { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp("updated_at", { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });

  await addUpdatedAtTrigger(knex, "store_settings");

  await knex("store_settings").insert(DEFAULT_SETTINGS).onConflict("section").ignore();

  await knex.schema.createTable("audit_logs", (table) => {
    table.increments("id").primary();
    table
      .integer("actor_user_id")
      .nullable()
      .references("id")
      .inTable("users")
      .onDelete("SET NULL");
    table.string("actor_email", 255).notNullable().defaultTo("system@haclothing.lk");
    table.string("actor_role", 50).notNullable().defaultTo("admin");
    table.string("module", 60).notNullable();
    table.string("action", 100).notNullable();
    table.string("entity_type", 60).nullable();
    table.string("entity_id", 100).nullable();
    table.text("summary").notNullable();
    table.jsonb("metadata").notNullable().defaultTo("{}");
    table.string("ip_address", 64).nullable();
    table.timestamp("created_at", { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.index(["module", "created_at"]);
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists("audit_logs");
  await knex.schema.dropTableIfExists("store_settings");
}