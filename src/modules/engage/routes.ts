import { Router } from "express";
import { ObjectId, type Document } from "mongodb";
import { z } from "zod";
import { db } from "../../config/db.js";
import { HttpError } from "../../lib/http-error.js";
import { authenticate, requireRole } from "../../middleware/auth.js";

const items = db.collection("menuItems");
const users = db.collection("users");

async function approvedItem(id: string) {
  const item = ObjectId.isValid(id) ? await items.findOne({ _id: new ObjectId(id), status: "approved" }) : null;
  if (!item) throw new HttpError(404, "Item not found");
  return item;
}

const average = (list: Document[]) =>
  list.length ? Number((list.reduce((sum, r) => sum + r.rating, 0) / list.length).toFixed(1)) : 0;

export const reviewRoutes = Router();
reviewRoutes.use(authenticate);

reviewRoutes.get("/:id", async (req, res) => {
  const item = await approvedItem(String(req.params.id));
  const all = await items.find({ vendorId: item.vendorId }).project({ reviews: 1 }).toArray();
  const vendorReviews = all.flatMap((row) => row.reviews ?? []);
  const reviews = item.reviews ?? [];
  res.json({
    reviews,
    rating: average(reviews),
    restaurantRating: average(vendorReviews),
    restaurantCount: vendorReviews.length,
  });
});

reviewRoutes.post("/:id", requireRole("customer"), async (req, res) => {
  const { rating, comment } = z.object({
    rating: z.coerce.number().int().min(1).max(5),
    comment: z.string().trim().min(3).max(300),
  }).parse(req.body);
  const item = await approvedItem(String(req.params.id));
  const { _id: userId, name } = res.locals.user;
  await items.updateOne({ _id: item._id }, { $pull: { reviews: { userId } } as Document });
  await items.updateOne(
    { _id: item._id },
    { $push: { reviews: { userId, name, rating, comment, at: new Date() } } as Document },
  );
  res.json({ message: "Review saved" });
});

export const favoriteRoutes = Router();
favoriteRoutes.use(authenticate, requireRole("customer"));

favoriteRoutes.get("/", async (_req, res) => {
  const ids = res.locals.user.favorites ?? [];
  res.json(await items.find({ _id: { $in: ids }, status: "approved" }).project({ reviews: 0 }).toArray());
});

favoriteRoutes.put("/:id", async (req, res) => {
  const item = await approvedItem(String(req.params.id));
  const user = res.locals.user;
  const saved = (user.favorites ?? []).some((id: ObjectId) => id.equals(item._id));
  await users.updateOne(
    { _id: user._id },
    saved ? ({ $pull: { favorites: item._id } } as Document) : { $addToSet: { favorites: item._id } },
  );
  res.json({ saved: !saved });
});
