import type { RequestHandler } from "express";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { ObjectId } from "mongodb";
import { db } from "../config/db.js";
import { env } from "../config/env.js";

const jwks = createRemoteJWKSet(new URL("/api/auth/jwks", env.clientUrl));

export const authenticate: RequestHandler = async (req, res, next) => {
  const token = req.headers.authorization?.replace("Bearer ", "");
  let userId: string | undefined;
  try {
    const { payload } = await jwtVerify(token ?? "", jwks, {
      issuer: env.clientUrl,
      audience: env.clientUrl,
    });
    userId = payload.sub;
  } catch {
    return void res.status(401).json({ message: "Unauthorized" });
  }

  const user = await db.collection("users").findOne({ _id: new ObjectId(userId) });
  if (!user) return void res.status(401).json({ message: "Unauthorized" });
  if (user.isBlocked) return void res.status(403).json({ message: "Account blocked" });

  res.locals.user = user;
  next();
};

export const requireRole = (...roles: string[]): RequestHandler => (_req, res, next) => {
  if (!roles.includes(res.locals.user.role)) {
    return void res.status(403).json({ message: "Forbidden" });
  }
  next();
};