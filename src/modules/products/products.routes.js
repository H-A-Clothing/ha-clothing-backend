// Product URL paths (admin). Mounted at /api/v1/admin in app.js.
import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.js";
import { requireRole } from "../../middleware/role.middleware.js";
import * as controller from "./products.controller.js";

const router = Router();

router.use(authenticate, requireRole("admin"));

router.get("/categories", controller.listCategories);
router.post("/categories", controller.createCategory);
router.patch("/categories/:id", controller.updateCategory);

router.get("/products", controller.listProducts);
router.get("/products/:id", controller.getProduct);
router.post("/products", controller.createProduct);
router.patch("/products/:id", controller.updateProduct);
router.delete("/products/:id", controller.deleteProduct);
router.get("/products/:id/variants", controller.listVariants);
router.post("/products/:id/variants", controller.createVariant);
router.post("/products/:id/variants/bulk", controller.createVariantsBulk);
router.patch("/variants/:variantId", controller.updateVariant);

router.get("/colors", controller.listColors);
router.post("/colors", controller.createColor);
router.patch("/colors/:id", controller.updateColor);

export default router;