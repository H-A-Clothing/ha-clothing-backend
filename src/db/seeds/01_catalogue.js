// Real catalogue from the owner's Measurements_HA sheet: 17 designs, their sizes and measurements.
// Prices come from you: fill in PRICES below (Rs.) before running.
//
// Safe to run more than once. Running it again resets each product's name, category, price and
// measurements to what is written in this file (it does not touch photos, variants you added or stock).
// Run it with:  npm run seed:run -- --specific=01_catalogue.js
//
// Photos are added afterwards with: node scripts/import-product-photos.mjs <photo folder>

// EDIT: selling price in Rs. for each design number (the "Design No" column of the measurements sheet).
const PRICES = {
  1: 2600, 2: 2850, 3: 1850, 4: 2200, 5: 1950, 6: 2300, 7: 4600, 8: 2100, 9: 2500,
  10: 2600, 11: 2950, 12: 3100, 13: 2650, 14: 2100, 15: 1690, 16: 2600, 17: 5620,
};

// The category names and addresses match the shop menu (T-shirts, Tops, Blouses, Dresses).
const CATEGORIES = [
  { name: "T-shirts", slug: "t-shirts", sort_order: 1 },
  { name: "Tops", slug: "tops", sort_order: 2 },
  { name: "Blouses", slug: "blouses", sort_order: 3 },
  { name: "Dresses", slug: "dresses", sort_order: 4 },
];

// Which category each design belongs to (design number -> category address). Every other design is in "tops".
const CATEGORY_OF = {
  1: "t-shirts", 4: "t-shirts", 12: "t-shirts", 13: "t-shirts", 14: "t-shirts",
  3: "blouses", 8: "blouses", 11: "blouses",
  7: "dresses",
};
// EDIT: replace with the real colours once you know them (the photos of designs 2, 3, 4, 5, 6, 7, 9, 12, 13 and 16
// show several colours). Each size is created in every colour listed here.
const COLOURS = [{ name: "As pictured", hex: "#d9d2e9" }];

// Sizes use the shop's size names: Free (free size), XXL (2XL). Measurements are in inches.
const DESIGNS = [
  { no: 1, name: "Polo T-shirt (Rib)", category: "tops", sizes: [{ size: "Free", length: 19, bust: 15.5, sleeve: 8 }] },
  { no: 2, name: "Knitted Top", category: "tops", sizes: [{ size: "Free", length: 18, bust: 16, sleeve: 5 }] },
  { no: 3, name: "Purple Long Sleeve Blouse", category: "tops", sizes: [
    { size: "M", length: 22, bust: 18, sleeve: 21 },
    { size: "L", length: 22, bust: 20, sleeve: 21 },
    { size: "XL", length: 22, bust: 21, sleeve: 22 },
  ] },
  { no: 4, name: "Heart T-shirt", category: "tops", sizes: [{ size: "Free", length: 23, bust: 20, sleeve: 7 }] },
  { no: 5, name: "White Top", category: "tops", sizes: [{ size: "Free", length: 20, bust: 18.5, sleeve: 5 }] },
  { no: 6, name: "Floral Oversized Top", category: "tops", sizes: [{ size: "Free", length: 26, bust: 23, sleeve: 17 }] },
  { no: 7, name: "White Floral Frock", category: "frocks", sizes: [
    { size: "L", length: 36, bust: 16, sleeve: 10, upper: 12.5 },
    { size: "XL", length: 36, bust: 17, sleeve: 10, upper: 13 },
    { size: "XXL", length: 36, bust: 18, sleeve: 10.5, upper: 13.5 },
  ] },
  { no: 8, name: "Green Blue Oversized Blouse", category: "tops", sizes: [{ size: "Free", length: 23, bust: 20, sleeve: 22 }] },
  { no: 9, name: "Leopard Top", category: "tops", sizes: [{ size: "M", length: 19, bust: 18, sleeve: 19 }] },
  { no: 10, name: "White Butterfly Lace Top", category: "tops", sizes: [
    { size: "Free", length: 16, bust: 18.5, sleeve: 25 },
    { size: "L", length: 19, bust: 19, sleeve: 19 },
    { size: "XL", length: 20, bust: 20, sleeve: 19 },
    { size: "XXL", length: 21, bust: 21, sleeve: 20 },
  ] },
  { no: 11, name: "Bow Oversized Blouse", category: "tops", sizes: [
    { size: "L", length: 23, bust: 20, sleeve: 15 },
    { size: "XL", length: 23.5, bust: 21.5, sleeve: 15 },
    { size: "XXL", length: 24, bust: 23, sleeve: 15 },
  ] },
  { no: 12, name: "Pooh T-shirt", category: "tops", sizes: [{ size: "Free", length: 26, bust: 22, sleeve: 9 }] },
  { no: 13, name: "Dog Paw T-shirt", category: "tops", sizes: [{ size: "Free", length: 27, bust: 22, sleeve: 9.5 }] },
  { no: 14, name: "Puppy T-shirt", category: "tops", sizes: [{ size: "Free", length: 26, bust: 21, sleeve: 8 }] },
  { no: 15, name: "Black Butterfly Top", category: "tops", sizes: [{ size: "Free", length: 23, bust: 16, sleeve: 6 }] },
  { no: 16, name: "Check Top", category: "tops", sizes: [
    { size: "M", length: 19, bust: 14.5, sleeve: 3.5 },
    { size: "L", length: 19, bust: 15.5, sleeve: 3.5 },
    { size: "XL", length: 19, bust: 17, sleeve: 3.5 },
  ] },
  { no: 17, name: "Lace Top", category: "tops", sizes: [{ size: "Free", length: 17, bust: 16, sleeve: 10 }] },
];

const slugify = (text) => String(text).toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const sizeLabel = (size) => (size === "Free" ? "Free size" : size);

function describe(sizes) {
  const parts = [["length", "length"], ["bust", "bust"], ["sleeve", "sleeve"], ["upper", "upper body"]];
  const lines = sizes.map(
    (row) => `${sizeLabel(row.size)}: ${parts.filter(([key]) => row[key] != null).map(([key, label]) => `${label} ${row[key]}`).join(", ")}`
  );
  return [
    "Measurements in inches",
    ...lines,
    "",
    "Bust is measured flat across the chest from armpit to armpit. Length is from the highest point of the shoulder to the bottom hem.",
  ].join("\n");
}

/** @param {import("knex").Knex} knex */
export async function seed(knex) {
  const missing = DESIGNS.filter((design) => !(Number(PRICES[design.no]) > 0)).map((design) => design.no);
  if (missing.length) {
    throw new Error(`Set a selling price in PRICES for design number(s): ${missing.join(", ")}`);
  }

  await knex.transaction(async (trx) => {
    await trx("categories").insert(CATEGORIES).onConflict("slug").ignore();
    await trx("colors").insert(COLOURS).onConflict("name").ignore();

    const categories = await trx("categories").whereIn("slug", CATEGORIES.map((c) => c.slug)).select("id", "slug");
    const categoryId = new Map(categories.map((c) => [c.slug, c.id]));
    const colours = await trx("colors").whereIn("name", COLOURS.map((c) => c.name)).select("id", "name");

    for (const design of DESIGNS) {
      const [product] = await trx("products")
        .insert({
          category_id: categoryId.get(CATEGORY_OF[design.no] ?? "tops"),
          name: design.name,
          slug: slugify(design.name),
          price: PRICES[design.no],
          description: describe(design.sizes),
          is_active: true,
        })
        .onConflict("slug")
        .merge(["category_id", "name", "price", "description"])
        .returning("id");

      const variants = [];
      for (const colour of colours) {
        for (const { size } of design.sizes) {
          variants.push({
            product_id: product.id,
            color_id: colour.id,
            size,
            sku: `D${String(design.no).padStart(2, "0")}-${slugify(colour.name).toUpperCase()}-${size.toUpperCase()}`,
          });
        }
      }
      await trx("product_variants").insert(variants).onConflict("sku").ignore();
            await trx("product_variants").insert(variants).onConflict("sku").ignore();
    }

    // The old "Frocks" category is not used any more (the shop calls it Dresses): remove it once it is empty.
    await trx("categories")
      .where({ slug: "frocks" })
      .whereNotExists(trx("products").whereRaw("products.category_id = categories.id"))
      .del();
  });
   
  console.log(`Seeded ${DESIGNS.length} products.`);
}