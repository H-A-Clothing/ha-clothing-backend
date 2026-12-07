// Product image SQL queries only.
import { query } from "../../config/database.js";

const run = (client) => (client ? (text, params) => client.query(text, params) : query);

export async function findProduct(id) {
  const { rows } = await query("SELECT id, name FROM products WHERE id = $1", [id]);
  return rows[0] ?? null;
}

export async function findColorById(id) {
  const { rows } = await query("SELECT id FROM colors WHERE id = $1", [id]);
  return rows[0] ?? null;
}

export async function listImages(productId) {
  const { rows } = await query(
    "SELECT * FROM product_images WHERE product_id = $1 ORDER BY is_primary DESC, sort_order, id",
    [productId]
  );
  return rows;
}

export async function findImage(id) {
  const { rows } = await query("SELECT * FROM product_images WHERE id = $1", [id]);
  return rows[0] ?? null;
}

// Next sort position and whether the product already has a main photo (for the first upload).
export async function getImageState(productId, client) {
  const { rows } = await run(client)(
    `SELECT COALESCE(MAX(sort_order), -1) + 1 AS next_sort,
            COALESCE(BOOL_OR(is_primary), false) AS has_primary
     FROM product_images WHERE product_id = $1`,
    [productId]
  );
  return { nextSort: Number(rows[0].next_sort), hasPrimary: rows[0].has_primary };
}

export async function insertImage({ product_id, color_id, url, alt_text, sort_order, is_primary }, client) {
  const { rows } = await run(client)(
    `INSERT INTO product_images (product_id, color_id, url, alt_text, sort_order, is_primary)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [product_id, color_id ?? null, url, alt_text ?? null, sort_order, is_primary]
  );
  return rows[0];
}

export async function clearPrimary(productId, client) {
  await run(client)("UPDATE product_images SET is_primary = false WHERE product_id = $1 AND is_primary", [productId]);
}

export async function updateImage(id, data, client) {
  const keys = Object.keys(data);
  const sets = keys.map((key, i) => `${key} = $${i + 1}`).join(", ");
  const { rows } = await run(client)(
    `UPDATE product_images SET ${sets} WHERE id = $${keys.length + 1} RETURNING *`,
    [...Object.values(data), id]
  );
  return rows[0] ?? null;
}

export async function deleteImageRow(id, client) {
  await run(client)("DELETE FROM product_images WHERE id = $1", [id]);
}

// After the main photo is deleted, the first remaining photo takes over.
export async function promoteFirstImage(productId, client) {
  await run(client)(
    `UPDATE product_images SET is_primary = true
     WHERE id = (SELECT id FROM product_images WHERE product_id = $1 ORDER BY sort_order, id LIMIT 1)`,
    [productId]
  );
}