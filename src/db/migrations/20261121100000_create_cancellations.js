export async function up(knex) {
  await knex.schema.createTable('cancellations', (t) => {
    t.increments('id');
    t.integer('order_id').unsigned().notNullable()
      .references('id').inTable('orders').onDelete('CASCADE');
    t.integer('user_id').unsigned()
      .references('id').inTable('users').onDelete('SET NULL');
    t.string('reason', 500).notNullable();
    t.text('status').notNullable().defaultTo('pending');
    t.text('admin_note');
    t.integer('processed_by').unsigned()
      .references('id').inTable('users').onDelete('SET NULL');
    t.timestamp('processed_at', { useTz: true });
    t.timestamps(true, true);
    t.index('order_id');
    t.index('user_id');
  });
  await knex.raw(
    `ALTER TABLE cancellations ADD CONSTRAINT cancellations_status_check
     CHECK (status IN ('pending', 'approved', 'rejected'))`,
  );
  // Only one open request per order.
  await knex.raw(
    `CREATE UNIQUE INDEX cancellations_one_pending_per_order
     ON cancellations (order_id) WHERE status = 'pending'`,
  );
  await knex.raw(
    `CREATE TRIGGER cancellations_set_updated_at BEFORE UPDATE ON cancellations
     FOR EACH ROW EXECUTE FUNCTION set_updated_at()`,
  );
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('cancellations');
}
