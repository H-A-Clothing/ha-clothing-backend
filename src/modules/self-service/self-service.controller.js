import * as service from './self-service.service.js';

// Express 4 does not catch async errors by itself.
const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

export const listOrders = handle(async (req, res) => {
  res.json(await service.listOrders(req.user.id, req.query));
});

export const getOrder = handle(async (req, res) => {
  res.json(await service.getOrder(req.user.id, req.params.id));
});

export const listCancellations = handle(async (req, res) => {
  res.json({ cancellations: await service.listCancellations(req.user.id) });
});

export const requestCancellation = handle(async (req, res) => {
  const cancellation = await service.requestCancellation(req.user.id, req.params.id, req.body);
  res.status(201).json({ cancellation });
});

export const listReturns = handle(async (req, res) => {
  res.json({ returns: await service.listReturns(req.user.id) });
});

export const requestReturn = handle(async (req, res) => {
  const created = await service.requestReturn(req.user.id, req.params.id, req.body);
  res.status(201).json({ return: created });
});

export const listRefunds = handle(async (req, res) => {
  res.json({ refunds: await service.listRefunds(req.user.id) });
});

export const listReviews = handle(async (req, res) => {
  res.json({ reviews: await service.listReviews(req.user.id) });
});

export const createReview = handle(async (req, res) => {
  res.status(201).json({ review: await service.createReview(req.user.id, req.body) });
});
