import express, { type ErrorRequestHandler } from "express";
import { env } from "./config/env.js";
import { authenticate } from "./middleware/auth.js";

const app = express();
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.get("/api/me", authenticate, (_req, res) => {
  const { name, email, role } = res.locals.user;
  res.json({ name, email, role });
});

const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ message: "Something went wrong" });
};
app.use(handleError);

app.listen(env.port, () => console.log(`Server running on ${env.port}`));