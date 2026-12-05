-- Mirchi Restaurant App: core schema (menu, tables, orders, payments)
-- Every table imported from Justo keeps its original id in justo_id so re-imports update instead of duplicating.

create extension if not exists "pgcrypto";

-- ───────────── Stores and menus ─────────────
create table stores (
  id uuid primary key default gen_random_uuid(),
  justo_id text unique,
  name text not null,
  address text,
  phone text,
  timezone text not null default 'America/Santiago',
  accepts_dine_in boolean default true,
  accepts_takeaway boolean default true,
  accepts_delivery boolean default true,
  created_at timestamptz default now()
);

-- A menu = a price list. Justo uses separate menus for e.g. dine-in vs delivery apps (delivery prices are higher).
create table menus (
  id uuid primary key default gen_random_uuid(),
  justo_id text unique,
  name text not null,
  channels text[] default '{}',          -- e.g. {pos, uber, rappi, pedidosya, web}
  store_ids uuid[] default '{}',         -- empty = all stores
  schedule jsonb,                        -- open periods, closed days
  priority int default 0,
  disabled boolean default false
);

create table categories (
  id uuid primary key default gen_random_uuid(),
  justo_id text unique,
  parent_id uuid references categories(id),
  name text not null,
  description text,
  image_url text,
  sort_index int default 0
);

create table products (
  id uuid primary key default gen_random_uuid(),
  justo_id text unique,
  name text not null,
  internal_name text,
  description text,
  kitchen_note text,                     -- shown on kitchen ticket (Justo posDescription)
  image_url text,
  barcode text,
  sort_index int default 0,
  tax_info jsonb,
  active boolean default true,
  created_at timestamptz default now()
);

create table product_categories (
  product_id uuid references products(id) on delete cascade,
  category_id uuid references categories(id) on delete cascade,
  primary key (product_id, category_id)
);

-- Price and availability of a product in each menu
create table product_prices (
  product_id uuid references products(id) on delete cascade,
  menu_id uuid references menus(id) on delete cascade,
  price int not null,                    -- CLP, tax included
  available boolean default true,
  primary key (product_id, menu_id)
);

-- Modifier groups: "Choose spice level", "Extras", min/max selections
create table modifier_groups (
  id uuid primary key default gen_random_uuid(),
  justo_id text unique,
  name text not null,
  short_name text,
  min_select int default 0,
  max_select int,                        -- null = no limit
  optional boolean default true
);

create table modifier_options (
  id uuid primary key default gen_random_uuid(),
  justo_id text unique,
  group_id uuid references modifier_groups(id) on delete cascade,
  name text not null,
  max_qty int default 1,
  sort_index int default 0
);

create table modifier_option_prices (
  option_id uuid references modifier_options(id) on delete cascade,
  menu_id uuid references menus(id) on delete cascade,
  price int not null default 0,
  available boolean default true,
  primary key (option_id, menu_id)
);

create table product_modifier_groups (
  product_id uuid references products(id) on delete cascade,
  group_id uuid references modifier_groups(id) on delete cascade,
  sort_index int default 0,
  primary key (product_id, group_id)
);

-- ───────────── Floor plan (Mesas) ─────────────
create table sectors (
  id uuid primary key default gen_random_uuid(),
  justo_id text unique,
  store_id uuid references stores(id) on delete cascade,
  name text not null,
  sort_index int default 0
);

create table dining_tables (
  id uuid primary key default gen_random_uuid(),
  justo_id text unique,
  store_id uuid references stores(id) on delete cascade,
  sector_id uuid references sectors(id) on delete set null,
  name text not null,
  min_capacity int default 1,
  max_capacity int default 4,
  pos_x int, pos_y int                   -- position on the floor map
);

-- ───────────── Staff ─────────────
create table staff (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique,              -- Supabase auth user
  store_id uuid references stores(id),
  name text not null,
  role text not null default 'waiter' check (role in ('owner','manager','cashier','waiter','kitchen')),
  pin text,                              -- quick PIN login on shared tablets
  active boolean default true
);

-- ───────────── Orders (Justo "cuentas" / tabs) ─────────────
-- One tab = one bill. Dine-in tabs have tables; delivery app orders have a channel.
create table tabs (
  id uuid primary key default gen_random_uuid(),
  store_id uuid references stores(id) not null,
  code text,                             -- short human code, e.g. A12
  type text not null default 'mesa' check (type in ('mesa','virtual')),
  origin text not null default 'pos' check (origin in ('pos','qr','totem','web','channel')),
  service text not null default 'enMesa' check (service in ('enMesa','paraServir','paraLlevar','delivery')),
  channel text,                          -- uber | rappi | pedidosya | justo | null
  channel_order_id text,                 -- id of the order in the delivery app
  channel_state text check (channel_state in ('pending','accepted','ready','picked_up','rejected','cancelled')),
  customer_name text,
  customer_phone text,
  delivery_address text,
  guests int default 1,
  menu_id uuid references menus(id),
  status text not null default 'open' check (status in ('open','closed','voided')),
  notes text,
  opened_by uuid references staff(id),
  opened_at timestamptz default now(),
  closed_at timestamptz,
  void_reason text,
  unique (channel, channel_order_id)
);

create table tab_tables (
  tab_id uuid references tabs(id) on delete cascade,
  table_id uuid references dining_tables(id),
  primary key (tab_id, table_id)
);

create table tab_items (
  id uuid primary key default gen_random_uuid(),
  tab_id uuid references tabs(id) on delete cascade not null,
  product_id uuid references products(id),
  name text not null,                    -- copied at time of order
  unit_price int not null,
  quantity int not null default 1 check (quantity > 0),
  comment text,                          -- kitchen note, e.g. "sin cebolla"
  sent_to_kitchen_at timestamptz,
  kitchen_status text default 'new' check (kitchen_status in ('new','preparing','ready','served')),
  voided_at timestamptz,
  void_reason text,
  added_by uuid references staff(id),
  created_at timestamptz default now()
);

create table tab_item_modifiers (
  id uuid primary key default gen_random_uuid(),
  tab_item_id uuid references tab_items(id) on delete cascade,
  option_id uuid references modifier_options(id),
  name text not null,
  unit_price int not null default 0,
  quantity int not null default 1
);

-- ───────────── Payments ─────────────
create table payment_methods (
  id uuid primary key default gen_random_uuid(),
  justo_id text unique,
  name text not null,                    -- Efectivo, Débito, Crédito, Transferencia...
  is_cash boolean default false,
  requires_invoice boolean default true,
  active boolean default true
);

create table tab_payments (
  id uuid primary key default gen_random_uuid(),
  tab_id uuid references tabs(id) on delete cascade not null,
  method_id uuid references payment_methods(id),
  amount int not null,
  tip_amount int not null default 0,
  charged_by uuid references staff(id),
  created_at timestamptz default now(),
  voided_at timestamptz
);

create table tab_discounts (
  id uuid primary key default gen_random_uuid(),
  tab_id uuid references tabs(id) on delete cascade not null,
  name text not null,
  amount int not null,
  applied_by uuid references staff(id),
  created_at timestamptz default now(),
  voided_at timestamptz
);

-- Tax documents (boleta/factura) are planned for a later step; this table stores their status.
create table invoices (
  id uuid primary key default gen_random_uuid(),
  tab_id uuid references tabs(id),
  doc_type text check (doc_type in ('boleta','factura','nota_credito')),
  folio text,
  status text default 'pending' check (status in ('pending','generated','error','voided')),
  provider text,
  pdf_url text,
  total int,
  error text,
  created_at timestamptz default now()
);

-- Handy view: running total per tab
create view tab_totals as
select t.id as tab_id,
  coalesce((select sum(i.quantity * (i.unit_price + coalesce((select sum(m.unit_price*m.quantity) from tab_item_modifiers m where m.tab_item_id=i.id),0)))
            from tab_items i where i.tab_id=t.id and i.voided_at is null),0) as subtotal,
  coalesce((select sum(d.amount) from tab_discounts d where d.tab_id=t.id and d.voided_at is null),0) as discounts,
  coalesce((select sum(p.amount) from tab_payments p where p.tab_id=t.id and p.voided_at is null),0) as paid
from tabs t;

create index on tabs (store_id, status);
create index on tab_items (tab_id);
create index on tab_items (kitchen_status) where sent_to_kitchen_at is not null and voided_at is null;
