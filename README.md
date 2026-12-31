# PizzaHub API

Express and MongoDB API for PizzaHub, a role based pizza ordering platform (customer, vendor, admin).

- Live API: https://pizzahub-server-sable.vercel.app/health
- Live site: https://pizzahub-client-ruddy.vercel.app
- Client repo: https://github.com/Maruf-183/pizzahub-client
- Server repo: https://github.com/Maruf-183/pizzahub-server

## Features
Menu moderation, free plan limit, orders, Stripe subscriptions with webhooks, reviews, wishlist, email notifications, admin tools.

## Stack
express, mongodb, jose, zod, multer, stripe, nodemailer, @vercel/functions, dotenv, typescript, tsx

## Run locally
    npm install
    npm run dev
    npm run seed:admin   # client must be running

## Environment variables
PORT, CLIENT_URL, MONGODB_URI, IMGBB_API_KEY, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, EMAIL_USER, EMAIL_PASS, ADMIN_EMAIL, ADMIN_PASSWORD

## Challenges
**Search and sorting:** `GET /api/menu?search=&category=&location=&minPrice=&maxPrice=&sort=newest|price_asc|price_desc`

**JWT verification:** `authenticate` reads the Bearer token, verifies signature, issuer and audience against the client's JWKS, loads the user from the database, and rejects blocked users. `requireRole` then checks the role. Invalid or expired tokens get 401, wrong roles get 403.

**Design:** consistent theme tokens, loading, empty and error states, responsive dashboards and dark mode on the client.
