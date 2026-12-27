import { ObjectId } from "mongodb";
import { db } from "../config/db.js";
import { HttpError } from "./http-error.js";

export async function assertCanActivate(vendorId: ObjectId) {
  const vendor = await db.collection("users").findOne({ _id: vendorId });
  const expiresAt = vendor?.subscriptionExpiresAt;
  const premium = vendor?.subscriptionPlan === "premium" && (!expiresAt || expiresAt > new Date());
  if (premium) return;
  const active = await db.collection("menuItems").countDocuments({ vendorId, status: "approved" });
  if (active >= 3) throw new HttpError(403, "Free plan allows only 3 active items");
}