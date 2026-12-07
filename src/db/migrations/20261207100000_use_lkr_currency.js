// Team decision (21 Nov 2026): H&A Clothing is a Sri Lankan business, so orders and payments are in LKR.
// Only the default changes; existing rows keep the currency they were saved with.
// Owner: Member 1. Used by Members 2, 6 and 7.

/** @param {import("knex").Knex} knex */
export async function up(knex) {
  await knex.raw("ALTER TABLE orders ALTER COLUMN currency SET DEFAULT 'LKR'");
  await knex.raw("ALTER TABLE payments ALTER COLUMN currency SET DEFAULT 'LKR'");
}

/** @param {import("knex").Knex} knex */
export async function down(knex) {
  await knex.raw("ALTER TABLE orders ALTER COLUMN currency SET DEFAULT 'USD'");
  await knex.raw("ALTER TABLE payments ALTER COLUMN currency SET DEFAULT 'USD'");
}
