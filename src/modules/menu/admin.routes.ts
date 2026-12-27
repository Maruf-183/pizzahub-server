import { Router } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { db } from "../../config/db.js";
import { HttpError } from "../../lib/http-error.js";
import { assertCanActivate } from "../../lib/plan.js";
import { authenticate, requireRole } from "../../middleware/auth.js";

const items = db.collection("menuItems");
const statusSchema = z.object({ status: z.enum(["approved", "rejected", "inactive"]) });

async function findItem(id: string) {
  const item = ObjectId.isValid(id) ? await items.findOne({ _id: new ObjectId(id) }) : null;
  if (!item) throw new HttpError(404, "Item not found");
  return item;
}

export const adminMenu = Router();
adminMenu.use(authenticate, requireRole("admin"));

adminMenu.get("/", async (req, res) => {
  const { status, search } = req.query;
  const filter: Record<string, unknown> = {};
  if (typeof status === "string" && status) filter.status = status;
  if (typeof search === "string" && search) {
    filter.itemName = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  }
  res.json(await items.find(filter).sort({ createdAt: -1 }).toArray());
});

adminMenu.patch("/:id/status", async (req, res) => {
  const item = await findItem(String(req.params.id));
  const { status } = statusSchema.parse(req.body);
  if (status === "approved" && item.status !== "approved") await assertCanActivate(item.vendorId);
  await items.updateOne(
    { _id: item._id },
    status === "approved"
      ? { $set: { status, approvedAt: new Date() } }
      : { $set: { status }, $unset: { approvedAt: "" } },
  );
  res.json({ status });
});

adminMenu.delete("/:id", async (req, res) => {
  const item = await findItem(String(req.params.id));
  await items.deleteOne({ _id: item._id });
  res.json({ message: "Item deleted" });
});