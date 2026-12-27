import { z } from "zod";

export const CATEGORIES = [
  "Classic Pizzas",
  "Vegetarian Pizzas",
  "Meat Lovers",
  "Specialty / Gourmet Pizzas",
  "Sides & Appetizers",
  "Beverages & Desserts",
] as const;

export const menuSchema = z.object({
  itemName: z.string().trim().min(2).max(80),
  category: z.enum(CATEGORIES),
  description: z.string().trim().min(10).max(1000),
  price: z.coerce.number().positive().max(100000),
  location: z.string().trim().min(2).max(80),
});