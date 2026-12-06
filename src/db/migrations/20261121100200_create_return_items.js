export async function up(knex) {
  await knex.schema.createTable('return_items', (t) => {
    t.increments('id');
    t.integer('return_id').unsigned().notNullable()
      .references('id').inTable('returns').onDelete('CASCADE');
    t.integer('order_item_id').unsigned().notNullable()
      .references('id').inTable('order_items').onDelete('CASCADE');
    t.integer('quantity').notNullable();
    t.string('reason', 500);
    t.integer('exchange_variant_id').unsigned()
      .references('id').inTable('product_variants').onDelete('SET NULL');
    t.timestamps(true, true);
    t.index('return_id');
    t.index('order_item_id');
    t.unique(['return_id', 'order_item_id']);
  });
  await knex.raw(
    `ALTER TABLE return_items ADD CONSTRAINT return_items_quantity_positive
     CHECK (quantity > 0)`,
  );
  await knex.raw(
    `CREATE TRIGGER return_items_set_updated_at BEFORE UPDATE ON return_items
     FOR EACH ROW EXECUTE FUNCTION set_updated_at()`,
  );
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('return_items');
}
