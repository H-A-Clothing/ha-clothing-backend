// Finance URL paths.
import { Router } from "express";
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "../../config/env.js";
import * as controller from "./finance.controller.js";

const router = Router();

// Shared auth/role middleware are placeholders in this checkout. Verify the same
// HS256 bearer-token contract locally for report routes until those are implemented.
function requireFinanceAdmin(req, res, next) {
  const token = req.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token || !env.jwtSecret) return res.status(401).json({ message: "Authentication required" });
  try {
    const parts = token.split(".");
    if (parts.length !== 3) throw new Error("Invalid JWT");
    const [header, payload, signature] = parts;
    const decodedHeader = JSON.parse(Buffer.from(header, "base64url").toString());
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (decodedHeader.alg !== "HS256" || !claims.exp || claims.exp <= Date.now() / 1000 || (claims.nbf && claims.nbf > Date.now() / 1000)) throw new Error("Invalid JWT");
    const expected = createHmac("sha256", env.jwtSecret).update(`${header}.${payload}`).digest();
    const actual = Buffer.from(signature, "base64url");
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new Error("Invalid JWT");
    const roles = Array.isArray(claims.roles) ? claims.roles : [claims.role];
    if (!roles.includes("admin")) return res.status(403).json({ message: "Admin role required" });
    req.user = { id: claims.sub ?? null, role: "admin" };
    return next();
  } catch {
    return res.status(401).json({ message: "Invalid or expired authentication token" });
  }
}

router.get("/profit-loss", requireFinanceAdmin, controller.getProfitLossReport);
router.get("/sales-report", requireFinanceAdmin, controller.getSalesReport);
router.get("/product-profitability", requireFinanceAdmin, controller.getProductProfitabilityReport);
router.get("/export/:report", requireFinanceAdmin, controller.exportFinanceReport);

// Match the current project pattern; wire authenticate + requireRole when the shared
// Member 3/8 middleware is merged. Do not edit their middleware from this module.
// router.use(authenticate, requireRole("admin", "manager"));

router.get("/categories", controller.listExpenseCategories);
router.post("/categories", controller.createExpenseCategory);
router.delete("/categories/:id", controller.removeExpenseCategory);

router.get("/", controller.listExpenses);
router.post("/", controller.createExpense);
router.get("/:id", controller.getExpense);
router.patch("/:id", controller.updateExpense);
router.delete("/:id", controller.deleteExpense);

export default router;
