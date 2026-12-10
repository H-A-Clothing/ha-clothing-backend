const ORDER_STATUSES = [
  "pending_payment",
  "paid",
  "processing",
  "dispatched",
  "delivered",
  "cancelled",
  "refunded",
];
const MAX_LIMIT = 100;

function integerField(query, name, fallback, min, max, errors) {
  if (query[name] === undefined || query[name] === "") return fallback;
  const value = Number(query[name]);
  if (!Number.isInteger(value) || value < min || (max !== undefined && value > max)) {
    errors.push({
      field: name,
      message: max
        ? `must be a whole number from ${min} to ${max}`
        : "must be a positive whole number",
    });
    return fallback;
  }
  return value;
}

export function validateOrderQuery(query) {
  const errors = [];
  const page = integerField(query, "page", 1, 1, undefined, errors);
  const limit = integerField(query, "limit", 20, 1, MAX_LIMIT, errors);
  const status = query.status || undefined;

  if (status && !ORDER_STATUSES.includes(status)) {
    errors.push({
      field: "status",
      message: `must be one of: ${ORDER_STATUSES.join(", ")}`,
    });
  }

  return { value: { page, limit, status }, errors };
}

export function validateOrderIdParam(params) {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id < 1) {
    return {
      value: params,
      errors: [{ field: "id", message: "id must be a positive integer" }],
    };
  }
  return { value: { id }, errors: [] };
}
