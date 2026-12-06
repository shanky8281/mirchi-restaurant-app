#!/usr/bin/env node
// Imports the restaurant menu, tables and payment methods from Justo export files into MySQL.
// Easiest way: open /setup in the running app. This script is the command-line alternative.
//
// Usage:
//   1. Put the Justo export files (JSONL) in a folder, named <collection>.jsonl
//      (see JUSTO_COLLECTIONS in src/lib/justo-import.mjs)
//   2. Set DATABASE_URL in .env.local
//   3. node --env-file=.env.local scripts/import-justo.mjs ./justo-export
// Safe to re-run: rows are matched on justo_id and updated.

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import mysql from 'mysql2/promise';
import { importJusto, parseJsonl } from '../src/lib/justo-import.mjs';

const dir = process.argv[2] || './justo-export';
if (!process.env.DATABASE_URL) { console.error('Missing DATABASE_URL'); process.exit(1); }
const db = await mysql.createConnection({ uri: process.env.DATABASE_URL, charset: 'utf8mb4' });
await importJusto(db, (name) => {
  const f = join(dir, `${name}.jsonl`);
  if (!existsSync(f)) { console.warn(`skip ${name} (file not found)`); return []; }
  return parseJsonl(readFileSync(f, 'utf8'));
});
await db.end();
