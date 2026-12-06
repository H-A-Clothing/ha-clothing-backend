// Links the 28 product photos to the 17 products from 01_catalogue.js.
//
// The photos are files in the FRONTEND project (public/products/<product-address>-<number>.jpg), and this
// seed saves their short addresses (/products/check-top-1.jpg) in the database. Because the address is short,
// it works on every computer that runs the frontend, and on the hosted site, with no image service.
// Photos an admin uploads later through the admin screen are kept; this seed never removes them.
//
// Safe to run more than once. Run it AFTER 01_catalogue.js with:
//   npm run seed:run -- --specific=02_product_photos.js

// product address -> how many photos it has (-1 is the main one)
const PHOTOS = {
  "polo-t-shirt-rib": 2,
  "knitted-top": 2,
  "purple-long-sleeve-blouse": 2,
  "heart-t-shirt": 2,
  "white-top": 2,
  "floral-oversized-top": 2,
  "white-floral-frock": 2,
  "green-blue-oversized-blouse": 1,
  "leopard-top": 2,
  "white-butterfly-lace-top": 1,
  "bow-oversized-blouse": 1,
  "pooh-t-shirt": 2,
  "dog-paw-t-shirt": 2,
  "puppy-t-shirt": 1,
  "black-butterfly-top": 1,
  "check-top": 2,
  "lace-top": 1,
};

/** @param {import("knex").Knex} knex */
export async function seed(knex) {
  const slugs = Object.keys(PHOTOS);
  const products = await knex("products").whereIn("slug", slugs).select("id", "slug", "name");

  const missing = slugs.filter((slug) => !products.some((product) => product.slug === slug));
  if (missing.length) {
    throw new Error(`Run 01_catalogue.js first. No product found for: ${missing.join(", ")}`);
  }

  let added = 0;
  await knex.transaction(async (trx) => {
    for (const product of products) {
      // Replace only the photos this seed added, so photos uploaded by an admin stay.
      await trx("product_images").where("product_id", product.id).andWhere("url", "like", "/products/%").del();

      const hasMain = await trx("product_images").where({ product_id: product.id, is_primary: true }).first("id");
      const { max } = await trx("product_images").where("product_id", product.id).max("sort_order as max").first();
      const firstOrder = max === null || max === undefined ? 0 : Number(max) + 1;

      const rows = Array.from({ length: PHOTOS[product.slug] }, (_, index) => ({
        product_id: product.id,
        url: `/products/${product.slug}-${index + 1}.jpg`,
        alt_text: product.name,
        sort_order: firstOrder + index,
        is_primary: !hasMain && index === 0, // never a second main photo
      }));
      await trx("product_images").insert(rows);
      added += rows.length;
    }
  });
  console.log(`Linked ${added} photos to ${products.length} products.`);
}