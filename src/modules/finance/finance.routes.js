// Finance URL paths.
import { Router } from "express";
import { AppError } from "../../utils/errors.js";
import { authenticate } from "../../middleware/auth.middleware.js";
import { requireRole } from "../../middleware/role.middleware.js";
import * as controller from "./finance.controller.js";

const router = Router();

// Kept as a small exported guard for the product-cost service tests and direct use.
export function requireFinanceAdmin(req, res, next) {
  if (!req.user) return next(AppError.unauthorized("Authentication required"));
  const roles = [req.user.role, ...(Array.isArray(req.user.roles) ? req.user.roles : [])]
    .map((role) => typeof role === "string" ? role : role?.name).filter(Boolean);
  if (!roles.includes("admin")) return next(AppError.forbidden("Admin access required"));
  return next();
}

router.use(authenticate, requireRole("admin"));

router.get("/profit-loss", controller.getProfitLossReport);
router.get("/sales-report", controller.getSalesReport);
router.get("/financial-trend", controller.getFinancialTrendReport);
router.get("/product-profitability", controller.getProductProfitabilityReport);
router.get("/export/:report", controller.exportFinanceReport);
router.get("/product-costs", controller.listProductCosts);
router.get("/product-costs/:variantId", controller.getProductCost);

router.get("/categories", controller.listExpenseCategories);
router.post("/categories", controller.createExpenseCategory);
router.delete("/categories/:id", controller.removeExpenseCategory);

router.get("/", controller.listExpenses);
router.post("/", controller.createExpense);
router.get("/:id", controller.getExpense);
router.patch("/:id", controller.updateExpense);
router.delete("/:id", controller.deleteExpense);

export default router;
