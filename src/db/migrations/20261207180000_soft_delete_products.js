/** @param {import("knex").Knex} knex */
export async function up(knex) {
  await knex.schema.alterTable("products", (table) => {
    table.timestamp("deleted_at", { useTz: true }).nullable();
  });
}

/** @param {import("knex").Knex} knex */
export async function down(knex) {
  await knex.schema.alterTable("products", (table) => {
    table.dropColumn("deleted_at");
  });
}
