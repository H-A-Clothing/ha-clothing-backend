// Promotion request and response handling.
import * as service from "./promotions.service.js";
import { parseId } from "./promotions.validation.js";

// Express 4 does not catch errors from async handlers, so pass them to next().
const handle = (fn) => (req, res, next) => fn(req, res, next).catch(next);

export const listPromotions = handle(async (req, res) => {
  res.json(await service.listPromotions(req.query));
});

export const getPromotion = handle(async (req, res) => {
  res.json({ data: await service.getPromotion(parseId(req.params.id)) });
});

export const createPromotion = handle(async (req, res) => {
  res.status(201).json({ data: await service.createPromotion(req.body) });
});

export const updatePromotion = handle(async (req, res) => {
  res.json({ data: await service.updatePromotion(parseId(req.params.id), req.body) });
});

export const getPromotionPerformance = handle(async (req, res) => {
  res.json({ data: await service.getPromotionPerformance(parseId(req.params.id)) });
});

export const listCodes = handle(async (req, res) => {
  res.json(await service.listCodes(req.query));
});

export const createCode = handle(async (req, res) => {
  res.status(201).json({ data: await service.createCode(parseId(req.params.id), req.body) });
});

export const updateCode = handle(async (req, res) => {
  res.json({ data: await service.updateCode(parseId(req.params.codeId), req.body) });
});

export const validateCoupon = handle(async (req, res) => {
  res.json({ data: await service.validateCoupon(req.body) });
});