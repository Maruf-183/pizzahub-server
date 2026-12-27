import { Router } from "express";
import multer from "multer";
import { ObjectId } from "mongodb";
import { db } from "../../config/db.js";
import { HttpError } from "../../lib/http-error.js";
import { uploadImage } from "../../lib/imgbb.js";
import { assertCanActivate } from "../../lib/plan.js";
import { authenticate, requireRole } from "../../middleware/auth.js";
import { menuSchema } from "./schema.js";

const items = db.collection("menuItems");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 1024 * 1024, files: 4 },
  fileFilter: (_req, file, done) => done(null, /^image\/(jpeg|png|webp)$/.test(file.mimetype)),
}).array("images", 4);

async function findOwned(id: string, vendorId: ObjectId) {
  if (!ObjectId.isValid(id)) throw new HttpError(404, "Item not found");
  const item = await items.findOne({ _id: new ObjectId(id) });
  if (!item) throw new HttpError(404, "Item not found");
  if (!item.vendorId.equals(vendorId)) throw new HttpError(403, "Forbidden");
  return item;
}

const uploadAll = (files: unknown) =>
  Promise.all(((files ?? []) as Express.Multer.File[]).map(uploadImage));

export const vendorMenu = Router();
vendorMenu.use(authenticate, requireRole("vendor"));

vendorMenu.get("/", async (_req, res) => {
  res.json(await items.find({ vendorId: res.locals.user._id }).sort({ createdAt: -1 }).toArray());
});

vendorMenu.get("/:id", async (req, res) => {
  res.json(await findOwned(String(req.params.id), res.locals.user._id));
});

vendorMenu.post("/", upload, async (req, res) => {
  const data = menuSchema.parse(req.body);
  const images = await uploadAll(req.files);
  if (!images.length) throw new HttpError(400, "A JPG, PNG or WEBP image is required");
  const item = { ...data, images, vendorId: res.locals.user._id, status: "pending", createdAt: new Date() };
  const { insertedId } = await items.insertOne(item);
  res.status(201).json({ ...item, _id: insertedId });
});

vendorMenu.patch("/:id", upload, async (req, res) => {
  const item = await findOwned(String(req.params.id), res.locals.user._id);
  const data = menuSchema.parse(req.body);
  const images = await uploadAll(req.files);
  await items.updateOne(
    { _id: item._id },
    { $set: { ...data, status: "pending", ...(images.length && { images }) }, $unset: { approvedAt: "" } },
  );
  res.json({ message: "Item sent for review" });
});

vendorMenu.patch("/:id/availability", async (req, res) => {
  const item = await findOwned(String(req.params.id), res.locals.user._id);
  if (item.status !== "approved" && !(item.status === "inactive" && item.approvedAt)) {
    throw new HttpError(400, "Only admin approved items can be changed");
  }
  const status = item.status === "approved" ? "inactive" : "approved";
  if (status === "approved") await assertCanActivate(item.vendorId);
  await items.updateOne({ _id: item._id }, { $set: { status } });
  res.json({ status });
});

vendorMenu.delete("/:id", async (req, res) => {
  const item = await findOwned(String(req.params.id), res.locals.user._id);
  await items.deleteOne({ _id: item._id });
  res.json({ message: "Item deleted" });
});