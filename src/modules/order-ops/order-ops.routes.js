// Admin order URL paths.
import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validation.middleware.js";
import { requireAnyPermission } from "./order-ops.access.js";
import * as controller from "./order-ops.controller.js";
import { validateOrderIdParam, validateOrderQuery } from "./order-ops.validation.js";

const router = Router();

router.get(
  "/orders",
  authenticate,
  requireAnyPermission("orders:read", "orders:manage"),
  validate(validateOrderQuery, "query"),
  controller.listOrders,
);
router.get(
  "/orders/:id",
  authenticate,
  requireAnyPermission("orders:read", "orders:manage"),
  validate(validateOrderIdParam, "params"),
  controller.getOrder,
);

export default router;
