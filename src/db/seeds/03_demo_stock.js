// Initialize demo stock without overwriting existing inventory.
// Each newly stocked variant gets an audit movement; rerunning this seed leaves stock unchanged.
const DEMO_STOCK_PER_VARIANT = 5;

/** @param {import("knex").Knex} knex */
export async function seed(knex) {
  let stocked = 0;

  await knex.transaction(async (trx) => {
    const variants = await trx("product_variants").select("id");
    const stockRows = variants.map(({ id }) => ({
      variant_id: id,
      quantity_on_hand: DEMO_STOCK_PER_VARIANT,
    }));

    const inserted = stockRows.length
      ? await trx("stock").insert(stockRows).onConflict("variant_id").ignore().returning("variant_id")
      : [];

    if (inserted.length) {
      await trx("stock_movements").insert(
        inserted.map(({ variant_id }) => ({
          variant_id,
          type: "stock_in",
          quantity_change: DEMO_STOCK_PER_VARIANT,
          reference_type: "seed",
          note: "Initial demo stock",
        }))
      );
    }

    stocked = inserted.length;
  });

  console.log(`Added ${DEMO_STOCK_PER_VARIANT} demo units to ${stocked} variants.`);
}
