export async function up(knex) {
  const exists = await knex.schema.hasTable("contact_inquiries");
  if (exists) return;

  await knex.schema.createTable("contact_inquiries", (table) => {
    table.increments("id").primary();
    table.string("reference_code", 32).notNullable().unique();
    table.string("full_name", 120).notNullable();
    table.string("email", 180).notNullable();
    table.string("topic", 80).notNullable().defaultTo("General Inquiry");
    table.string("order_number", 60).nullable();
    table.text("message").notNullable();
    table.string("status", 30).notNullable().defaultTo("new");
    table.timestamp("created_at", { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp("updated_at", { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists("contact_inquiries");
}
