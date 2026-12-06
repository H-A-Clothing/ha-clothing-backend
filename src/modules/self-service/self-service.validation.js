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
