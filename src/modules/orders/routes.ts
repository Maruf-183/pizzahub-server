import { Router } from "express";
import { ObjectId, type Document } from "mongodb";
import { z } from "zod";
import { db } from "../../config/db.js";
import { HttpError } from "../../lib/http-error.js";
import { sendMail } from "../../lib/mail.js";
import { authenticate, requireRole } from "../../middleware/auth.js";

const orders = db.collection("orders");
const today = () => new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString().slice(0, 10);

const orderSchema = z.object({
  itemId: z.string().refine(ObjectId.isValid, "Invalid item"),
  deliveryDate: z.iso.date().refine((date) => date >= today(), "Choose today or a later date"),
  deliveryAddress: z.string().trim().min(5).max(200),
  message: z.string().trim().max(500).default(""),
});

const ownerFilter = (user: Document) =>
  user.role === "vendor" ? { vendorId: user._id } : { customerId: user._id };

function findOrders(match: Document) {
  return orders.aggregate([
    { $match: match },
    { $sort: { createdAt: -1 } },
    { $lookup: { from: "menuItems", localField: "itemId", foreignField: "_id", as: "item" } },
    { $lookup: { from: "users", localField: "vendorId", foreignField: "_id", as: "vendor" } },
    { $lookup: { from: "users", localField: "customerId", foreignField: "_id", as: "customer" } },
    { $unwind: { path: "$item", preserveNullAndEmptyArrays: true } },
    { $unwind: "$vendor" },
    { $unwind: "$customer" },
    { $project: {
      deliveryDate: 1, deliveryAddress: 1, message: 1, status: 1, statusHistory: 1, createdAt: 1,
      "item.itemName": 1, "item.images": 1, "item.price": 1,
      "vendor.name": 1, "vendor.businessName": 1, "customer.name": 1, "customer.email": 1,
    } },
  ]).toArray();
}

async function changeStatus(id: string, owner: Document, status: string) {
  if (!ObjectId.isValid(id)) throw new HttpError(404, "Order not found");
  const _id = new ObjectId(id);
  const order = await orders.findOne({ _id });
  if (!order) throw new HttpError(404, "Order not found");
  const { modifiedCount } = await orders.updateOne(
    { _id, ...owner, status: "pending" },
    { $set: { status }, $push: { statusHistory: { status, at: new Date() } } as Document },
  );
  if (modifiedCount) return;
  const [key, value] = Object.entries(owner)[0];
  if (!order[key].equals(value)) throw new HttpError(403, "Forbidden");
  throw new HttpError(409, "Only pending orders can be changed");
}

export const orderRoutes = Router();
orderRoutes.use(authenticate, requireRole("customer", "vendor"));

orderRoutes.get("/", async (_req, res) => {
  res.json(await findOrders(ownerFilter(res.locals.user)));
});

orderRoutes.get("/:id", async (req, res) => {
  const id = String(req.params.id);
  const [order] = ObjectId.isValid(id)
    ? await findOrders({ _id: new ObjectId(id), ...ownerFilter(res.locals.user) })
    : [];
  if (!order) throw new HttpError(404, "Order not found");
  res.json(order);
});

orderRoutes.post("/", requireRole("customer"), async (req, res) => {
  const data = orderSchema.parse(req.body);
  const item = await db.collection("menuItems").findOne({ _id: new ObjectId(data.itemId), status: "approved" });
  if (!item) throw new HttpError(404, "Item is not available");
  const vendor = await db.collection("users").findOne({ _id: item.vendorId });
  if (!vendor || vendor.isBlocked) throw new HttpError(404, "Item is not available");
  const customerId: ObjectId = res.locals.user._id;
  if (vendor._id.equals(customerId)) throw new HttpError(403, "You cannot order your own item");

  const key = { customerId, itemId: item._id, deliveryDate: data.deliveryDate };
  const duplicate = await orders.findOne({ ...key, status: { $in: ["pending", "accepted"] } });
  if (duplicate) throw new HttpError(409, "You already have an active order for this item on that date");

  const createdAt = new Date();
  await orders.insertOne({
    ...key,
    vendorId: item.vendorId,
    deliveryAddress: data.deliveryAddress,
    message: data.message,
    status: "pending",
    statusHistory: [{ status: "pending", at: createdAt }],
    createdAt,
  });
  res.status(201).json({ message: "Order placed" });
});

orderRoutes.patch("/:id/cancel", requireRole("customer"), async (req, res) => {
  await changeStatus(String(req.params.id), { customerId: res.locals.user._id }, "cancelled");
  res.json({ message: "Order cancelled" });
});

orderRoutes.patch("/:id/status", requireRole("vendor"), async (req, res) => {
  const { status } = z.object({ status: z.enum(["accepted", "rejected"]) }).parse(req.body);
  await changeStatus(String(req.params.id), { vendorId: res.locals.user._id }, status);
  const order = await orders.findOne({ _id: new ObjectId(String(req.params.id)) });
  const customer = await db.collection("users").findOne({ _id: order?.customerId });
  if (customer) {
    await sendMail(customer.email, `Your PizzaHub order was ${status}`,
      `Hi ${customer.name}, your order for ${order?.deliveryDate} was ${status}.`);
  }
  res.json({ message: `Order ${status}` });
});