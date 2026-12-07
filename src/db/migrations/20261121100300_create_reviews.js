export async function up(knex) {
  await knex.schema.createTable('reviews', (t) => {
    t.increments('id');
    t.integer('user_id').unsigned().notNullable()
      .references('id').inTable('users').onDelete('CASCADE');
    t.integer('product_id').unsigned().notNullable()
      .references('id').inTable('products').onDelete('CASCADE');
    t.integer('order_item_id').unsigned().notNullable()
      .references('id').inTable('order_items').onDelete('CASCADE');
    t.smallint('rating').notNullable();
    t.string('title', 150);
    t.text('comment');
    t.text('status').notNullable().defaultTo('published');
    t.timestamps(true, true);
    t.index('user_id');
    t.index('product_id');
    // A purchased item can be reviewed only once.
    t.unique(['order_item_id']);
  });
  await knex.raw(
    `ALTER TABLE reviews ADD CONSTRAINT reviews_rating_range CHECK (rating BETWEEN 1 AND 5)`,
  );
  await knex.raw(
    `ALTER TABLE reviews ADD CONSTRAINT reviews_status_check
     CHECK (status IN ('published', 'hidden'))`,
  );
  await knex.raw(
    `CREATE TRIGGER reviews_set_updated_at BEFORE UPDATE ON reviews
     FOR EACH ROW EXECUTE FUNCTION set_updated_at()`,
  );
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('reviews');
}
