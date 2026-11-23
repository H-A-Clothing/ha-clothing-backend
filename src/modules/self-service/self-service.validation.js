import { validateIdParam } from '../customers/customers.validation.js';

export { validateIdParam };

function toInt(raw) {
  if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) return Number(raw);
  return raw;
}

function requiredText(body, field, errors, min, max) {
  const raw = body[field];
  if (typeof raw !== 'string' || raw.trim() === '') {
    errors.push({ field, message: `${field} is required` });
    return undefined;
  }
  const value = raw.trim();
  if (value.length < min || value.length > max) {
    errors.push({ field, message: `${field} must be ${min}-${max} characters` });
    return undefined;
  }
  return value;
}

function optionalText(body, field, errors, max, label = field) {
  const raw = body[field];
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (typeof raw !== 'string') {
    errors.push({ field: label, message: `${label} must be a string` });
    return undefined;
  }
  const value = raw.trim();
  if (value.length > max) {
    errors.push({ field: label, message: `${label} must be at most ${max} characters` });
    return undefined;
  }
  return value || undefined;
}

export function validatePagination(query) {
  const errors = [];
  const page = query.page === undefined ? 1 : toInt(query.page);
  const limit = query.limit === undefined ? 10 : toInt(query.limit);
  if (!Number.isInteger(page) || page < 1) {
    errors.push({ field: 'page', message: 'page must be a positive integer' });
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    errors.push({ field: 'limit', message: 'limit must be between 1 and 50' });
  }
  return { value: { page, limit }, errors };
}

export function validateCancel(body) {
  const errors = [];
  const reason = requiredText(body, 'reason', errors, 5, 500);
  return { value: { reason }, errors };
}

export function validateReturn(body) {
  const errors = [];
  const type = body.type;
  if (!['return', 'exchange'].includes(type)) {
    errors.push({ field: 'type', message: "type must be 'return' or 'exchange'" });
  }
  const reason = requiredText(body, 'reason', errors, 5, 500);

  const items = [];
  if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 20) {
    errors.push({ field: 'items', message: 'items must be a list of 1-20 order items' });
  } else {
    const seen = new Set();
    body.items.forEach((raw, i) => {
      const prefix = `items[${i}]`;
      const entry = raw && typeof raw === 'object' ? raw : {};

      const orderItemId = entry.order_item_id;
      if (!Number.isInteger(orderItemId) || orderItemId < 1) {
        errors.push({ field: `${prefix}.order_item_id`, message: 'order_item_id must be a positive integer' });
      } else if (seen.has(orderItemId)) {
        errors.push({ field: `${prefix}.order_item_id`, message: 'duplicate order item' });
      } else {
        seen.add(orderItemId);
      }

      if (!Number.isInteger(entry.quantity) || entry.quantity < 1) {
        errors.push({ field: `${prefix}.quantity`, message: 'quantity must be a positive integer' });
      }

      const itemReason = optionalText(entry, 'reason', errors, 500, `${prefix}.reason`);

      let exchangeVariantId;
      if (type === 'exchange') {
        if (!Number.isInteger(entry.exchange_variant_id) || entry.exchange_variant_id < 1) {
          errors.push({
            field: `${prefix}.exchange_variant_id`,
            message: 'exchange_variant_id is required for exchanges',
          });
        } else {
          exchangeVariantId = entry.exchange_variant_id;
        }
      } else if (entry.exchange_variant_id !== undefined && entry.exchange_variant_id !== null) {
        errors.push({
          field: `${prefix}.exchange_variant_id`,
          message: 'exchange_variant_id is only for exchanges',
        });
      }

      items.push({
        order_item_id: orderItemId,
        quantity: entry.quantity,
        reason: itemReason,
        exchange_variant_id: exchangeVariantId,
      });
    });
  }

  return { value: { type, reason, items }, errors };
}

export function validateReview(body) {
  const errors = [];
  if (!Number.isInteger(body.order_item_id) || body.order_item_id < 1) {
    errors.push({ field: 'order_item_id', message: 'order_item_id must be a positive integer' });
  }
  if (!Number.isInteger(body.rating) || body.rating < 1 || body.rating > 5) {
    errors.push({ field: 'rating', message: 'rating must be a whole number from 1 to 5' });
  }
  const title = optionalText(body, 'title', errors, 150);
  const comment = optionalText(body, 'comment', errors, 2000);
  return {
    value: { order_item_id: body.order_item_id, rating: body.rating, title, comment },
    errors,
  };
}
