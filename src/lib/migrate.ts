import "server-only";
import { randomUUID } from "node:crypto";
import type { Pool, Connection } from "mysql2/promise";
import snapshot from "./justo-options-snapshot.json";
import { cleanGroupName, cleanOptionName } from "./modifiers";
import { BRAND } from "./brand";
import { PICANTE, oldPicanteLevel } from "./picante";
import { DIET_DEFAULTS, dietKey } from "./diet-defaults";
import { SUB_SEED, seedKey } from "./sub-seed";
import { CATEGORY_EN, DESCRIPTION_EN, DISH_EN, GROUP_EN, MENU_EN_FIXES, optionEnglish, textMark } from "./menu-en";

/** Columns added after the first release. Each is added only if missing, so this is safe to run any time. */

export const EXTRA_COLUMNS: [table: string, column: string, ddl: string][] = [
  ["products", "local_edit", "TINYINT(1) DEFAULT 0"],
  ["categories", "local_edit", "TINYINT(1) DEFAULT 0"],
  // Category switched off in Menú: not sold anywhere (tables, web, delivery apps) until it is switched on again
  ["categories", "active", "TINYINT(1) NOT NULL DEFAULT 1"],
  ["tabs", "channel_total", "INT NULL"],
  ["tabs", "channel_data", "MEDIUMTEXT NULL"],
  ["tabs", "state_changed_at", "TIMESTAMP NULL"],
  ["modifier_groups", "local_edit", "TINYINT(1) DEFAULT 0"],
  ["modifier_groups", "active", "TINYINT(1) DEFAULT 1"],
  ["modifier_options", "local_edit", "TINYINT(1) DEFAULT 0"],
  ["modifier_options", "active", "TINYINT(1) DEFAULT 1"],
  ["tab_item_modifiers", "group_name", "VARCHAR(255) NULL"],
  ["tabs", "pay_status", "VARCHAR(20) NULL"],
  ["tabs", "pay_request_id", "VARCHAR(40) NULL"],
  ["tabs", "pay_url", "VARCHAR(500) NULL"],
  ["tab_item_modifiers", "group_sort", "INT NULL"],
  // SII boleta issued for the cuenta (details in sii_boletas)
  ["tabs", "boleta_dte", "INT NULL"],
  ["tabs", "boleta_folio", "INT NULL"],
  ["tabs", "boleta_total", "INT NULL"],
  ["tabs", "boleta_at", "TIMESTAMP NULL"],
  ["tabs", "boleta_error", "VARCHAR(500) NULL"],
  ["sii_boletas", "ref", "VARCHAR(20) NULL"], // SII certification: CASO-n of the Set de Pruebas
  // Uber Direct courier for web delivery orders
  ["tabs", "courier_id", "VARCHAR(64) NULL"],
  ["tabs", "courier_status", "VARCHAR(30) NULL"],
  ["tabs", "courier_url", "VARCHAR(500) NULL"],
  ["tabs", "courier_fee", "INT NULL"],
  ["tabs", "courier_info", "VARCHAR(500) NULL"],
  ["tabs", "courier_error", "VARCHAR(500) NULL"],
  // Web order placed by a signed-in customer (Google login)
  ["tabs", "customer_id", "CHAR(36) NULL"],
  // Email the customer pays with (sent to Getnet), and the chat where the order is talked about (src/lib/chat-orders.ts)
  ["tabs", "customer_email", "VARCHAR(255) NULL"],
  ["tabs", "chat_session_id", "CHAR(36) NULL"],
  // Diet tags shown on the web menu: comma list of vegano, vegetariano, sin_gluten
  ["products", "diet", "VARCHAR(60) NULL"],
  // Subcategories (Entradas → Vegetarianas, No vegetarianas): the category's list in order, and the one of each dish.
  // sold_before = units sold in Justo in the 90 days before the change, so that the best sellers are right from the first day
  ["categories", "subs", "VARCHAR(1000) NULL"],
  ["products", "sub", "VARCHAR(80) NULL"],
  ["products", "sold_before", "INT NULL"],
  // English of the menu, for the websites (empty = the Spanish text is shown). Edited in Menú, first filled by englishMenuOnce
  ["products", "name_en", "VARCHAR(255) NULL"],
  ["products", "description_en", "TEXT NULL"],
  ["categories", "name_en", "VARCHAR(255) NULL"],
  ["modifier_groups", "name_en", "VARCHAR(255) NULL"],
  ["modifier_options", "name_en", "VARCHAR(255) NULL"],
  // Web payments: which gateway ('getnet' or 'webpay'; NULL = getnet, older orders) and the Webpay token
  ["tabs", "pay_provider", "VARCHAR(20) NULL"],
  ["tabs", "pay_token", "VARCHAR(100) NULL"],
  // WhatsApp Business API: the Meta template made from the campaign's message, and its review status
  ["marketing_campaigns", "wa_template", "VARCHAR(100) NULL"],
  ["marketing_campaigns", "wa_status", "VARCHAR(30) NULL"],
  ["marketing_campaigns", "wa_reason", "VARCHAR(500) NULL"],
  // Bills with dishes of both restaurants (src/lib/sister.ts): which restaurant cooks the dish (NULL = this one) and its id there
  ["tab_items", "brand", "VARCHAR(20) NULL"],
  ["tab_items", "sister_product_id", "CHAR(36) NULL"],
  // Last state the other app confirmed, and why the last try failed
  ["tabs", "sister_hash", "CHAR(64) NULL"],
  ["tabs", "sister_error", "VARCHAR(300) NULL"],
  // Customers' club (src/lib/club.ts): member on the bill, the points it gave (NULL = not reported yet) and prizes used on it
  ["tabs", "club_member_id", "CHAR(36) NULL"],
  ["tabs", "club_name", "VARCHAR(120) NULL"],
  ["tabs", "club_points", "INT NULL"],
  ["tab_discounts", "club_state", "VARCHAR(10) NULL"],
  ["customers", "club_member_id", "CHAR(36) NULL"],
  ["customers", "club_division", "VARCHAR(10) NULL"],
  // Order copied from Justo (src/lib/justo.ts): its cuenta there, the last state we told Justo, and why telling it failed
  ["tabs", "justo_tab_id", "VARCHAR(64) NULL"],
  ["tabs", "justo_sent", "VARCHAR(10) NULL"],
  ["tabs", "justo_error", "VARCHAR(300) NULL"],
  // 1: arrived already accepted (nobody pressed Aceptar here), so it rings as new until someone presses Visto
  ["tabs", "new_alert", "TINYINT(1) NOT NULL DEFAULT 0"],
  // Web order: where the customer came from, as JSON (src/lib/ads.ts)
  ["tabs", "ad_data", "VARCHAR(600) NULL"],
  // Inventory (src/lib/inventory.ts): what the shared inventory already knows about this dish: 'sold', 'void' (gave its ingredients back)
  ["tab_items", "stock_sent", "VARCHAR(10) NULL"],
  // Staff accounts (src/lib/auth.ts)
  ["staff", "last_login_at", "TIMESTAMP NULL"],
  ["staff", "created_at", "TIMESTAMP NULL"],
  // PIN login without "Entrar": how many digits the PIN has, and hashes of its shorter beginnings (no PIN may start another)
  ["staff", "pin_len", "TINYINT NULL"],
  ["staff", "pin_prefixes", "TEXT NULL"],
  // The same person in the other restaurant's app: its staff id there (src/lib/switch-app.ts)
  ["staff", "sister_id", "CHAR(36) NULL"],
  // Table taken off the floor plan: hidden, because old bills still point at it
  ["dining_tables", "active", "TINYINT(1) NOT NULL DEFAULT 1"],
];

/** Staff roles were a fixed list in English (owner, waiter...): they become text with the app's Spanish role keys. */
async function staffRolesToText(db: Pool | Connection) {
  const [cols] = await db.query("SELECT DATA_TYPE AS t FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='staff' AND COLUMN_NAME='role'") as unknown as [{ t: string }[]];
  if (cols[0]?.t?.toLowerCase() !== "enum") return;
  await db.query("ALTER TABLE staff MODIFY role VARCHAR(20) NOT NULL DEFAULT 'garzon'");
  for (const [from, to] of [["owner", "admin"], ["manager", "encargado"], ["cashier", "cajero"], ["waiter", "garzon"], ["kitchen", "cocina"]])
    await db.query("UPDATE staff SET role=? WHERE role=?", [to, from]);
}

/** SII answers can be long (whole rejection reasons): sii_boletas.detail becomes TEXT. */
async function widenSiiDetail(db: Pool | Connection) {
  const [cols] = await db.query("SELECT DATA_TYPE AS t FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='sii_boletas' AND COLUMN_NAME='detail'") as unknown as [{ t: string }[]];
  if (cols[0]?.t?.toLowerCase() === "varchar") await db.query("ALTER TABLE sii_boletas MODIFY detail TEXT NULL");
}

/** Tables added after the first release. */
const EXTRA_TABLES = [
  // Cuentas waiting for the computer with the receipt printer (src/lib/printer.ts)
  `CREATE TABLE IF NOT EXISTS print_jobs (id BIGINT AUTO_INCREMENT PRIMARY KEY, tab_id CHAR(36) NOT NULL, taken_by CHAR(36) NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, KEY ix_print_jobs_taken (taken_by)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  // SII boletas issued by the app itself: folio ranges (CAF files from sii.cl) and each signed boleta with its sending status
  `CREATE TABLE IF NOT EXISTS sii_caf (id INT AUTO_INCREMENT PRIMARY KEY, env VARCHAR(4) NOT NULL, desde INT NOT NULL, hasta INT NOT NULL, next_folio INT NOT NULL,
    fecha_aut DATE NULL, xml MEDIUMTEXT NOT NULL, active TINYINT(1) DEFAULT 1, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS sii_boletas (env VARCHAR(4) NOT NULL, folio INT NOT NULL, tab_id CHAR(36) NULL, fecha DATE NOT NULL, total INT NOT NULL, iva INT NOT NULL,
    dte MEDIUMTEXT NOT NULL, ted TEXT NOT NULL, status VARCHAR(12) NOT NULL DEFAULT 'pendiente', trackid BIGINT NULL, detail VARCHAR(500) NULL, tries INT NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, sent_at TIMESTAMP NULL, PRIMARY KEY (env, folio), KEY tab_id (tab_id), KEY status (env, status)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  // Staff accounts: each person signs in with their own PIN (pin_hash is an HMAC of the PIN, so it can be looked up)
  `CREATE TABLE IF NOT EXISTS staff (id CHAR(36) PRIMARY KEY, store_id CHAR(36) NULL, name VARCHAR(255) NOT NULL, email VARCHAR(255) UNIQUE, password_hash VARCHAR(255), pin_hash VARCHAR(255), role VARCHAR(20) NOT NULL DEFAULT 'garzon', active TINYINT(1) DEFAULT 1) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  // Customers' club of both restaurants (used only in the database of CLUB_HOME, src/lib/club-rules.ts). Points = sum of the moves.
  `CREATE TABLE IF NOT EXISTS club_members (id CHAR(36) PRIMARY KEY, code CHAR(8) NOT NULL, name VARCHAR(120) NOT NULL, phone VARCHAR(20) NOT NULL, email VARCHAR(255) NULL, birth CHAR(5) NULL /* MM-DD */,
    marketing TINYINT(1) NOT NULL DEFAULT 0, gift TINYINT(1) NOT NULL DEFAULT 1, joined_brand VARCHAR(20) NOT NULL, pin_hash VARCHAR(120) NOT NULL, tries INT NOT NULL DEFAULT 0, locked_until TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, UNIQUE KEY uq_club_phone (phone), UNIQUE KEY uq_club_code (code)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS club_moves (id CHAR(36) PRIMARY KEY, member_id CHAR(36) NOT NULL, brand VARCHAR(20) NOT NULL, kind VARCHAR(10) NOT NULL /* earn|redeem|refund|adjust */, points INT NOT NULL,
    amount INT NOT NULL DEFAULT 0, ref VARCHAR(120) NOT NULL, note VARCHAR(200) NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, UNIQUE KEY uq_club_ref (ref), KEY ix_club_member (member_id, created_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS site_images (
    id CHAR(36) PRIMARY KEY,
    mime VARCHAR(50) NOT NULL,
    data MEDIUMBLOB NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  // Customers: web store accounts (Google login) and customers imported from Justo. Email is stored lowercased.
  `CREATE TABLE IF NOT EXISTS customers (id CHAR(36) PRIMARY KEY, name VARCHAR(255) NULL, email VARCHAR(255) NULL, phone VARCHAR(40) NULL, google_sub VARCHAR(64) NULL, picture_url VARCHAR(500) NULL, source VARCHAR(20) NOT NULL DEFAULT 'web' /* web|google|justo */, justo_client_id VARCHAR(64) NULL, justo_user_id VARCHAR(64) NULL, orders_count INT NOT NULL DEFAULT 0, total_spent INT NOT NULL DEFAULT 0, first_order_at TIMESTAMP NULL, last_order_at TIMESTAMP NULL, last_login_at TIMESTAMP NULL, marketing_ok TINYINT(1) NOT NULL DEFAULT 1, notes TEXT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NULL, UNIQUE KEY uq_customers_email (email), UNIQUE KEY uq_customers_google (google_sub), UNIQUE KEY uq_customers_justo (justo_client_id), KEY ix_customers_phone (phone)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS customer_addresses (id CHAR(36) PRIMARY KEY, customer_id CHAR(36) NOT NULL, label VARCHAR(60) NULL, street VARCHAR(255) NULL, extra VARCHAR(255) NULL, locality VARCHAR(100) NULL, region VARCHAR(100) NULL, lat DOUBLE NULL, lng DOUBLE NULL, comment VARCHAR(500) NULL, last_used_at TIMESTAMP NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, KEY ix_customer_addresses_customer (customer_id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  // Cards saved with Getnet Click (src/lib/cards.ts). token: NULL until the customer finishes on Getnet's page
  `CREATE TABLE IF NOT EXISTS customer_cards (id CHAR(36) PRIMARY KEY, customer_id CHAR(36) NOT NULL, env VARCHAR(12) NOT NULL, request_id VARCHAR(40) NOT NULL, token VARCHAR(100) NULL, rut VARCHAR(12) NOT NULL, brand VARCHAR(40) NULL, last4 CHAR(4) NULL, valid_until VARCHAR(10) NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, last_used_at TIMESTAMP NULL, KEY ix_customer_cards_customer (customer_id), KEY ix_customer_cards_request (request_id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  // Marketing campaigns (email / WhatsApp) and who each one went to (src/lib/marketing.ts)
  `CREATE TABLE IF NOT EXISTS marketing_campaigns (id CHAR(36) PRIMARY KEY, name VARCHAR(255) NOT NULL, channel VARCHAR(20) NOT NULL, audience VARCHAR(500) NOT NULL, subject VARCHAR(255) NULL, body TEXT NOT NULL, button_text VARCHAR(100) NULL, button_url VARCHAR(500) NULL, status VARCHAR(20) NOT NULL DEFAULT 'draft', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, started_at TIMESTAMP NULL, sent_at TIMESTAMP NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS marketing_recipients (id CHAR(36) PRIMARY KEY, campaign_id CHAR(36) NOT NULL, customer_id CHAR(36) NOT NULL, address VARCHAR(255) NOT NULL, status VARCHAR(20) NOT NULL DEFAULT 'pending', error VARCHAR(500) NULL, provider_id VARCHAR(255) NULL, sent_at TIMESTAMP NULL, UNIQUE KEY uq_marketing_recipient (campaign_id, customer_id), KEY ix_marketing_recipients_status (campaign_id, status)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  // Customer chatbot (src/lib/chatbot.ts). status: 'bot' answers by itself, 'human' = the team took over. draft = order waiting for the customer's OK.
  `CREATE TABLE IF NOT EXISTS chat_sessions (id CHAR(36) PRIMARY KEY, channel VARCHAR(20) NOT NULL /* web|whatsapp */, external_id VARCHAR(40) NULL, name VARCHAR(255) NULL, status VARCHAR(10) NOT NULL DEFAULT 'bot', human_at TIMESTAMP NULL, needs_staff TINYINT(1) NOT NULL DEFAULT 0, draft_id CHAR(36) NULL, draft MEDIUMTEXT NULL, orders VARCHAR(2000) NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, last_at TIMESTAMP NULL, UNIQUE KEY uq_chat_external (channel, external_id), KEY ix_chat_last (last_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  // role: customer | bot | staff. card = order summary or created order shown under the text (JSON). cost = millionths of a dollar paid to the AI.
  `CREATE TABLE IF NOT EXISTS chat_messages (id BIGINT AUTO_INCREMENT PRIMARY KEY, session_id CHAR(36) NOT NULL, role VARCHAR(10) NOT NULL, body TEXT NOT NULL, card TEXT NULL, external_id VARCHAR(191) NULL, cost INT NOT NULL DEFAULT 0, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, UNIQUE KEY uq_chat_message_external (external_id), KEY ix_chat_messages_session (session_id, id), KEY ix_chat_messages_created (created_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  // Dishes of this restaurant ordered on a bill of the other one (src/lib/sister.ts). unit_price includes the options.
  `CREATE TABLE IF NOT EXISTS sister_tabs (id CHAR(36) PRIMARY KEY, brand VARCHAR(20) NOT NULL, code VARCHAR(20) NULL, label VARCHAR(300) NOT NULL, channel VARCHAR(30) NULL, service VARCHAR(20) NOT NULL, status VARCHAR(10) NOT NULL, discount INT NOT NULL DEFAULT 0 /* our dishes' part of the bill's discount */, closed_at TIMESTAMP NULL, stamp BIGINT NOT NULL, KEY idx_closed (status, closed_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS sister_items (id CHAR(36) PRIMARY KEY, tab_id CHAR(36) NOT NULL, product_id CHAR(36) NULL, name VARCHAR(255) NOT NULL, unit_price INT NOT NULL, quantity INT NOT NULL, comment VARCHAR(500) NULL, mods TEXT NOT NULL, sent_at TIMESTAMP NULL, kitchen_status VARCHAR(10) NOT NULL, status_sent VARCHAR(10) NOT NULL, voided TINYINT(1) NOT NULL DEFAULT 0, KEY idx_tab (tab_id), KEY idx_kitchen (kitchen_status, sent_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  // Last copy of the other restaurant's menu, used while its app does not answer
  `CREATE TABLE IF NOT EXISTS sister_cache (k VARCHAR(20) PRIMARY KEY, v MEDIUMTEXT NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  // One inventory for both restaurants (used only in the database of STOCK_HOME, src/lib/inventory-rules.ts).
  // Projected stock = base_qty + the moves after base_at. Without a base nobody has counted the ingredient yet.
  `CREATE TABLE IF NOT EXISTS inv_ingredients (id VARCHAR(36) PRIMARY KEY, name VARCHAR(120) NOT NULL, name_en VARCHAR(120) NULL, category VARCHAR(60) NOT NULL, unit VARCHAR(4) NOT NULL /* g|ml|un */, min_qty DECIMAL(12,2) NULL, base_qty DECIMAL(12,2) NULL, base_at TIMESTAMP NULL, active TINYINT(1) NOT NULL DEFAULT 1, sort_index INT NOT NULL DEFAULT 0, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  // kind: dish | option. rkey = stockKey(name): both restaurants share the recipe of a dish with the same name. A recipe without lines uses no stock.
  `CREATE TABLE IF NOT EXISTS inv_recipes (kind VARCHAR(6) NOT NULL, rkey VARCHAR(190) NOT NULL, name VARCHAR(255) NOT NULL, approx TINYINT(1) NOT NULL DEFAULT 0 /* first estimate, nobody checked it */, updated_by VARCHAR(255) NULL, updated_at TIMESTAMP NULL, PRIMARY KEY (kind, rkey)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS inv_recipe_lines (kind VARCHAR(6) NOT NULL, rkey VARCHAR(190) NOT NULL, ingredient_id VARCHAR(36) NOT NULL, qty DECIMAL(12,2) NOT NULL, PRIMARY KEY (kind, rkey, ingredient_id), KEY ix_inv_line_ingredient (ingredient_id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  // Dishes and choices on the menus of both restaurants, to see which have no recipe
  `CREATE TABLE IF NOT EXISTS inv_dishes (brand VARCHAR(20) NOT NULL, kind VARCHAR(6) NOT NULL, item_id CHAR(36) NOT NULL, rkey VARCHAR(190) NOT NULL, name VARCHAR(255) NOT NULL, category VARCHAR(255) NULL, PRIMARY KEY (brand, kind, item_id), KEY ix_inv_dish_key (kind, rkey)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  // Each dish sold (id = tab_items.id), and what it was missing: JSON list of { kind, name } without a recipe
  `CREATE TABLE IF NOT EXISTS inv_sales (id CHAR(36) PRIMARY KEY, brand VARCHAR(20) NOT NULL, name VARCHAR(255) NOT NULL, qty INT NOT NULL, options TEXT NOT NULL, missing TEXT NULL, returned TINYINT(1) NOT NULL DEFAULT 0, sold_at TIMESTAMP NULL, KEY ix_inv_sales_at (sold_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  // kind: sale | in (purchase) | waste. ref = inv_sales.id
  `CREATE TABLE IF NOT EXISTS inv_moves (id CHAR(36) PRIMARY KEY, ingredient_id VARCHAR(36) NOT NULL, kind VARCHAR(6) NOT NULL, qty DECIMAL(12,2) NOT NULL, brand VARCHAR(20) NOT NULL, ref CHAR(36) NULL, note VARCHAR(200) NULL, staff_name VARCHAR(255) NULL, at TIMESTAMP NULL, KEY ix_inv_move (ingredient_id, at), KEY ix_inv_move_ref (ref)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  // Hand counts. expected = projected stock at that moment (NULL = first count, it became the base)
  `CREATE TABLE IF NOT EXISTS inv_counts (id CHAR(36) PRIMARY KEY, ingredient_id VARCHAR(36) NOT NULL, qty DECIMAL(12,2) NOT NULL, expected DECIMAL(12,2) NULL, brand VARCHAR(20) NOT NULL, staff_name VARCHAR(255) NULL, at TIMESTAMP NULL, seq BIGINT AUTO_INCREMENT UNIQUE, KEY ix_inv_count (ingredient_id, seq)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  // Table reservations (src/lib/reservas.ts): day and minute are the restaurant's local time
  `CREATE TABLE IF NOT EXISTS reservations (id CHAR(36) PRIMARY KEY, token VARCHAR(40) NOT NULL, code CHAR(5) NOT NULL, day DATE NOT NULL, minute SMALLINT NOT NULL, duration SMALLINT NOT NULL, party SMALLINT NOT NULL, name VARCHAR(120) NOT NULL, phone VARCHAR(20) NOT NULL DEFAULT '', email VARCHAR(255) NULL, note VARCHAR(500) NULL, occasion VARCHAR(40) NULL, status VARCHAR(10) NOT NULL /* pending|confirmed|seated|noshow|cancelled */, table_ids VARCHAR(900) NOT NULL DEFAULT '', source VARCHAR(10) NOT NULL /* web|local */, tab_id CHAR(36) NULL, customer_id CHAR(36) NULL, staff_name VARCHAR(255) NULL, cancelled_by VARCHAR(10) NULL, seen_at TIMESTAMP NULL, reminded_at TIMESTAMP NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, UNIQUE KEY uq_reservation_token (token), KEY ix_reservation_day (day, status), KEY ix_reservation_created (created_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS reservation_blocks (id CHAR(36) PRIMARY KEY, day DATE NOT NULL, from_minute SMALLINT NULL /* NULL = the whole day */, to_minute SMALLINT NULL, reason VARCHAR(120) NULL, KEY ix_reservation_block_day (day)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
];

export async function ensureColumns(db: Pool | Connection) {
  for (const sql of EXTRA_TABLES) await db.query(sql);
  await staffRolesToText(db);
  await widenSiiDetail(db);
  for (const [table, column, ddl] of EXTRA_COLUMNS) {
    const [cols] = await db.query("SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=?", [table, column]);
    if ((cols as unknown[]).length) continue;
    // Pages and API routes can start at the same moment after an update: the other one may have just added it
    try { await db.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`); }
    catch (e) { if ((e as { code?: string }).code !== "ER_DUP_FIELDNAME") throw e; }
  }
}

type Snap = { g: string; o: { id: string; n: string; m: number; p: [menu: string, price: number, available: number][] }[] }[];

/**
 * One-time repair (2026-12-07): the first Justo import stored an option shared by several groups only once,
 * so groups like "Gohan 1" showed no choices. Justo is no longer imported, so the choices come from a
 * snapshot of Justo's groups taken that day. Groups edited in the app are left alone. Runs once.
 */
export async function repairSharedOptions(db: Pool | Connection) {
  const [done] = await db.query("SELECT v FROM settings WHERE k='repair_shared_options_v1'") as unknown as [{ v: string }[]];
  if (done.length) return;
  const rows = async <T>(sql: string, params: unknown[] = []) => ((await db.query(sql, params)) as unknown as [T[]])[0];
  const groups = new Map((await rows<{ id: string; justo_id: string; local_edit: number }>(
    "SELECT id, justo_id, local_edit FROM modifier_groups WHERE justo_id IS NOT NULL")).map((g) => [g.justo_id, g]));
  const menus = new Map((await rows<{ id: string; justo_id: string }>("SELECT id, justo_id FROM menus WHERE justo_id IS NOT NULL")).map((m) => [m.justo_id, m.id]));
  const options = await rows<{ id: string; justo_id: string; group_id: string }>("SELECT id, justo_id, group_id FROM modifier_options WHERE justo_id IS NOT NULL");
  const byKey = new Map(options.map((o) => [o.justo_id, o]));
  const used = new Set<string>();
  for (const sg of snapshot as Snap) {
    const g = groups.get(sg.g);
    if (!g || g.local_edit) continue;
    for (let i = 0; i < sg.o.length; i++) {
      const o = sg.o[i], key = `${sg.g}:${o.id}`;
      if (byKey.has(key)) { used.add(byKey.get(key)!.id); continue; }
      const old = byKey.get(o.id);
      if (old && old.group_id === g.id && !used.has(old.id)) {
        // The old row already belongs to this group: keep it (old bills keep pointing at it).
        await db.query("UPDATE modifier_options SET justo_id=? WHERE id=?", [key, old.id]);
        used.add(old.id);
        continue;
      }
      const id = randomUUID();
      await db.query("INSERT INTO modifier_options (id, justo_id, group_id, name, max_qty, sort_index, active) VALUES (?,?,?,?,?,?,1)",
        [id, key, g.id, o.n, o.m || 1, i]);
      used.add(id);
      for (const [menu, price, available] of o.p) {
        const menuId = menus.get(menu);
        if (menuId) await db.query("INSERT IGNORE INTO modifier_option_prices (option_id, menu_id, price, available) VALUES (?,?,?,?)", [id, menuId, price ?? 0, available]);
      }
    }
  }
  // Old rows that moved to another group are hidden (not deleted, old bills may point at them).
  await db.query("UPDATE modifier_options SET active=0 WHERE justo_id IS NOT NULL AND justo_id NOT LIKE '%:%' AND local_edit=0");
  await db.query("INSERT INTO settings (k, v) VALUES ('repair_shared_options_v1', NOW())");
}

/** One-time tidy-up (2026-12-07): "Palta 2nd Gohan" → "Palta"; the group already says which Gohan. */
export async function tidyOptionNames(db: Pool | Connection) {
  const [done] = await db.query("SELECT v FROM settings WHERE k='tidy_option_names_v1'") as unknown as [{ v: string }[]];
  if (done.length) return;
  const [opts] = await db.query("SELECT id, name FROM modifier_options WHERE local_edit=0 AND name REGEXP '[0-9] *(st|nd|rd|th) +gohan *$'") as unknown as [{ id: string; name: string }[]];
  for (const o of opts) await db.query("UPDATE modifier_options SET name=? WHERE id=?", [cleanOptionName(o.name), o.id]);
  await db.query("INSERT INTO settings (k, v) VALUES ('tidy_option_names_v1', NOW())");
}

/** Owner's decision (2026-12-09): Cobrar shows only Efectivo, Card Payment, Transfer - Mirchi and Transfer - Kavi.
 *  The others (Uber, Rappi, Getnet...) are hidden but kept, so old payments and automatic charges still work. */
export const POS_PAYMENT_KEEP: ((n: string) => boolean)[] = [
  (n) => n.includes("efectivo") || n === "cash",
  (n) => n.includes("card"),
  (n) => n.includes("transfer") && n.includes("mirchi"),
  (n) => n.includes("transfer") && n.includes("kavi"),
];
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export async function limitPosPayments(db: Pool | Connection) {
  const [done] = await db.query("SELECT v FROM settings WHERE k='repair_pos_payments_v1'") as unknown as [{ v: string }[]];
  if (done.length) return;
  const [rows] = await db.query("SELECT id, name FROM payment_methods") as unknown as [{ id: string; name: string }[]];
  if (!rows.length) return; // empty database: try again after the menu is loaded
  const keep = rows.filter((r) => POS_PAYMENT_KEEP.some((f) => f(norm(r.name))));
  // Only when the expected methods exist: never leave Cobrar without any way to pay
  if (keep.some((r) => norm(r.name).includes("efectivo") || norm(r.name) === "cash") && keep.length >= 2) {
    const ids = keep.map((r) => r.id);
    await db.query("UPDATE payment_methods SET active = (id IN (?))", [ids]);
  }
  await db.query("INSERT INTO settings (k, v) VALUES ('repair_pos_payments_v1', NOW())");
}

let once: Promise<void> | null = null;
/** Runs ensureColumns once per server process (after an update, no need to click "Crear tablas"). */
/** One-time (2026-12-20): first diet tags (vegano / vegetariano / sin gluten) for dishes that have none yet. */
export async function tagDietsOnce(db: Pool | Connection) {
  const [done] = await db.query("SELECT v FROM settings WHERE k='diet_defaults_v1'") as unknown as [{ v: string }[]];
  if (done.length) return;
  const [rows] = await db.query("SELECT id, name FROM products WHERE diet IS NULL") as unknown as [{ id: string; name: string }[]];
  const [[count]] = await db.query("SELECT COUNT(*) AS n FROM products") as unknown as [[{ n: number }]];
  if (!Number(count.n)) return; // empty database: try again after the menu is loaded
  for (const r of rows) {
    const tags = DIET_DEFAULTS[dietKey(r.name)];
    if (tags) await db.query("UPDATE products SET diet=? WHERE id=? AND diet IS NULL", [tags, r.id]);
  }
  await db.query("INSERT INTO settings (k, v) VALUES ('diet_defaults_v1', NOW())");
}

/** Owner's request (2026-12-22): Mirchi's spice levels get the names of its paper menu, in order. Runs once. */
export async function picanteNamesOnce(db: Pool | Connection) {
  if (BRAND.key !== "mirchi") return;
  const [done] = await db.query("SELECT v FROM settings WHERE k='picante_names_v1'") as unknown as [{ v: string }[]];
  if (done.length) return;
  const [rows] = await db.query("SELECT o.id, o.group_id, o.name FROM modifier_options o JOIN modifier_groups g ON g.id=o.group_id WHERE o.active=1 AND g.name LIKE '%pica%'") as unknown as [{ id: string; group_id: string; name: string }[]];
  if (!rows.length) return; // empty database: try again after the menu is loaded
  for (const group of new Set(rows.map((r) => r.group_id))) {
    const options = rows.filter((r) => r.group_id === group), levels = options.map((o) => oldPicanteLevel(o.name));
    // Only the usual list of levels: a group with anything else is left as it is
    if (levels.includes(-1) || new Set(levels).size !== levels.length) { console.error("picanteNamesOnce", options.map((o) => o.name).join(", ")); continue; }
    for (const [i, o] of options.entries())
      await db.query("UPDATE modifier_options SET name=?, sort_index=?, local_edit=1 WHERE id=?", [`${levels[i]} - ${PICANTE[levels[i]].name}`, levels[i], o.id]);
  }
  await db.query("INSERT IGNORE INTO settings (k, v) VALUES ('picante_names_v1', NOW())");
}

/** One-time (2026-12-23): English names and descriptions for the menu that came from Justo. What someone already wrote is kept. */
export async function englishMenuOnce(db: Pool | Connection) {
  const [done] = await db.query("SELECT v FROM settings WHERE k='english_menu_v1'") as unknown as [{ v: string }[]];
  if (done.length) return;
  type Row = { id: string; name: string; description?: string | null };
  const rows = async (sql: string) => ((await db.query(sql)) as unknown as [Row[]])[0];
  const products = await rows("SELECT id, name, description FROM products");
  if (!products.length) return; // empty database: try again after the menu is loaded
  // One UPDATE per 200 rows: this runs while the first visitor after the update waits
  const fill = async (table: string, column: string, values: [id: string, text: string][]) => {
    for (let i = 0; i < values.length; i += 200) {
      const part = values.slice(i, i + 200);
      await db.query(`UPDATE ${table} SET ${column}=CASE id ${part.map(() => "WHEN ? THEN ?").join(" ")} END WHERE id IN (?) AND ${column} IS NULL`, [...part.flat(), part.map((v) => v[0])]);
    }
  };
  const find = (list: Row[], en: (r: Row) => string | null | undefined) => list.flatMap((r): [string, string][] => { const t = en(r); return t ? [[r.id, t]] : []; });
  await fill("products", "name_en", find(products, (p) => DISH_EN[dietKey(p.name)]));
  await fill("products", "description_en", find(products, (p) => p.description && DESCRIPTION_EN[dietKey(p.name)]?.find(([mark]) => mark === textMark(p.description!))?.[1]));
  await fill("categories", "name_en", find(await rows("SELECT id, name FROM categories"), (c) => CATEGORY_EN[dietKey(c.name)]));
  await fill("modifier_groups", "name_en", find(await rows("SELECT id, name FROM modifier_groups"), (g) => GROUP_EN[dietKey(cleanGroupName(g.name))]));
  await fill("modifier_options", "name_en", find(await rows("SELECT id, name FROM modifier_options"), (o) => optionEnglish(cleanOptionName(o.name))));
  await db.query("INSERT IGNORE INTO settings (k, v) VALUES ('english_menu_v1', NOW())");
}

/**
 * One-time (2026-12-31, approved by Shanky): the subcategory of each dish, its sales in Justo, and Mirchi's four curry
 * categories as one, "Currys". Dishes are found by name; the ones not on the list stay without a subcategory (Menú shows them).
 * What it moved is kept in settings (subcategories_v1) to be able to go back.
 */
export async function subcategoriesOnce(pool: Pool | Connection) {
  const [done] = await pool.query("SELECT k FROM settings WHERE k='subcategories_v1'") as unknown as [{ k: string }[]];
  if (done.length) return;
  type Seed = { category: string; sub: string; sold: number };
  const other = BRAND.key === "mirchi" ? "casaji" : "mirchi", seeds = new Map<string, Seed>(), subOrder = new Map<string, string[]>();
  for (const [category, sub, dishes] of [...SUB_SEED[BRAND.key], ...SUB_SEED[other]]) {
    if (sub) { const l = subOrder.get(category) ?? []; if (!l.includes(sub)) l.push(sub); subOrder.set(category, l); }
    for (const d of dishes) { // this restaurant's list first
      const at = d.lastIndexOf("|"), k = seedKey(d.slice(0, at));
      if (!seeds.has(k)) seeds.set(k, { category, sub, sold: Number(d.slice(at + 1)) });
    }
  }
  const own = "getConnection" in pool ? await (pool as Pool).getConnection() : null, db = own ?? pool; // a transaction needs one connection
  const rows = async <T>(sql: string, params: unknown[] = []) => (await db.query(sql, params) as unknown as [T[]])[0];
  try {
    await db.beginTransaction();
    const dishes = (await rows<{ id: string; name: string; sort_index: number; category_id: string | null }>(`
      SELECT p.id, p.name, p.sort_index, (SELECT pc.category_id FROM product_categories pc WHERE pc.product_id=p.id LIMIT 1) AS category_id
      FROM products p WHERE p.active=1 ORDER BY p.sort_index, p.name`)).map((d) => ({ ...d, seed: seeds.get(seedKey(d.name)) }));
    if (!dishes.length) { await db.rollback(); return; } // empty database: try again after the menu is loaded
    // Another copy of the app may be doing this now: the second one waits here and then stops
    const [claim] = await db.query("INSERT IGNORE INTO settings (k, v) VALUES ('subcategories_v1', '')") as unknown as [{ affectedRows: number }];
    if (!claim.affectedRows) { await db.rollback(); return; }
    const cats = await rows<{ id: string; name: string; name_en: string | null; active: number }>("SELECT id, name, name_en, active FROM categories ORDER BY sort_index, name");
    const undo: { categories: unknown[]; links: unknown[]; sort: unknown[]; unknown?: string[] } = { categories: [], links: [], sort: [] };

    // The curry categories become one. Only those switched on and sold at the same hours, so that nothing appears or disappears
    const hours = await rows<Record<string, unknown> & { category_id: string }>("SELECT category_id, channel, mode, days, from_minute, to_minute FROM category_schedules ORDER BY channel");
    const hoursOf = (id: string) => JSON.stringify(hours.filter((h) => h.category_id === id && h.mode !== "always").map((h) => ({ ...h, category_id: 0 })));
    const curries = cats.filter((c) => c.active && /^currys?\s*-\s*(pollo|cordero|pescado|vegetariano)s?$/i.test(c.name.trim()));
    if (curries.length > 1 && curries.every((c) => hoursOf(c.id) === hoursOf(curries[0].id))) {
      const [keep, ...gone] = curries, goneIds = gone.map((c) => c.id), ids = curries.map((c) => c.id);
      undo.categories = curries;
      undo.links = await rows("SELECT product_id, category_id FROM product_categories WHERE category_id IN (?)", [ids]);
      const inside = new Set((undo.links as { product_id: string }[]).map((l) => l.product_id));
      const order = subOrder.get("Currys") ?? [], at = (d: (typeof dishes)[number]) => ids.indexOf(d.category_id ?? "");
      const moved = dishes.filter((d) => inside.has(d.id)).sort((a, b) => order.indexOf(a.seed?.sub ?? "") - order.indexOf(b.seed?.sub ?? "") || at(a) - at(b));
      undo.sort = moved.map((d) => [d.id, d.sort_index]);
      await db.query("INSERT IGNORE INTO product_categories (product_id, category_id) SELECT product_id, ? FROM (SELECT product_id FROM product_categories WHERE category_id IN (?)) x", [keep.id, goneIds]);
      await db.query("DELETE FROM product_categories WHERE category_id IN (?)", [goneIds]);
      await db.query("UPDATE categories SET name='Currys', name_en='Curries', local_edit=1 WHERE id=?", [keep.id]);
      await db.query("UPDATE categories SET active=0, local_edit=1 WHERE id IN (?)", [goneIds]);
      // The web shows them by subcategory too: chicken, lamb, fish, vegetarian
      if (moved.length) await db.query("UPDATE products SET sort_index=FIELD(id, ?) WHERE id IN (?)", [moved.map((d) => d.id), moved.map((d) => d.id)]);
      for (const d of dishes) if (goneIds.includes(d.category_id ?? "")) d.category_id = keep.id;
    }

    const sold = dishes.flatMap((d) => (d.seed ? [d.id, d.seed.sold] : []));
    if (sold.length) await db.query(`UPDATE products SET sold_before=CASE id ${"WHEN ? THEN ? ".repeat(sold.length / 2)} END WHERE id IN (?)`, [...sold, dishes.filter((d) => d.seed).map((d) => d.id)]);
    for (const c of cats) {
      const mine = dishes.filter((d) => d.category_id === c.id);
      // The list's category for this one = the one most of its dishes are in (names differ: "Entradas - Indian" is "Entradas")
      const votes = new Map<string, number>();
      for (const d of mine) if (d.seed) votes.set(d.seed.category, (votes.get(d.seed.category) ?? 0) + 1);
      const category = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0];
      const has = (s: string) => mine.some((d) => d.seed?.category === category && d.seed?.sub === s);
      const subs = (category ? subOrder.get(category) ?? [] : []).filter(has);
      if (subs.length < 2) continue;
      await db.query("UPDATE categories SET subs=? WHERE id=?", [subs.join("\n"), c.id]);
      for (const s of subs) await db.query("UPDATE products SET sub=? WHERE id IN (?)", [s, mine.filter((d) => d.seed?.category === category && d.seed?.sub === s).map((d) => d.id)]);
    }
    undo.unknown = dishes.filter((d) => !d.seed).map((d) => d.name);
    await db.query("UPDATE settings SET v=? WHERE k='subcategories_v1'", [JSON.stringify(undo).slice(0, 60_000)]);
    await db.commit();
  } catch (e) {
    await db.rollback();
    console.error("subcategoriesOnce", e); // the app works without them: never stop it for this
  } finally {
    own?.release();
  }
}

/** One-time (2026-12-27): better English for some menu texts. Only the exact texts of englishMenuOnce change; what staff wrote is kept. */
export async function englishMenuFixesOnce(db: Pool | Connection) {
  const [done] = await db.query("SELECT k FROM settings WHERE k IN ('english_menu_v1', 'english_menu_v2')") as unknown as [{ k: string }[]];
  if (done.length !== 1 || done[0].k !== "english_menu_v1") return; // already done, or the menu is not loaded yet
  const old = MENU_EN_FIXES.map((f) => f[0]);
  for (const [table, column] of [["products", "name_en"], ["products", "description_en"], ["categories", "name_en"], ["modifier_groups", "name_en"], ["modifier_options", "name_en"]])
    await db.query(`UPDATE ${table} SET ${column}=CASE BINARY ${column} ${MENU_EN_FIXES.map(() => "WHEN ? THEN ?").join(" ")} ELSE ${column} END WHERE ${column} IN (?)`, [...MENU_EN_FIXES.flat(), old]);
  await db.query("INSERT IGNORE INTO settings (k, v) VALUES ('english_menu_v2', NOW())");
}

export function ensureColumnsOnce(db: Pool) {
  once ??= ensureColumns(db).then(() => repairSharedOptions(db)).then(() => tidyOptionNames(db)).then(() => limitPosPayments(db)).then(() => tagDietsOnce(db)).then(() => picanteNamesOnce(db)).then(() => englishMenuOnce(db)).then(() => englishMenuFixesOnce(db)).then(() => subcategoriesOnce(db))
    // Photos still on Justo's servers are copied into our database in the background (does not slow down the page)
    .then(() => { void import("./local-images").then((m) => m.localizeImages(db)).catch((e) => console.error("localizeImages", e)); })
    .catch((e) => { once = null; throw e; });
  return once;
}
