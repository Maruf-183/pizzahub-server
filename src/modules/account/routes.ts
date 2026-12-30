import { Router } from "express";
import { ObjectId, type Document } from "mongodb";
import { z } from "zod";
import { db } from "../../config/db.js";
import { HttpError } from "../../lib/http-error.js";
import { authenticate, requireRole } from "../../middleware/auth.js";

const users = db.collection("users");
const menuItems = db.collection("menuItems");
const orders = db.collection("orders");
const transactions = db.collection("transactions");

const byStatus = (match: Document) =>
  orders.aggregate([{ $match: match }, { $group: { _id: "$status", count: { $sum: 1 } } }]).toArray();

export const statsRoutes = Router();
statsRoutes.use(authenticate);

statsRoutes.get("/", async (_req, res) => {
  const user = res.locals.user;
  if (user.role === "admin") {
    const [totalUsers, vendors, customers, items, pendingItems, payments, chart] = await Promise.all([
      users.countDocuments(),
      users.countDocuments({ role: "vendor" }),
      users.countDocuments({ role: "customer" }),
      menuItems.countDocuments(),
      menuItems.countDocuments({ status: "pending" }),
      transactions.countDocuments(),
      byStatus({}),
    ]);
    return void res.json({
      cards: { "Total users": totalUsers, Vendors: vendors, Customers: customers, "Menu items": items, "Pending items": pendingItems, Transactions: payments },
      chart,
    });
  }

  const vendor = user.role === "vendor";
  const chart = await byStatus(vendor ? { vendorId: user._id } : { customerId: user._id });
  const count = (status: string) => chart.find((row) => row._id === status)?.count ?? 0;

  if (!vendor) {
    const total = chart.reduce((sum, row) => sum + row.count, 0);
    return void res.json({
      cards: { "Total orders": total, Pending: count("pending"), Accepted: count("accepted"), Rejected: count("rejected") },
      chart,
    });
  }

  const [items, active] = await Promise.all([
    menuItems.countDocuments({ vendorId: user._id }),
    menuItems.countDocuments({ vendorId: user._id, status: "approved" }),
  ]);
  res.json({
    cards: { "Menu items": items, "Active items": active, "Pending orders": count("pending"), "Accepted orders": count("accepted"), Plan: user.subscriptionPlan ?? "free" },
    chart,
  });
});

export const adminRoutes = Router();
adminRoutes.use(authenticate, requireRole("admin"));

const publicFields = { name: 1, email: 1, image: 1, role: 1, isBlocked: 1, businessName: 1, subscriptionPlan: 1, createdAt: 1 };

adminRoutes.get("/users", async (req, res) => {
  const { search, role } = req.query;
  const filter: Document = {};
  if (typeof role === "string" && role) filter.role = role;
  if (typeof search === "string" && search) {
    const match = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
    filter.$or = [{ name: match }, { email: match }];
  }
  res.json(await users.find(filter, { projection: publicFields }).sort({ createdAt: -1 }).toArray());
});

adminRoutes.patch("/users/:id/block", async (req, res) => {
  const { isBlocked } = z.object({ isBlocked: z.boolean() }).parse(req.body);
  const id = String(req.params.id);
  if (!ObjectId.isValid(id)) throw new HttpError(404, "User not found");
  const { matchedCount } = await users.updateOne(
    { _id: new ObjectId(id), role: { $ne: "admin" } },
    { $set: { isBlocked } },
  );
  if (!matchedCount) throw new HttpError(404, "User not found");
  res.json({ message: isBlocked ? "User blocked" : "User unblocked" });
});

adminRoutes.get("/transactions", async (_req, res) => {
  res.json(await transactions.aggregate([
    { $sort: { createdAt: -1 } },
    { $lookup: { from: "users", localField: "vendorId", foreignField: "_id", as: "vendor" } },
    { $unwind: "$vendor" },
    { $project: { plan: 1, amount: 1, currency: 1, status: 1, createdAt: 1, "vendor.name": 1, "vendor.email": 1, "vendor.businessName": 1 } },
  ]).toArray());
});

const profileSchema = z.object({
  name: z.string().trim().min(2).max(60),
  image: z.union([z.url({ protocol: /^https?$/ }), z.literal("")]),
  businessName: z.string().trim().max(80).optional(),
});

export const profileRoutes = Router();
profileRoutes.use(authenticate, requireRole("customer", "vendor"));

profileRoutes.get("/", (_req, res) => {
  const { name, email, image, businessName } = res.locals.user;
  res.json({ name, email, image, businessName });
});

profileRoutes.patch("/", async (req, res) => {
  const { name, image, businessName } = profileSchema.parse(req.body);
  const user = res.locals.user;
  await users.updateOne(
    { _id: user._id },
    { $set: { name, image, updatedAt: new Date(), ...(user.role === "vendor" && businessName && { businessName }) } },
  );
  res.json({ message: "Profile updated" });
});