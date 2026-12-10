import { withTransaction } from '../../config/database.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors.js';
import * as repo from './self-service.repository.js';

const CANCELLABLE_STATUSES = ['pending_payment', 'paid', 'processing'];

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

  const [items, payments, cancellations] = await Promise.all([
    repo.listOrderItems(orderId),
    repo.listOrderPayments(orderId),
    repo.listCancellations(userId, orderId),
  ]);
  return { order, items, payments, cancellations };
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

// ---------- reviews ----------

export function listReviews(userId) {
  return repo.listReviews(userId);
}

export function listReviewableItems(userId) {
  return repo.listReviewableItems(userId);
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
