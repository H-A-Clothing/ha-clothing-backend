export async function up(knex) {
  await knex.schema.createTable('returns', (t) => {
    t.increments('id');
    t.integer('order_id').unsigned().notNullable()
      .references('id').inTable('orders').onDelete('CASCADE');
    t.text('type').notNullable();
    t.string('reason', 500).notNullable();
    t.text('status').notNullable().defaultTo('pending');
    t.text('admin_note');
    t.integer('processed_by').unsigned()
      .references('id').inTable('users').onDelete('SET NULL');
    t.timestamp('processed_at', { useTz: true });
    t.timestamps(true, true);
    t.index('order_id');
  });
  await knex.raw(
    `ALTER TABLE returns ADD CONSTRAINT returns_type_check
     CHECK (type IN ('return', 'exchange'))`,
  );
  await knex.raw(
    `ALTER TABLE returns ADD CONSTRAINT returns_status_check
     CHECK (status IN ('pending', 'approved', 'rejected', 'received', 'completed'))`,
  );
  await knex.raw(
    `CREATE TRIGGER returns_set_updated_at BEFORE UPDATE ON returns
     FOR EACH ROW EXECUTE FUNCTION set_updated_at()`,
  );
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('returns');
}
