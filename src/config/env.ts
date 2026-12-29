import "dotenv/config";

function required(key: string) {
  const value = process.env[key];
  if (!value) throw new Error(`Missing environment variable: ${key}`);
  return value;
}

export const env = {
  port: Number(process.env.PORT) || 5000,
  clientUrl: required("CLIENT_URL").replace(/\/+$/, ""),
  mongoUri: required("MONGODB_URI"),
};