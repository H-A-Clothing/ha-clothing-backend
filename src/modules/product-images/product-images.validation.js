// Product image request validation.
import { AppError } from "../../utils/errors.js";

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_FILES = 8;

function fail(errors) {
  if (Object.keys(errors).length) throw AppError.badRequest("Validation failed", errors);
}

export function parseId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw AppError.badRequest("Invalid id");
  return id;
}

// The file name and type sent by the browser can be faked, so look at the first bytes of the file.
export function detectImageType(buffer) {
  if (buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "jpg";
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP") return "webp";
  return null;
}

// Extra form fields sent with the photos: color_id (optional) and alt_text (optional).
export function validateUploadFields(body = {}) {
  const errors = {};
  const data = {};

  if (body.color_id !== undefined && body.color_id !== "") {
    const colorId = Number(body.color_id);
    if (!Number.isInteger(colorId) || colorId <= 0) errors.color_id = "Must be a colour id";
    else data.colorId = colorId;
  }
  if (body.alt_text !== undefined && body.alt_text !== "") {
    if (typeof body.alt_text !== "string" || body.alt_text.length > 255) errors.alt_text = "Must be text (max 255 characters)";
    else data.altText = body.alt_text.trim();
  }

  fail(errors);
  return data;
}

// PATCH /images/:imageId   { is_primary?: true, sort_order?, alt_text?, color_id? }
export function validateImageUpdate(body = {}) {
  const errors = {};
  const data = {};

  if (body.is_primary !== undefined) {
    // Only "make this the main photo" is allowed: choosing another photo is how the old one stops being main.
    if (body.is_primary !== true) errors.is_primary = "Can only be set to true. Make another photo the main one instead.";
    else data.is_primary = true;
  }
  if (body.sort_order !== undefined) {
    if (!Number.isInteger(body.sort_order) || body.sort_order < 0) errors.sort_order = "Must be a whole number, 0 or more";
    else data.sort_order = body.sort_order;
  }
  if (body.alt_text !== undefined) {
    if (body.alt_text !== null && (typeof body.alt_text !== "string" || body.alt_text.length > 255)) {
      errors.alt_text = "Must be text (max 255 characters)";
    } else data.alt_text = body.alt_text?.trim() || null;
  }
  if (body.color_id !== undefined) {
    if (body.color_id !== null && (!Number.isInteger(body.color_id) || body.color_id <= 0)) {
      errors.color_id = "Must be a colour id or null";
    } else data.color_id = body.color_id;
  }

  fail(errors);
  return data;
}