export async function up(knex) {
  const hasReply = await knex.schema.hasColumn("contact_inquiries", "admin_reply");
  if (!hasReply) {
    await knex.schema.alterTable("contact_inquiries", (table) => {
      table.text("admin_reply").nullable();
      table.timestamp("replied_at", { useTz: true }).nullable();
    });
  }
}

export async function down(knex) {
  const hasReply = await knex.schema.hasColumn("contact_inquiries", "admin_reply");
  if (hasReply) {
    await knex.schema.alterTable("contact_inquiries", (table) => {
      table.dropColumn("admin_reply");
      table.dropColumn("replied_at");
    });
  }
}
