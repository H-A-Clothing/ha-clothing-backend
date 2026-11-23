import { withTransaction } from '../../config/database.js';
import {
  BadRequestError, ConflictError, NotFoundError, ValidationError,
} from '../../utils/errors.js';
import * as repo from './self-service.repository.js';

const CANCELLABLE_STATUSES = ['pending_payment', 'paid', 'processing'];
const RETURN_WINDOW_DAYS = 14;

// ---------- orders ----------

export async function listOrders(userId, { page, limit }) {
  const [total, orders] = await Promise.all([
    repo.countOrders(userId),
    repo.listOrders(userId, limit, (page - 1) * limit),
  ]);
  return { orders, pagination: { page, limit, total } };
}

export async function getOrder(userId, orderId) {
  const order = await repo.findOrder(orderId, userId);
  if (!order) throw new NotFoundError('Order not found');

  const [items, payments, cancellations, returns] = await Promise.all([
    repo.listOrderItems(orderId),
    repo.listOrderPayments(orderId),
    repo.listCancellations(userId, orderId),
    repo.listReturns(userId, orderId),
  ]);
  return { order, items, payments, cancellations, returns };
}

// ---------- cancellations ----------

export function listCancellations(userId) {
  return repo.listCancellations(userId);
}

export function requestCancellation(userId, orderId, { reason }) {
  return withTransaction(async (client) => {
    const order = await repo.findOrder(orderId, userId, client, true);
    if (!order) throw new NotFoundError('Order not found');

    if (!CANCELLABLE_STATUSES.includes(order.status)) {
      throw new BadRequestError(`An order that is "${order.status}" cannot be cancelled`);
    }
    if (await repo.hasPendingCancellation(orderId, client)) {
      throw new ConflictError('A cancellation request for this order is already pending');
    }
    return repo.createCancellation(orderId, userId, reason, client);
  });
}

// ---------- returns and exchanges ----------

export function listReturns(userId) {
  return repo.listReturns(userId);
}

export function requestReturn(userId, orderId, { type, reason, items }) {
  return withTransaction(async (client) => {
    const order = await repo.findOrder(orderId, userId, client, true);
    if (!order) throw new NotFoundError('Order not found');

    if (order.status !== 'delivered') {
      throw new BadRequestError('Returns and exchanges are only available for delivered orders');
    }
    const since = new Date(order.delivered_at ?? order.updated_at).getTime();
    const daysSince = (Date.now() - since) / (24 * 60 * 60 * 1000);
    if (daysSince > RETURN_WINDOW_DAYS) {
      throw new BadRequestError(`The ${RETURN_WINDOW_DAYS}-day return window has passed`);
    }

    const ids = items.map((i) => i.order_item_id);
    const orderItems = await repo.findOrderItemsByIds(orderId, ids, client);
    if (orderItems.length !== ids.length) {
      throw new BadRequestError('One or more items do not belong to this order');
    }

    const bought = new Map(orderItems.map((i) => [i.id, i.quantity]));
    const alreadyRequested = new Map(
      (await repo.returnedQuantities(orderId, client)).map((r) => [r.order_item_id, r.quantity]),
    );
    const errors = [];
    items.forEach((item, i) => {
      const available = bought.get(item.order_item_id) - (alreadyRequested.get(item.order_item_id) ?? 0);
      if (item.quantity > available) {
        errors.push({
          field: `items[${i}].quantity`,
          message: `Only ${Math.max(available, 0)} of this item can still be returned`,
        });
      }
    });
    if (errors.length > 0) throw new ValidationError(errors);

    if (type === 'exchange') {
      const variantIds = [...new Set(items.map((i) => i.exchange_variant_id))];
      const found = new Set(await repo.findActiveVariantIds(variantIds, client));
      items.forEach((item, i) => {
        if (!found.has(item.exchange_variant_id)) {
          errors.push({
            field: `items[${i}].exchange_variant_id`,
            message: 'This replacement variant is not available',
          });
        }
      });
      if (errors.length > 0) throw new ValidationError(errors);
    }

    const created = await repo.createReturn(orderId, { type, reason }, client);
    for (const item of items) {
      await repo.createReturnItem(created.id, item, client);
    }
    return { ...created, items };
  });
}

// ---------- refund status ----------

export function listRefunds(userId) {
  return repo.listRefunds(userId);
}

// ---------- reviews ----------

export function listReviews(userId) {
  return repo.listReviews(userId);
}

export async function createReview(userId, data) {
  const item = await repo.findOrderItemForReview(data.order_item_id, userId);
  if (!item) throw new NotFoundError('Order item not found');

  if (item.order_status !== 'delivered') {
    throw new BadRequestError('You can review an item after it has been delivered');
  }
  if (!item.product_id) {
    throw new BadRequestError('This product is no longer available to review');
  }

  try {
    return await repo.createReview(userId, item.product_id, data);
  } catch (err) {
    if (err.code === '23505') {
      throw new ConflictError('You have already reviewed this item');
    }
    throw err;
  }
}
