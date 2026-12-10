// Product image URL paths (admin). Mounted at /api/v1/admin in app.js.
import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.js";
import { requireRole } from "../../middleware/role.middleware.js";
import * as controller from "./product-images.controller.js";

const router = Router();

router.use(authenticate, requireRole("admin"));

router.post("/products/:id/images", controller.uploadImages);
router.patch("/images/:imageId", controller.updateImage);
router.delete("/images/:imageId", controller.deleteImage);

export default router;