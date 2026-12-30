import { attachDatabasePool } from "@vercel/functions";
import { MongoClient } from "mongodb";
import { env } from "./env.js";

export const client = new MongoClient(env.mongoUri, { maxIdleTimeMS: 5000 });

client.on("topologyClosed", () => {
  const holder = client as unknown as { topology?: unknown };
  holder.topology = undefined;
});

attachDatabasePool(client);

export const db = client.db("pizzahub");
