// Where uploaded product photos are stored.
// Driver "local": files go to ./uploads and the API serves them at /uploads.
// To use S3 or Cloudinary later, change saveImage/deleteImage here to upload there and return the public URL.
// Nothing else in the project needs to change.
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { env } from "./env.js";

export const UPLOAD_ROOT = path.resolve(process.env.UPLOAD_DIR ?? "uploads");
const PUBLIC_BASE_URL = (process.env.PUBLIC_BASE_URL ?? `http://localhost:${env.port}`).replace(/\/+$/, "");
const FOLDER = "products";

// Saves one image and returns its public URL.
export async function saveImage(buffer, extension, { productId }) {
  const fileName = `${productId}-${Date.now()}-${crypto.randomBytes(4).toString("hex")}.${extension}`;
  const folder = path.join(UPLOAD_ROOT, FOLDER);
  await fs.mkdir(folder, { recursive: true });
  await fs.writeFile(path.join(folder, fileName), buffer);
  return `${PUBLIC_BASE_URL}/uploads/${FOLDER}/${fileName}`;
}

// Deletes the file behind a URL, but only if this storage saved it
// (seeded or external addresses are left alone).
export async function deleteImage(url) {
  const prefix = `${PUBLIC_BASE_URL}/uploads/${FOLDER}/`;
  if (!url.startsWith(prefix)) return;
  const fileName = path.basename(url.slice(prefix.length));
  await fs.rm(path.join(UPLOAD_ROOT, FOLDER, fileName), { force: true });
}