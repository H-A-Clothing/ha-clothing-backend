// Admin order URL paths.
import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.js";
import { requireRole } from "../../middleware/role.middleware.js";
import { validate } from "../../middleware/validation.middleware.js";
import * as controller from "./order-ops.controller.js";
import { validateOrderIdParam, validateOrderQuery } from "./order-ops.validation.js";

const router = Router();

router.get(
  "/orders",
  authenticate,
  requireRole("admin"),
  validate(validateOrderQuery, "query"),
  controller.listOrders,
);
router.get(
  "/orders/:id",
  authenticate,
  requireRole("admin"),
  validate(validateOrderIdParam, "params"),
  controller.getOrder,
);

export default router;
