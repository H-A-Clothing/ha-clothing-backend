// Links the product photos to the 17 products from 01_catalogue.js.
//
// The photos are files in the FRONTEND project (public/products/<product-address>-<number>.jpg), and this
// seed saves their short addresses (/products/check-top-1.jpg) in the database. Because the address is short,
// it works on every computer that runs the frontend, and on the hosted site, with no image service.
// Photo 1 is the main photo (front view), photo 2 is usually the back view, and a last wide photo
// can show the colour options. Photos an admin uploads later through the admin screen are kept.
//
// Safe to run more than once. Run it AFTER 01_catalogue.js with:
//   npm run seed:run -- --specific=02_product_photos.js

// Earlier, photos were loaded with the import script, which saved them on one computer under addresses that
// start with http://localhost. Those only work on that computer, so this seed removes them.
// Set to false if an admin has uploaded real photos that start with http://localhost and you want to keep them.
const REMOVE_LOCAL_UPLOADS = true;

// product address -> how many photos it has (-1 is the main one)
const PHOTOS = {
  "polo-t-shirt-rib": 3,
  "knitted-top": 3,
  "purple-long-sleeve-blouse": 3,
  "heart-t-shirt": 3,
  "white-top": 4,
  "floral-oversized-top": 3,
  "white-floral-frock": 3,
  "green-blue-oversized-blouse": 1,
  "leopard-top": 3,
  "white-butterfly-lace-top": 2,
  "bow-oversized-blouse": 2,
  "pooh-t-shirt": 3,
  "dog-paw-t-shirt": 3,
  "puppy-t-shirt": 2,
  "black-butterfly-top": 2,
  "check-top": 3,
  "lace-top": 2,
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
      // Replace only the photos this seed added (and, if asked, the old localhost ones); other uploads stay.
      await trx("product_images").where("product_id", product.id).andWhere("url", "like", "/products/%").del();
      if (REMOVE_LOCAL_UPLOADS) {
        await trx("product_images").where("product_id", product.id).andWhere("url", "like", "http://localhost%").del();
      }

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