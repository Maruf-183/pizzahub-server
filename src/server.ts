import express, { type ErrorRequestHandler } from "express";
import multer from "multer";
import { ZodError } from "zod";
import { env } from "./config/env.js";
import { HttpError } from "./lib/http-error.js";
import { authenticate } from "./middleware/auth.js";
import { adminMenu } from "./modules/menu/admin.routes.js";
import { vendorMenu } from "./modules/menu/vendor.routes.js";
import { publicMenu } from "./modules/menu/public.routes.js";
import { adminRoutes, profileRoutes, statsRoutes } from "./modules/account/routes.js";
import { favoriteRoutes, reviewRoutes } from "./modules/engage/routes.js";
import { orderRoutes } from "./modules/orders/routes.js";
import { paymentRoutes, webhookRoutes } from "./modules/payments/routes.js";

const app = express();
app.use("/api/payments/webhook", webhookRoutes);
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.get("/api/me", authenticate, (_req, res) => {
  const { name, email, role } = res.locals.user;
  res.json({ name, email, role });
});

app.use("/api/vendor/menu", vendorMenu);
app.use("/api/admin/menu", adminMenu);
app.use("/api/menu", publicMenu);
app.use("/api/orders", orderRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/favorites", favoriteRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/stats", statsRoutes);
app.use("/api/profile", profileRoutes);
app.use("/api/admin", adminRoutes);

const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof HttpError) return void res.status(error.status).json({ message: error.message });
  if (error instanceof ZodError) {
    const [issue] = error.issues;
    return void res.status(400).json({ message: `${issue.path.join(".")}: ${issue.message}` });
  }
  if (error instanceof multer.MulterError) return void res.status(400).json({ message: error.message });
  console.error(error);
  res.status(500).json({ message: "Something went wrong" });
};
app.use(handleError);

app.listen(env.port, () => console.log(`Server running on ${env.port}`));