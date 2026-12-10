/** @param {import("knex").Knex} knex */
export async function up(knex) {
  await knex.schema.alterTable("products", (table) => {
    table.boolean("is_new_arrival").notNullable().defaultTo(false);
  });

  await knex("products").where("badge", "New").update({ is_new_arrival: true });
}

/** @param {import("knex").Knex} knex */
export async function down(knex) {
  await knex.schema.alterTable("products", (table) => {
    table.dropColumn("is_new_arrival");
  });
}
