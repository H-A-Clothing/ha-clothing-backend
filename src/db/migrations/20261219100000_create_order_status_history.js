// Order status history. Owner: Member 6. Used by Members 3, 7, 8.

const ORDER_STATUSES = [
  "pending_payment",
  "paid",
  "processing",
  "dispatched",
  "delivered",
  "cancelled",
  "refunded",
];

/** @param {import("knex").Knex} knex */
export async function up(knex) {
  await knex.schema.createTable("order_status_history", (table) => {
    table.increments("id").primary();
    table.integer("order_id").notNullable().references("id").inTable("orders").onDelete("CASCADE");
    table.string("from_status", 30); // null for the first status of an order
    table.string("to_status", 30).notNullable().checkIn(ORDER_STATUSES, "order_status_history_to_status_valid");
    table.integer("changed_by").references("id").inTable("users").onDelete("SET NULL"); // null for system changes
    table.string("note", 500);
    table.timestamp("created_at").notNullable().defaultTo(knex.fn.now());
    table.index(["order_id", "created_at"]);
  });
}

/** @param {import("knex").Knex} knex */
export async function down(knex) {
  await knex.schema.dropTable("order_status_history");
}
