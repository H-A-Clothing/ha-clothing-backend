// Finance URL paths.
import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.js";
import { requireRole } from "../../middleware/role.middleware.js";
import * as controller from "./finance.controller.js";

const router = Router();

router.use(authenticate, requireRole("admin"));

router.get("/profit-loss", controller.getProfitLossReport);
router.get("/sales-report", controller.getSalesReport);
router.get("/product-profitability", controller.getProductProfitabilityReport);
router.get("/export/:report", controller.exportFinanceReport);

router.get("/categories", controller.listExpenseCategories);
router.post("/categories", controller.createExpenseCategory);
router.delete("/categories/:id", controller.removeExpenseCategory);

router.get("/", controller.listExpenses);
router.post("/", controller.createExpense);
router.get("/:id", controller.getExpense);
router.patch("/:id", controller.updateExpense);
router.delete("/:id", controller.deleteExpense);

export default router;
