// Uploads product photos through the admin API (the same endpoint the admin screen uses).
// Photo files are named after the product's web address: <slug>-1.jpg, <slug>-2.jpg ...
// The -1 photo becomes the main photo.
//
// Usage:  node scripts/import-product-photos.mjs <photo folder> [--api=http://localhost:3001/api/v1] [--replace]
//   --replace   delete a product's existing photos first (without it, products that already have photos are skipped)
// If the API needs a login token, set API_TOKEN first.
import fs from "node:fs/promises";
import path from "node:path";

const args = process.argv.slice(2);
const folder = args.find((arg) => !arg.startsWith("--"));
const api = (args.find((arg) => arg.startsWith("--api="))?.slice(6) ?? process.env.API_BASE_URL ?? "http://localhost:3001/api/v1").replace(/\/+$/, "");
const replace = args.includes("--replace");
const authHeaders = process.env.API_TOKEN ? { Authorization: `Bearer ${process.env.API_TOKEN}` } : {};

if (!folder) {
  console.error("Usage: node scripts/import-product-photos.mjs <photo folder> [--api=URL] [--replace]");
  process.exit(1);
}

const TYPES = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

async function call(method, route, body, extraHeaders = {}) {
  const response = await fetch(`${api}${route}`, { method, headers: { ...authHeaders, ...extraHeaders }, body });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const details = data?.details ? ` ${JSON.stringify(data.details)}` : "";
    throw new Error(`${method} ${route} -> ${response.status} ${data?.message ?? ""}${details}`);
  }
  return data;
}

async function loadProducts() {
  const bySlug = new Map();
  for (let page = 1; ; page += 1) {
    const { data, meta } = await call("GET", `/admin/products?page=${page}&limit=100`);
    data.forEach((product) => bySlug.set(product.slug, product));
    if (page * meta.limit >= meta.total) return bySlug;
  }
}

// Group the files by product slug, ordered by their number.
const groups = new Map();
for (const file of await fs.readdir(folder)) {
  const match = file.match(/^(.+)-(\d+)\.(jpe?g|png|webp)$/i);
  if (!match) continue;
  const [, slug, number, extension] = match;
  if (!groups.has(slug)) groups.set(slug, []);
  groups.get(slug).push({ file, number: Number(number), type: TYPES[extension.toLowerCase()] });
}
if (!groups.size) {
  console.error(`No photos named <slug>-<number>.jpg found in ${folder}`);
  process.exit(1);
}

let products;
try {
  products = await loadProducts();
} catch (error) {
  console.error(`Could not read the product list from ${api}\n  ${error.cause?.code ?? error.message}\nIs the backend running, and is the --api address right?`);
  process.exit(1);
}
let uploaded = 0, skipped = 0, failed = 0;

for (const [slug, files] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
  const product = products.get(slug);
  if (!product) {
    console.log(`MISSING  ${slug}: no product with this address (run the seed first, or check the file name)`);
    failed += 1;
    continue;
  }
  try {
    const { data: detail } = await call("GET", `/admin/products/${product.id}`);
    if (detail.images.length && !replace) {
      console.log(`SKIPPED  ${slug}: already has ${detail.images.length} photo(s) (use --replace to start again)`);
      skipped += 1;
      continue;
    }
    const oldIds = detail.images.map((image) => image.id);

    const form = new FormData();
    for (const { file, type } of files.sort((a, b) => a.number - b.number)) {
      form.append("images", new Blob([await fs.readFile(path.join(folder, file))], { type }), file);
    }
    const { data: after } = await call("POST", `/admin/products/${product.id}/images`, form);

    // Only now that the new photos are saved, remove the old ones and make the first new photo the main one.
    if (oldIds.length) {
      for (const id of oldIds) await call("DELETE", `/admin/images/${id}`);
      const first = after.filter((image) => !oldIds.includes(image.id)).sort((a, b) => a.sort_order - b.sort_order)[0];
      if (first && !first.is_primary) {
        await call("PATCH", `/admin/images/${first.id}`, JSON.stringify({ is_primary: true }), { "Content-Type": "application/json" });
      }
    }
    console.log(`UPLOADED ${slug}: ${files.length} photo(s)`);
    uploaded += files.length;
  } catch (error) {
    console.log(`FAILED   ${slug}: ${error.message}`);
    failed += 1;
  }
}

console.log(`\nDone: ${uploaded} photo(s) uploaded, ${skipped} product(s) skipped, ${failed} problem(s).`);
process.exit(failed ? 1 : 0);