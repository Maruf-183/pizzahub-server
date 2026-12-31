import { raw, Router } from "express";
import { ObjectId } from "mongodb";
import Stripe from "stripe";
import { db } from "../../config/db.js";
import { env } from "../../config/env.js";
import { HttpError } from "../../lib/http-error.js";
import { authenticate, requireRole } from "../../middleware/auth.js";

const users = db.collection("users");
const transactions = db.collection("transactions");

function getStripe() {
  if (!process.env.STRIPE_SECRET_KEY) throw new HttpError(503, "Payments are not configured");
  return new Stripe(process.env.STRIPE_SECRET_KEY);
}

async function syncSubscription(subscriptionId: string) {
  const subscription = await getStripe().subscriptions.retrieve(subscriptionId);
  const vendorId = subscription.metadata.vendorId;
  if (!vendorId) return;
  const _id = new ObjectId(vendorId);
  const premium = ["active", "trialing"].includes(subscription.status);
  const periodEnd = subscription.items.data[0].current_period_end;
  await users.updateOne(
    { _id },
    { $set: {
      subscriptionPlan: premium ? "premium" : "free",
      subscriptionExpiresAt: premium ? new Date(periodEnd * 1000) : null,
    } },
  );
  if (premium) return;
  const extra = await db.collection("menuItems")
    .find({ vendorId: _id, status: "approved" }).sort({ createdAt: -1 }).skip(3).toArray();
  await db.collection("menuItems").updateMany(
    { _id: { $in: extra.map((item) => item._id) } },
    { $set: { status: "inactive" } },
  );
}

async function record(key: string, data: Record<string, unknown>) {
  await transactions.updateOne(
    { stripeSessionId: key },
    { $set: data, $setOnInsert: { createdAt: new Date() } },
    { upsert: true },
  );
}

export const webhookRoutes = Router();

webhookRoutes.post("/", raw({ type: "application/json" }), async (req, res) => {
  const stripe = getStripe();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(
      req.body, req.headers["stripe-signature"] as string, process.env.STRIPE_WEBHOOK_SECRET!.trim(),
    );
  } catch (error) { console.error("webhook-debug", (error as Error).message, Buffer.isBuffer(req.body), process.env.STRIPE_WEBHOOK_SECRET?.trim().length); throw new HttpError(400, "Invalid webhook signature");
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object;
    const subscriptionId = session.subscription as string;
    await record(session.id, {
      vendorId: new ObjectId(session.client_reference_id!),
      plan: "premium",
      amount: (session.amount_total ?? 0) / 100,
      currency: session.currency,
      stripeSubscriptionId: subscriptionId,
      status: session.payment_status === "paid" ? "paid" : "unpaid",
    });
    await syncSubscription(subscriptionId);
  }

  if (event.type === "invoice.paid" || event.type === "invoice.payment_failed") {
    const invoice = event.data.object;
    const details = invoice.parent?.subscription_details;
    const vendorId = details?.metadata?.vendorId;
    const paid = event.type === "invoice.paid";
    if (details && vendorId && !(paid && invoice.billing_reason === "subscription_create")) {
      const subscriptionId = details.subscription as string;
      await record(invoice.id!, {
        vendorId: new ObjectId(vendorId),
        plan: "premium",
        amount: invoice.amount_due / 100,
        currency: invoice.currency,
        stripeSubscriptionId: subscriptionId,
        status: paid ? "paid" : "failed",
      });
      await syncSubscription(subscriptionId);
    }
  }

  if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
    await syncSubscription(event.data.object.id);
  }

  res.json({ received: true });
});

export const paymentRoutes = Router();
paymentRoutes.use(authenticate, requireRole("vendor"));

const isPremium = (user: { subscriptionPlan?: string; subscriptionExpiresAt?: Date }) =>
  user.subscriptionPlan === "premium" && (!user.subscriptionExpiresAt || user.subscriptionExpiresAt > new Date());

paymentRoutes.get("/status", (_req, res) => {
  const user = res.locals.user;
  res.json({ premium: isPremium(user), expiresAt: user.subscriptionExpiresAt ?? null });
});

paymentRoutes.post("/checkout", async (_req, res) => {
  const user = res.locals.user;
  if (isPremium(user)) throw new HttpError(409, "You already have Premium");
  const vendorId = String(user._id);
  const session = await getStripe().checkout.sessions.create({
    mode: "subscription",
    customer_email: user.email,
    client_reference_id: vendorId,
    subscription_data: { metadata: { vendorId } },
    line_items: [{
      quantity: 1,
      price_data: {
        currency: "usd",
        unit_amount: 1000,
        recurring: { interval: "month" },
        product_data: { name: "PizzaHub Premium" },
      },
    }],
    success_url: `${env.clientUrl}/payment/success`,
    cancel_url: `${env.clientUrl}/payment/cancel`,
  });
  res.json({ url: session.url });
});

paymentRoutes.post("/cancel", async (_req, res) => {
  const last = await transactions.findOne(
    { vendorId: res.locals.user._id, status: "paid" },
    { sort: { createdAt: -1 } },
  );
  if (!last) throw new HttpError(404, "No subscription found");
  await getStripe().subscriptions.update(last.stripeSubscriptionId, { cancel_at_period_end: true });
  res.json({ message: "Subscription will end after the current period" });
});

