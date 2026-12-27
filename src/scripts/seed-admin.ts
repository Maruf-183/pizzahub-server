import { client, db } from "../config/db.js";
import { env } from "../config/env.js";

const email = process.env.ADMIN_EMAIL?.toLowerCase();
const password = process.env.ADMIN_PASSWORD;
if (!email || !password) throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD");

const post = (path: string, body: object) =>
  fetch(new URL(`/api/auth/${path}`, env.clientUrl), {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: env.clientUrl },
    body: JSON.stringify(body),
  });

let response = await post("sign-up/email", { name: "Admin", email, password });
if (!response.ok) response = await post("sign-in/email", { email, password });
if (!response.ok) throw new Error(await response.text());

await db.collection("users").updateOne({ email }, { $set: { role: "admin" } });
console.log("Admin is ready");
await client.close();