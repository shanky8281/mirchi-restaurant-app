# Mirchi Restaurant Manager

Own restaurant system for Mirchi, replacing Justo step by step.
Web app (installable on phones and tablets), built with Next.js and Supabase.

## Plan
1. **Base app + menu migrated from Justo** (this version)
2. Table (Mesa) ordering: floor map, tabs, kitchen screen, split bill, payments
3. Delivery app orders: Uber Eats, Rappi, PedidosYa inbox
4. Remaining Justo features one at a time (shifts, cash registers, inventory, purchases, reservations, reports, SII tax documents, online store)

## Setup
1. Create a free project at https://supabase.com
2. In the Supabase SQL editor, run `supabase/migrations/0001_init.sql`
3. `cp .env.example .env.local` and fill in the keys (Project Settings → API)
4. `npm install && npm run dev`, then open http://localhost:3000

## Importing the menu from Justo
Export these collections from Justo (as JSONL) into `./justo-export/`, one file per collection:
`justo_stores, justo_menus, justo_categories, justo_products, justo_modifiers, justo_modifier_options, reservation_sectors, reservation_tables, pdv_tab_payment_methods`

Then run:
```
node --env-file=.env.local scripts/import-justo.mjs ./justo-export
```
Re-running is safe: rows are matched by their Justo id.

## Database overview
- **Menu:** `menus` (price lists per channel), `categories`, `products`, `product_prices`, `modifier_groups`, `modifier_options`
- **Floor:** `sectors`, `dining_tables`
- **Orders:** `tabs` (a bill: dine-in, takeaway or delivery app order), `tab_items`, `tab_item_modifiers`
- **Money:** `payment_methods`, `tab_payments`, `tab_discounts`, `invoices`
