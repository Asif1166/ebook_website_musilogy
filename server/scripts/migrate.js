import fs from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { config } from '../src/config.js';

const DELIVERY_TEXT = [
  '1. Pay with bKash, Nagad, or Rocket on the secure checkout page.',
  '2. Your private order page opens with the PDF download and all video lessons.',
  '3. Send that link to your Gmail or WhatsApp in one tap, so you can come back to it any time.',
].join('\n');

const schema = await fs.readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
const { database, ...server } = config.db;

// Moves an existing products table from the preview_items list to formatted
// text. Runs before schema.sql, whose seed names the new columns.
async function upgradeProducts(conn) {
  const [rows] = await conn.query(
    `SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products'`,
  );
  const columns = rows.map((row) => row.name);
  if (!columns.includes('preview_items')) return;

  if (!columns.includes('preview_text')) {
    await conn.query(
      `ALTER TABLE products
         ADD COLUMN preview_text TEXT NULL AFTER tags,
         ADD COLUMN delivery_text TEXT NULL AFTER preview_url`,
    );
  }
  const [products] = await conn.query('SELECT id, preview_items FROM products');
  for (const { id, preview_items: items } of products) {
    const previewText = (items ?? []).map((item, index) => `${index + 1}. ${item}`).join('\n');
    await conn.query('UPDATE products SET preview_text = ?, delivery_text = ? WHERE id = ?', [
      previewText,
      DELIVERY_TEXT,
      id,
    ]);
  }
  await conn.query('ALTER TABLE products DROP COLUMN preview_items');
}

// Adds columns introduced after a table was first created. Runs after
// schema.sql, so every table exists by then.
const ADDED_COLUMNS = {
  orders: {
    fbp: 'VARCHAR(255) NULL AFTER paid_at',
    fbc: 'VARCHAR(255) NULL AFTER fbp',
    client_ip: 'VARCHAR(45) NULL AFTER fbc',
    user_agent: 'VARCHAR(512) NULL AFTER client_ip',
    capi_sent_at: 'TIMESTAMP NULL AFTER user_agent',
    capi_error: 'VARCHAR(255) NULL AFTER capi_sent_at',
  },
  site_settings: {
    meta_pixel_id: 'VARCHAR(20) NULL AFTER refund_policy',
    meta_capi_token: 'TEXT NULL AFTER meta_pixel_id',
    meta_test_event_code: 'VARCHAR(50) NULL AFTER meta_capi_token',
  },
};

async function addMissingColumns(conn) {
  for (const [table, columns] of Object.entries(ADDED_COLUMNS)) {
    const [rows] = await conn.query(
      `SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
      [table],
    );
    const existing = new Set(rows.map((row) => row.name));
    for (const [column, definition] of Object.entries(columns)) {
      if (!existing.has(column)) {
        await conn.query(`ALTER TABLE ${mysql.escapeId(table)} ADD COLUMN ${mysql.escapeId(column)} ${definition}`);
      }
    }
  }
}

const ORDER_STATUS_ENUM =
  "ENUM('pending','paid','failed','cancelled','couldnt_reach','reminder_one','reminder_two')";

async function upgradeOrderStatuses(conn) {
  await conn.query(
    `ALTER TABLE orders MODIFY COLUMN status ${ORDER_STATUS_ENUM} NOT NULL DEFAULT 'pending'`,
  );
}

const conn = await mysql.createConnection({ ...server, multipleStatements: true, charset: 'utf8mb4' });
await conn.query(
  `CREATE DATABASE IF NOT EXISTS ${mysql.escapeId(database)} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
);
await conn.query(`USE ${mysql.escapeId(database)}`);
await upgradeProducts(conn);
await conn.query(schema);
await addMissingColumns(conn);
await upgradeOrderStatuses(conn);
await conn.end();
console.log(`Schema applied to ${database}`);
