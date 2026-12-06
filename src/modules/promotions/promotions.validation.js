// Promotion, discount code and coupon request validation.
import { AppError } from "../../utils/errors.js";

export const DISCOUNT_TYPES = ["percentage", "fixed"];
export const PROMOTION_STATUSES = ["active", "upcoming", "expired", "inactive"];
const MAX_MONEY = 99_999_999.99; // decimal(10,2)
const CODE_PATTERN = /^[A-Z0-9-]{3,50}$/;

function fail(errors) {
  if (Object.keys(errors).length) throw AppError.badRequest("Validation failed", errors);
}

export function parseId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw AppError.badRequest("Invalid id");
  return id;
}

function isAmount(value, { allowZero = false } = {}) {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    (allowZero ? value >= 0 : value > 0) &&
    value <= MAX_MONEY &&
    Math.abs(value * 100 - Math.round(value * 100)) < 1e-6
  );
}

function parseDate(value) {
  if (typeof value !== "string") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function idList(value, max = 500) {
  if (!Array.isArray(value) || value.length > max) return null;
  if (!value.every((id) => Number.isInteger(id) && id > 0)) return null;
  return [...new Set(value)];
}

function normalizeCode(value) {
  return typeof value === "string" ? value.trim().toUpperCase() : "";
}

function parsePaging(query, errors) {
  const page = query.page === undefined ? 1 : Number(query.page);
  if (!Number.isInteger(page) || page < 1) errors.page = "Must be a whole number, 1 or more";
  const limit = query.limit === undefined ? 20 : Number(query.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) errors.limit = "Must be between 1 and 100";
  return { page, limit, offset: (page - 1) * limit };
}

function parseBoolean(value, key, errors) {
  if (value === undefined) return undefined;
  if (value === "true") return true;
  if (value === "false") return false;
  errors[key] = "Must be true or false";
  return undefined;
}

// ---- Promotions ----
// Returns { data, scope }: data = promotion columns, scope = product/category ids (undefined = not sent).
export function validatePromotion(body = {}, { partial = false } = {}) {
  const errors = {};
  const data = {};
  const scope = {};

  if (!partial || body.name !== undefined) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name || name.length > 150) errors.name = "Name is required (max 150 characters)";
    else data.name = name;
  }

  if (body.description !== undefined) {
    if (body.description !== null && (typeof body.description !== "string" || body.description.length > 2000)) {
      errors.description = "Must be text (max 2000 characters)";
    } else data.description = body.description?.trim() || null;
  }

  if (!partial || body.discount_type !== undefined) {
    if (!DISCOUNT_TYPES.includes(body.discount_type)) errors.discount_type = `Must be one of: ${DISCOUNT_TYPES.join(", ")}`;
    else data.discount_type = body.discount_type;
  }

  if (!partial || body.discount_value !== undefined) {
    if (!isAmount(body.discount_value)) errors.discount_value = "Must be a positive amount with up to 2 decimals";
    else data.discount_value = body.discount_value;
  }

  for (const key of ["starts_at", "ends_at"]) {
    if (!partial || body[key] !== undefined) {
      const date = parseDate(body[key]);
      if (!date) errors[key] = "Must be a date, e.g. 2026-12-01T00:00:00Z";
      else data[key] = date.toISOString();
    }
  }

  for (const key of ["applies_to_sale_items", "is_active"]) {
    if (body[key] !== undefined) {
      if (typeof body[key] !== "boolean") errors[key] = "Must be true or false";
      else data[key] = body[key];
    }
  }

  for (const [key, field] of [["product_ids", "productIds"], ["category_ids", "categoryIds"]]) {
    if (body[key] !== undefined) {
      const ids = idList(body[key]);
      if (!ids) errors[key] = "Must be a list of ids (max 500)";
      else scope[field] = ids;
    }
  }

  fail(errors);
  return { data, scope };
}

export function parsePromotionListQuery(query = {}) {
  const errors = {};
  const paging = parsePaging(query, errors);
  let status;
  if (query.status !== undefined) {
    if (!PROMOTION_STATUSES.includes(query.status)) errors.status = `Must be one of: ${PROMOTION_STATUSES.join(", ")}`;
    else status = query.status;
  }
  let search;
  if (query.search !== undefined) {
    if (typeof query.search !== "string" || query.search.length > 100) errors.search = "Must be text (max 100 characters)";
    else search = query.search.trim() || undefined;
  }
  fail(errors);
  return { ...paging, filters: { status, search } };
}

// ---- Discount codes ----
export function validateCode(body = {}) {
  const errors = {};
  const data = {};

  const code = normalizeCode(body.code);
  if (!CODE_PATTERN.test(code)) errors.code = "Use 3 to 50 letters, numbers or hyphens";
  else data.code = code;

  if (body.usage_limit !== undefined && body.usage_limit !== null) {
    if (!Number.isInteger(body.usage_limit) || body.usage_limit <= 0) errors.usage_limit = "Must be a positive whole number, or null for unlimited";
    else data.usage_limit = body.usage_limit;
  } else if (body.usage_limit === null) data.usage_limit = null;

  if (body.min_order_amount !== undefined) {
    if (!isAmount(body.min_order_amount, { allowZero: true })) errors.min_order_amount = "Must be 0 or a positive amount with up to 2 decimals";
    else data.min_order_amount = body.min_order_amount;
  }

  if (body.is_active !== undefined) {
    if (typeof body.is_active !== "boolean") errors.is_active = "Must be true or false";
    else data.is_active = body.is_active;
  }

  fail(errors);
  return data;
}

// The code text cannot change: orders refer to it. Disable it and create a new one instead.
export function validateCodeUpdate(body = {}) {
  const errors = {};
  const data = {};

  if (body.code !== undefined) errors.code = "A code cannot be renamed. Disable it and create a new one.";

  if (body.usage_limit !== undefined) {
    if (body.usage_limit !== null && (!Number.isInteger(body.usage_limit) || body.usage_limit <= 0)) {
      errors.usage_limit = "Must be a positive whole number, or null for unlimited";
    } else data.usage_limit = body.usage_limit;
  }

  if (body.min_order_amount !== undefined) {
    if (!isAmount(body.min_order_amount, { allowZero: true })) errors.min_order_amount = "Must be 0 or a positive amount with up to 2 decimals";
    else data.min_order_amount = body.min_order_amount;
  }

  if (body.is_active !== undefined) {
    if (typeof body.is_active !== "boolean") errors.is_active = "Must be true or false";
    else data.is_active = body.is_active;
  }

  fail(errors);
  return data;
}

export function parseCodeListQuery(query = {}) {
  const errors = {};
  const paging = parsePaging(query, errors);

  let promotionId;
  if (query.promotion_id !== undefined) {
    promotionId = Number(query.promotion_id);
    if (!Number.isInteger(promotionId) || promotionId <= 0) errors.promotion_id = "Must be a promotion id";
  }
  const isActive = parseBoolean(query.is_active, "is_active", errors);

  let search;
  if (query.search !== undefined) {
    if (typeof query.search !== "string" || query.search.length > 50) errors.search = "Must be text (max 50 characters)";
    else search = query.search.trim().toUpperCase() || undefined;
  }

  fail(errors);
  return { ...paging, filters: { promotionId, isActive, search } };
}

// ---- Coupon check (checkout) ----
// { code: "SAVE10", items: [{ variant_id: 5, quantity: 2 }] }
export function validateCouponRequest(body = {}) {
  const errors = {};

  const code = normalizeCode(body.code);
  if (!CODE_PATTERN.test(code)) errors.code = "Enter a valid coupon code";

  const quantities = new Map();
  if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 100) {
    errors.items = "Send 1 to 100 cart items";
  } else {
    for (const item of body.items) {
      const ok =
        item && Number.isInteger(item.variant_id) && item.variant_id > 0 &&
        Number.isInteger(item.quantity) && item.quantity >= 1 && item.quantity <= 100;
      if (!ok) {
        errors.items = "Each item needs a variant_id and a quantity from 1 to 100";
        break;
      }
      quantities.set(item.variant_id, (quantities.get(item.variant_id) ?? 0) + item.quantity);
    }
  }

  fail(errors);
  return { code, items: [...quantities].map(([variant_id, quantity]) => ({ variant_id, quantity })) };
}