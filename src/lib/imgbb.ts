import { HttpError } from "./http-error.js";

export async function uploadImage(file: Express.Multer.File) {
  const response = await fetch(`https://api.imgbb.com/1/upload?key=${process.env.IMGBB_API_KEY}`, {
    method: "POST",
    body: new URLSearchParams({ image: file.buffer.toString("base64") }),
  });
  if (!response.ok) throw new HttpError(502, "Image upload failed");
  const { data } = (await response.json()) as { data: { url: string } };
  return data.url;
}