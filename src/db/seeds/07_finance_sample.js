// Member 7 local report fixture. Every owned business record uses FINSEED markers.
// This seed is safe to rerun and never deletes unmarked rows or truncates tables.
const MARKER = "FINSEED-";
const PRODUCT_SLUG = "finseed-finance-product";
const CATEGORY_SLUG = "finseed-finance-category";
const COLOR_NAME = "FINSEED Lilac";
const SAMPLE_MONTH = "2025-05";
const PRIOR_MONTH = "2025-04";

async function tableExists(knex, table) {
  return knex.schema.hasTable(table);
}

async function cleanup(knex) {
  if (await tableExists(knex, "orders")) {
    const ids = await knex("orders").where("order_number", "like", `${MARKER}%`).pluck("id");
    if (await tableExists(knex, "payments")) {
      const payments = knex("payments");
      if (ids.length) payments.whereIn("order_id", ids).orWhere("reference", "like", `${MARKER}%`);
      else payments.where("reference", "like", `${MARKER}%`);
      await payments.del();
    }
    if (ids.length) await knex("orders").whereIn("id", ids).del();
  } else if (await tableExists(knex, "payments")) {
    await knex("payments").where("reference", "like", `${MARKER}%`).del();
  }
  if (await tableExists(knex, "expenses")) await knex("expenses").where("reference_no", "like", `${MARKER}%`).del();

  if (await tableExists(knex, "products") && await tableExists(knex, "product_variants")) {
    const product = await knex("products").where({ slug: PRODUCT_SLUG }).first("id");
    if (product) {
      const variants = await knex("product_variants").where({ product_id: product.id }).select("id", "sku");
      const hasUnmarkedVariant = variants.some((variant) => !String(variant.sku).startsWith(MARKER));
      const hasExternalUsage = await knex("order_items").join("orders", "orders.id", "order_items.order_id")
        .where((builder) => builder.where("order_items.product_id", product.id).orWhereIn("order_items.variant_id", variants.map((variant) => variant.id)))
        .whereNot("orders.order_number", "like", `${MARKER}%`).first("order_items.id");
      const hasStockMovements = await tableExists(knex, "stock_movements") && variants.length
        ? await knex("stock_movements").whereIn("variant_id", variants.map((variant) => variant.id)).first("id") : null;
      const hasProductImages = await tableExists(knex, "product_images")
        ? await knex("product_images").where({ product_id: product.id }).first("id") : null;
      if (!hasUnmarkedVariant && !hasExternalUsage && !hasStockMovements && !hasProductImages) await knex("products").where({ id: product.id }).del();
    }
  }
  if (await tableExists(knex, "categories") && await tableExists(knex, "products")) {
    const category = await knex("categories").where({ slug: CATEGORY_SLUG }).first("id");
    if (category) {
      const used = await knex("products").where({ category_id: category.id }).first("id");
      if (!used) await knex("categories").where({ id: category.id }).del();
    }
  }
  if (await tableExists(knex, "colors") && await tableExists(knex, "product_variants")) {
    const color = await knex("colors").where({ name: COLOR_NAME }).first("id");
    if (color) {
      const used = await knex("product_variants").where({ color_id: color.id }).first("id");
      if (!used) await knex("colors").where({ id: color.id }).del();
    }
  }
  // Keep the uniquely tagged fixture identity on reruns so no unanticipated
  // foreign key in another module can be nulled or cascaded by its deletion.
}

async function makeOrder(knex, { orderNumber, date, status, quantity, price, cost, adminId }) {
  const [order] = await knex("orders").insert({
    order_number: orderNumber, user_id: adminId, status, customer_email: "finseed-customer@ha-clothing.local",
    delivery_method: "standard", shipping_name: "Finance Sample", shipping_phone: "0000000000",
    shipping_line1: "Finance Test Address", shipping_city: "Colombo", shipping_country: "Sri Lanka",
    subtotal: price * quantity, discount_amount: 0, shipping_fee: 0, tax_amount: 0,
    total: price * quantity, currency: "LKR", placed_at: `${date}T12:00:00Z`,
  }).returning("id");
  const orderId = typeof order === "object" ? order.id : order;
  const variant = await knex("product_variants").where({ sku: `${MARKER}VAR-001` }).first("id");
  await knex("order_items").insert({
    order_id: orderId, variant_id: variant.id, product_id: (await knex("products").where({ slug: PRODUCT_SLUG }).first("id")).id,
    product_name: "Finance Sample Garment", sku: `${MARKER}VAR-001`, size: "M", color: COLOR_NAME,
    quantity, unit_price: price, unit_cost: cost, line_total: price * quantity,
  });
  return orderId;
}

/** @param {import("knex").Knex} knex */
export async function seed(knex) {
  const required = ["roles", "users", "categories", "colors", "products", "product_variants", "stock", "orders", "order_items", "payments", "expenses", "expense_categories"];
  for (const table of required) {
    if (!(await tableExists(knex, table))) {
      console.warn(`[finance seed] Missing ${table}; skipped fixture rows that depend on it.`);
      return;
    }
  }
  await knex.transaction(async (trx) => {
    await cleanup(trx);
    const role = await trx("roles").where({ name: "admin" }).first("id");
    if (!role) {
      console.warn("[finance seed] Admin role is missing; fixture cannot create its nullable audit user.");
      return;
    }
    const [userRow] = await trx("users").insert({
      role_id: role.id, email: "finseed-admin@ha-clothing.local", password_hash: "FINSEED-NOT-A-LOGIN-HASH",
      first_name: "Finance", last_name: "Sample", is_active: true,
    }).onConflict("email").ignore().returning("id");
    const admin = userRow?.id ? userRow : await trx("users").where({ email: "finseed-admin@ha-clothing.local" }).first("id");

    await trx("categories").insert({ name: "Finance Seed", slug: CATEGORY_SLUG, is_active: true }).onConflict("slug").ignore();
    await trx("colors").insert({ name: COLOR_NAME, hex: "#b8a4e3" }).onConflict("name").ignore();
    const category = await trx("categories").where({ slug: CATEGORY_SLUG }).first("id");
    const color = await trx("colors").where({ name: COLOR_NAME }).first("id");
    await trx("products").insert({ category_id: category.id, name: "Finance Sample Garment", slug: PRODUCT_SLUG, price: 1000, is_active: true }).onConflict("slug").ignore();
    const product = await trx("products").where({ slug: PRODUCT_SLUG }).first("id");
    await trx("product_variants").insert({ product_id: product.id, color_id: color.id, size: "M", sku: `${MARKER}VAR-001`, is_active: true }).onConflict("sku").ignore();
    const variant = await trx("product_variants").where({ sku: `${MARKER}VAR-001` }).first("id");
    await trx("stock").insert({ variant_id: variant.id, quantity_on_hand: 100, quantity_reserved: 0, low_stock_threshold: 3, unit_cost: 700 }).onConflict("variant_id").merge();

    const currentOrders = [];
    const providers = ["stripe", "payhere", "stripe", "payhere"];
    for (let index = 0; index < 4; index += 1) {
      const orderId = await makeOrder(trx, { orderNumber: `${MARKER}2025-05-00${index + 1}`, date: `${SAMPLE_MONTH}-15`, status: "paid", quantity: 25, price: 1000, cost: 700, adminId: admin.id });
      currentOrders.push({ id: orderId, provider: providers[index], index });
    }
    const priorOrderId = await makeOrder(trx, { orderNumber: `${MARKER}2025-04-001`, date: `${PRIOR_MONTH}-15`, status: "paid", quantity: 80, price: 1000, cost: 625, adminId: admin.id });
    await makeOrder(trx, { orderNumber: `${MARKER}2025-05-CAN`, date: `${SAMPLE_MONTH}-18`, status: "cancelled", quantity: 10, price: 1000, cost: 700, adminId: admin.id });
    const paymentRows = [...currentOrders, { id: priorOrderId, provider: "stripe", index: 4 }];
    for (const payment of paymentRows) {
      await trx("payments").insert({
        reference: `${MARKER}PAY-${payment.index}`, order_id: payment.id, provider: payment.provider,
        status: "succeeded", idempotency_key: `${MARKER}KEY-${payment.index}`, amount: payment.index === 4 ? 80000 : 25000,
        currency: "LKR", provider_fee: 0, paid_at: `${payment.index === 4 ? PRIOR_MONTH : SAMPLE_MONTH}-16T12:00:00Z`,
      });
    }
    const expenseNames = ["Marketing", "Transport", "Packaging", "Rent"];
    const amountByName = { Marketing: 3500, Transport: 1200, Packaging: 800, Rent: 6000 };
    for (const name of expenseNames) {
      const expenseCategory = await trx("expense_categories").whereRaw("lower(name)=lower(?)", [name]).first("id");
      if (!expenseCategory) {
        console.warn(`[finance seed] Expense category '${name}' is unavailable; skipped that expense.`);
        continue;
      }
      await trx("expenses").insert({
        category_id: expenseCategory.id, beneficiary: `FINSEED ${name}`, description: `Sample ${name.toLowerCase()} expense`,
        amount: amountByName[name], expense_date: `${SAMPLE_MONTH}-16`, payment_method: "Bank transfer",
        reference_no: `${MARKER}EXP-${name.replace(/\W+/g, "-").toUpperCase()}`, created_by: admin.id,
      });
    }
    const priorRent = await trx("expense_categories").whereRaw("lower(name)=lower(?)", ["Rent"]).first("id");
    if (priorRent) await trx("expenses").insert({
      category_id: priorRent.id, beneficiary: "FINSEED Prior Rent", description: "Prior period sample rent",
      amount: 5500, expense_date: `${PRIOR_MONTH}-16`, payment_method: "Bank transfer",
      reference_no: `${MARKER}EXP-PRIOR-RENT`, created_by: admin.id,
    });

    for (const table of ["purchase_orders", "purchase_order_items"]) {
      if (!(await tableExists(trx, table))) console.warn(`[finance seed] ${table} is absent; skipped lot/FIFO fixture data.`);
    }
    if (!(await trx.schema.hasColumn("expenses", "status"))) console.warn("[finance seed] expenses.status is absent; skipped voided-expense fixture.");
    if (!(await trx.schema.hasColumn("payments", "method"))) console.warn("[finance seed] payments.method is absent; COD and bank-transfer payment rows cannot be represented.");
    if (!(await trx.schema.hasColumn("expenses", "sales_channel"))) console.info("[finance seed] sales_channel is absent; channel sample rows skipped.");
    if (!(await trx("expense_categories").whereRaw("lower(name)=lower(?)", ["Delivery"]).first("id"))) console.warn("[finance seed] Delivery expense category is absent; skipped delivery expense without creating a permanent unmarked category.");
  });
}
