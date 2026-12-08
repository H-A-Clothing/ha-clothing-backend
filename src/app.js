import cors from "cors";
import express from "express";
import { env } from "./config/env.js";
import { checkConnection } from "./config/database.js";
import { errorHandler, notFoundHandler } from "./middleware/error.middleware.js";
import catalogueRoutes from "./modules/catalogue/catalogue.routes.js";
import productsRoutes from "./modules/products/products.routes.js";
import promotionsRoutes, { couponRoutes } from "./modules/promotions/promotions.routes.js";
import financeRoutes from "./modules/finance/finance.routes.js";
import customersRoutes from "./modules/customers/customers.routes.js";
import selfServiceRoutes from "./modules/self-service/self-service.routes.js";
import { UPLOAD_ROOT } from "./config/storage.js";
import productImagesRoutes from "./modules/product-images/product-images.routes.js";
import paymentsRoutes from "./modules/payments/payments.routes.js";
import paymentsStripeRoutes from "./modules/payments-stripe/payments-stripe.routes.js";
import contactRoutes from "./modules/contact/contact.routes.js";
import analyticsRoutes from "./modules/analytics/analytics.routes.js";

export const app = express();
app.use(cors({ origin: env.corsOrigin }));
app.use("/api/v1/payments/stripe/webhook", express.raw({ type: "application/json" }));
app.use(express.json());
app.use("/uploads", express.static(UPLOAD_ROOT));

const api = express.Router();
api.get("/health", async (req, res) => {
  try {
    const db = await checkConnection();
    res.json({ status: "ok", database: "up", databaseName: db.database, time: db.time });
  } catch (error) {
    res.status(503).json({ status: "degraded", database: "down", message: error.message });
  }
});

api.use("/catalogue", catalogueRoutes);
api.use("/admin", productsRoutes);
api.use("/admin", promotionsRoutes);
api.use("/coupons", couponRoutes);
api.use("/admin", productImagesRoutes);
api.use("/expenses", financeRoutes);
api.use("/finance", financeRoutes);
api.use(customersRoutes);
api.use(selfServiceRoutes);
api.use("/payments/stripe", paymentsStripeRoutes);
api.use("/payments", paymentsRoutes);
api.use("/contact", contactRoutes);
api.use("/admin/analytics", analyticsRoutes);

app.use("/api/v1", api);
app.use(notFoundHandler);
app.use(errorHandler);
export default app;
