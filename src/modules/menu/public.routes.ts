import { Router } from "express";
import { ObjectId, type Document } from "mongodb";
import { z } from "zod";
import { db } from "../../config/db.js";
import { HttpError } from "../../lib/http-error.js";
import { authenticate } from "../../middleware/auth.js";

const items = db.collection("menuItems");

const querySchema = z.object({
  search: z.string().trim().max(60).optional(),
  category: z.string().max(60).optional(),
  location: z.string().trim().max(60).optional(),
  minPrice: z.coerce.number().min(0).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  sort: z.enum(["newest", "price_asc", "price_desc"]).default("newest"),
});

const SORTS = {
  newest: { createdAt: -1 },
  price_asc: { price: 1 },
  price_desc: { price: -1 },
} as const;

const contains = (text: string) => ({ $regex: text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" });

function findItems(match: Document, sort: Document, limit = 60) {
  return items.aggregate([
    { $match: { ...match, status: "approved" } },
    { $lookup: { from: "users", localField: "vendorId", foreignField: "_id", as: "vendor" } },
    { $unwind: "$vendor" },
    { $match: { "vendor.isBlocked": { $ne: true } } },
    { $addFields: { premium: { $and: [
      { $eq: ["$vendor.subscriptionPlan", "premium"] },
      { $gt: [{ $ifNull: ["$vendor.subscriptionExpiresAt", new Date("9999-01-01")] }, new Date()] },
    ] } } },
    { $sort: sort },
    { $limit: limit },
    { $project: {
      itemName: 1, category: 1, description: 1, price: 1, location: 1, images: 1, vendorId: 1, premium: 1,
      "vendor.name": 1, "vendor.businessName": 1,
    } },
  ]).toArray();
}

export const publicMenu = Router();

publicMenu.get("/", async (req, res) => {
  const filled = Object.fromEntries(Object.entries(req.query).filter(([, value]) => value !== ""));
  const { search, category, location, minPrice, maxPrice, sort } = querySchema.parse(filled);
  const match: Document = {};
  if (search) match.itemName = contains(search);
  if (category) match.category = category;
  if (location) match.location = contains(location);
  if (minPrice !== undefined || maxPrice !== undefined) {
    match.price = {
      ...(minPrice !== undefined && { $gte: minPrice }),
      ...(maxPrice !== undefined && { $lte: maxPrice }),
    };
  }
  res.json(await findItems(match, SORTS[sort]));
});

publicMenu.get("/featured", async (_req, res) => {
  res.json(await findItems({}, { premium: -1, createdAt: -1 }, 8));
});

publicMenu.get("/:id", authenticate, async (req, res) => {
  const id = String(req.params.id);
  const [item] = ObjectId.isValid(id) ? await findItems({ _id: new ObjectId(id) }, { _id: 1 }, 1) : [];
  if (!item) throw new HttpError(404, "Item not found");
  res.json(item);
});