import "dotenv/config";

function required(key: string) {
  const value = process.env[key];
  if (!value) throw new Error(`Missing environment variable: ${key}`);
  return value;
}

const clientUrl = process.env.VERCEL
  ? "https://pizzahub-client-ruddy.vercel.app"
  : required("CLIENT_URL").replace(/\/+$/, "");

export const env = {
  port: Number(process.env.PORT) || 5000,
  clientUrl,
  mongoUri: required("MONGODB_URI"),
};