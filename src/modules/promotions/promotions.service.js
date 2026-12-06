// Promotion and discount code business rules.
import { AppError } from "../../utils/errors.js";
import { withTransaction } from "../../config/database.js";
import * as repo from "./promotions.repository.js";
import {
  parseCodeListQuery,
  parsePromotionListQuery,
  validateCode,
  validateCodeUpdate,
  validateCouponRequest,
  validatePromotion,
} from "./promotions.validation.js";

const UNIQUE_VIOLATION = "23505";
const toCents = (amount) => Math.round(Number(amount) * 100);
const fromCents = (cents) => cents / 100;

function rethrowConflict(error, message) {
  if (error.code === UNIQUE_VIOLATION) throw AppError.conflict(message);
  throw error;
}

// The database returns decimals as text ("15.00"); the API sends numbers.
const formatPromotion = (row) => ({ ...row, discount_value: Number(row.discount_value) });
const formatCode = (row) => ({ ...row, min_order_amount: Number(row.min_order_amount) });

function assertValueMatchesType(type, value) {
  if (type === "percentage" && Number(value) > 100) {
    throw AppError.badRequest("Validation failed", { discount_value: "A percentage cannot be more than 100" });
  }
}

function assertDateOrder(startsAt, endsAt) {
  if (new Date(endsAt) <= new Date(startsAt)) {
    throw AppError.badRequest("Validation failed", { ends_at: "End date must be after the start date" });
  }
}

async function assertScopeExists({ productIds, categoryIds }) {
  const errors = {};
  if (productIds?.length) {
    const found = await repo.findExistingProductIds(productIds);
    const missing = productIds.filter((id) => !found.includes(id));
    if (missing.length) errors.product_ids = `Product does not exist: ${missing.join(", ")}`;
  }
  if (categoryIds?.length) {
    const found = await repo.findExistingCategoryIds(categoryIds);
    const missing = categoryIds.filter((id) => !found.includes(id));
    if (missing.length) errors.category_ids = `Category does not exist: ${missing.join(", ")}`;
  }
  if (Object.keys(errors).length) throw AppError.badRequest("Validation failed", errors);
}

// ---- Promotions ----
export async function listPromotions(query) {
  const { page, limit, offset, filters } = parsePromotionListQuery(query);
  const { rows, total } = await repo.listPromotions(filters, { limit, offset });
  return { data: rows.map(formatPromotion), meta: { page, limit, total } };
}

export async function getPromotion(id) {
  const promotion = await repo.findPromotionById(id);
  if (!promotion) throw AppError.notFound("Promotion not found");
  const [scope, codes] = await Promise.all([repo.getScope(id), repo.listCodesForPromotion(id)]);
  return {
    ...formatPromotion(promotion),
    product_ids: scope.productIds,
    category_ids: scope.categoryIds,
    codes: codes.map(formatCode),
  };
}

export async function createPromotion(body) {
  const { data, scope } = validatePromotion(body);
  assertValueMatchesType(data.discount_type, data.discount_value);
  assertDateOrder(data.starts_at, data.ends_at);
  if (new Date(data.ends_at) <= new Date()) {
    throw AppError.badRequest("Validation failed", { ends_at: "End date must be in the future" });
  }
  await assertScopeExists(scope);

  const created = await withTransaction(async (client) => {
    const promotion = await repo.insertPromotion(data, client);
    await repo.replaceScope(promotion.id, scope, client);
    return promotion;
  });
  return getPromotion(created.id);
}

export async function updatePromotion(id, body) {
  const { data, scope } = validatePromotion(body, { partial: true });
  if (!Object.keys(data).length && scope.productIds === undefined && scope.categoryIds === undefined) {
    throw AppError.badRequest("Nothing to update");
  }

  const existing = await repo.findPromotionById(id);
  if (!existing) throw AppError.notFound("Promotion not found");

  // The rules depend on the final combination of old and new values.
  assertValueMatchesType(data.discount_type ?? existing.discount_type, data.discount_value ?? existing.discount_value);
  assertDateOrder(data.starts_at ?? existing.starts_at, data.ends_at ?? existing.ends_at);
  await assertScopeExists(scope);

  await withTransaction(async (client) => {
    if (Object.keys(data).length) await repo.updatePromotion(id, data, client);
    await repo.replaceScope(id, scope, client);
  });
  return getPromotion(id);
}

// ---- Discount codes ----
export async function listCodes(query) {
  const { page, limit, offset, filters } = parseCodeListQuery(query);
  const { rows, total } = await repo.listCodes(filters, { limit, offset });
  return { data: rows.map(formatCode), meta: { page, limit, total } };
}

export async function createCode(promotionId, body) {
  const data = validateCode(body);
  if (!(await repo.findPromotionById(promotionId))) throw AppError.notFound("Promotion not found");
  if (await repo.findCodeByCode(data.code)) throw AppError.conflict("This code already exists");
  try {
    return formatCode(await repo.insertCode({ promotion_id: promotionId, ...data }));
  } catch (error) {
    return rethrowConflict(error, "This code already exists");
  }
}

export async function updateCode(codeId, body) {
  const data = validateCodeUpdate(body);
  if (!Object.keys(data).length) throw AppError.badRequest("Nothing to update");

  const existing = await repo.findCodeById(codeId);
  if (!existing) throw AppError.notFound("Discount code not found");

  if (data.usage_limit !== undefined && data.usage_limit !== null && data.usage_limit < existing.times_used) {
    throw AppError.badRequest("Validation failed", {
      usage_limit: `Already used ${existing.times_used} times, so the limit cannot be lower`,
    });
  }
  return formatCode(await repo.updateCode(codeId, data));
}

// ---- Coupon check (called by checkout, also exposed as POST /api/v1/coupons/validate) ----
// Prices come from the database, never from the request.
export async function validateCoupon(body) {
  const { code, items } = validateCouponRequest(body);

  const coupon = await repo.findCodeWithPromotion(code);
  if (!coupon) throw AppError.badRequest("Coupon code not found");
  if (!coupon.code_active || !coupon.promotion_active) throw AppError.badRequest("This coupon is not active");

  const now = new Date();
  if (now < new Date(coupon.starts_at)) throw AppError.badRequest("This promotion has not started yet");
  if (now > new Date(coupon.ends_at)) throw AppError.badRequest("This promotion has expired");
  if (coupon.usage_limit !== null && coupon.times_used >= coupon.usage_limit) {
    throw AppError.badRequest("This coupon has reached its usage limit");
  }

  const variants = await repo.findPricedVariants(items.map((item) => item.variant_id));
  const byVariant = new Map(variants.map((variant) => [variant.variant_id, variant]));
  const unknown = items.filter((item) => !byVariant.has(item.variant_id)).map((item) => item.variant_id);
  if (unknown.length) throw AppError.badRequest("Validation failed", { items: `Item does not exist: ${unknown.join(", ")}` });

  const scope = await repo.getScope(coupon.promotion_id);
  const wholeStore = !scope.productIds.length && !scope.categoryIds.length;

  let subtotal = 0;
  let eligible = 0;
  for (const item of items) {
    const variant = byVariant.get(item.variant_id);
    if (!variant.variant_active || !variant.product_active) {
      throw AppError.badRequest("An item in your cart is no longer available");
    }
    const onSale = variant.sale_price !== null && variant.sale_price !== undefined;
    const line = toCents(onSale ? variant.sale_price : variant.price) * item.quantity;
    subtotal += line;

    const inScope = wholeStore || scope.productIds.includes(variant.product_id) || scope.categoryIds.includes(variant.category_id);
    if (inScope && (coupon.applies_to_sale_items || !onSale)) eligible += line;
  }

  if (subtotal < toCents(coupon.min_order_amount)) {
    throw AppError.badRequest(`Minimum order amount is ${Number(coupon.min_order_amount).toFixed(2)}`);
  }
  if (eligible === 0) throw AppError.badRequest("No items in your cart are eligible for this coupon");

  const value = Number(coupon.discount_value);
  const discount = coupon.discount_type === "percentage"
    ? Math.round((eligible * value) / 100)
    : Math.min(toCents(value), eligible);

  return {
    valid: true,
    code: coupon.code,
    promotion: {
      id: coupon.promotion_id,
      name: coupon.promotion_name,
      discount_type: coupon.discount_type,
      discount_value: value,
    },
    subtotal: fromCents(subtotal),
    eligible_subtotal: fromCents(eligible),
    discount_amount: fromCents(discount),
    total_after_discount: fromCents(subtotal - discount),
  };
}

// Called by checkout when an order is placed. Pass the transaction client so the use is
// counted only if the order is saved. Fails if the limit was reached in the meantime.
export async function redeemCoupon(code, client) {
  const normalized = String(code).trim().toUpperCase();
  const redeemed = await repo.incrementCodeUsage(normalized, client);
  if (!redeemed) throw AppError.conflict("This coupon has reached its usage limit or is no longer active");
  return redeemed;
}

// ---- Performance ----
export async function getPromotionPerformance(id) {
  const promotion = await repo.findPromotionById(id);
  if (!promotion) throw AppError.notFound("Promotion not found");

  const codes = (await repo.getCodePerformance(id)).map((row) => ({
    ...row,
    revenue: Number(row.revenue),
    discount_given: Number(row.discount_given),
  }));
  const sum = (key) => codes.reduce((total, row) => total + row[key], 0);

  return {
    promotion: { id: promotion.id, name: promotion.name, status: promotion.status },
    totals: {
      orders: sum("orders"),
      revenue: Math.round(sum("revenue") * 100) / 100,
      discount_given: Math.round(sum("discount_given") * 100) / 100,
      cancelled_orders: sum("cancelled_orders"),
    },
    codes,
  };
}