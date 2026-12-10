// Finance URL paths.
import { Router } from "express";
import { AppError } from "../../utils/errors.js";
import * as controller from "./finance.controller.js";

const router = Router();

// The shared auth/role middleware is still a placeholder in this checkout.
// Require an upstream trusted auth middleware to attach req.user; fail closed.
export function requireFinanceAdmin(req, res, next) {
  if (!req.user) return next(AppError.unauthorized("Authentication required"));
  const roleValues = [req.user.role, ...(Array.isArray(req.user.roles) ? req.user.roles : [])]
    .map((role) => typeof role === "string" ? role : role?.name)
    .filter(Boolean);
  if (!roleValues.includes("admin")) return next(AppError.forbidden("Admin access required"));
  return next();
}

// Match the current project pattern; wire authenticate + requireRole when the shared
// Member 3/8 middleware is merged. Do not edit their middleware from this module.
// router.use(authenticate, requireRole("admin", "manager"));

router.get("/categories", controller.listExpenseCategories);
router.post("/categories", controller.createExpenseCategory);
router.delete("/categories/:id", controller.removeExpenseCategory);

router.get("/profit-loss", requireFinanceAdmin, controller.getProfitLossReport);
router.get("/sales-report", requireFinanceAdmin, controller.getSalesReport);
router.get("/product-profitability", requireFinanceAdmin, controller.getProductProfitabilityReport);

router.get("/product-costs", requireFinanceAdmin, controller.listProductCosts);
router.get("/product-costs/:variantId", requireFinanceAdmin, controller.getProductCost);

router.get("/", controller.listExpenses);
router.post("/", controller.createExpense);
router.get("/:id", controller.getExpense);
router.patch("/:id", controller.updateExpense);
router.delete("/:id", controller.deleteExpense);

export default router;
