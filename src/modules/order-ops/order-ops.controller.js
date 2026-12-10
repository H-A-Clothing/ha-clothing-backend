import * as service from "./order-ops.service.js";

// Express 4 does not catch async errors by itself.
const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

export const listOrders = handle(async (req, res) => {
  res.json(await service.listOrders(req.query));
});

export const getOrder = handle(async (req, res) => {
  res.json(await service.getOrder(req.params.id));
});
