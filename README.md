# Casa Aji Restaurant Manager

Own restaurant system for Casa Aji, replacing Justo step by step.
Web app (installable on phones and tablets), built with Next.js and MySQL, hosted on cPanel.

## Plan
1. ✅ Base app + menu migrated from Justo
2. ✅ Table (Mesa) ordering: floor map, tabs, modifiers, kitchen screen, split bill, payments, discounts
3. Delivery app orders: Uber Eats, Rappi, PedidosYa inbox
4. Remaining Justo features one at a time (shifts, cash registers, inventory, purchases, reservations, reports, SII tax documents, online store)

## Hosting: cPanel + MySQL
1. **Database:** cPanel → *MySQL Databases*: create a database and a user, add the user to the database with *All privileges*.
2. **Tables:** cPanel → *phpMyAdmin* → select the database → *Import* → upload `db/schema.sql`.
3. **App:** cPanel → *Setup Node.js App* → Create application (Node 20 or newer). Application root: the folder with this code. Startup file: `.next/standalone/server.js`.
   Environment variables:
   - `DATABASE_URL=mysql://USER:PASSWORD@localhost:3306/DATABASE`
   - `APP_PASSWORD` = password staff type once per device to use the app
   - `SETUP_KEY` = password for the `/setup` page (create tables, import from Justo)
4. In the app's terminal: `npm install && npm run build && cp -r public .next/standalone/ && cp -r .next/static .next/standalone/.next/`, then *Restart*.

## Updating the live apps (one click)
GitHub → **Actions** → **Desplegar** → **Run workflow**, pick the branch and `todo`, `casaji` or `mirchi`.
The workflow builds the app for each restaurant and sends it to `/api/deploy` on app.casaji.cl, casaji.cl and app.mirchi.cl (mirchi.cl later).
Each app installs the new build itself (the previous one stays as `.next-old`), then restarts.

One-time setup:
- Repository secret `DEPLOY_SECRET` (Settings → Secrets and variables → Actions).
- The same value as environment variable `DEPLOY_SECRET` in every app in cPanel → Setup Node.js App, then Restart.
- The apps must already run a build that has `/api/deploy` (install this version once by hand).

If an update adds a new library the app loads at runtime, the deploy stops and asks for **Run NPM Install** in cPanel; run the workflow again afterwards.
Rollback by hand: in File Manager rename `.next` to `.next-bad` and `.next-old` to `.next`, then Restart.

## Local development
`cp .env.example .env.local`, set `DATABASE_URL`, then `npm install && npm run dev` and open http://localhost:3000

## Importing the menu from Justo
Export these collections from Justo (as JSONL) into `./justo-export/`, one file per collection:
`justo_stores, justo_menus, justo_categories, justo_products, justo_modifiers, justo_modifier_options, reservation_sectors, reservation_tables, pdv_tab_payment_methods`

Then run:
```
node --env-file=.env.local scripts/import-justo.mjs ./justo-export
```
Re-running is safe: rows are matched by their Justo id.

## Database overview (`db/schema.sql`)
- **Menu:** `menus` (price lists per channel), `categories`, `products`, `product_prices`, `modifier_groups`, `modifier_options`
- **Floor:** `sectors`, `dining_tables`
- **Orders:** `tabs` (a bill: dine-in, takeaway or delivery app order), `tab_items`, `tab_item_modifiers`
- **Money:** `payment_methods`, `tab_payments`, `tab_discounts`, `invoices`
- **People:** `staff` (roles and PIN login)
