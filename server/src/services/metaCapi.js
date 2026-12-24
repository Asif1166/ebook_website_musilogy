// Meta Conversions API: reports checkouts and purchases from the server.
//
// Buyers pay on UddoktaPay's site and many never come back to ours, so a
// browser-only pixel misses most purchases. Here the purchase is sent the
// moment UddoktaPay confirms the payment (webhook, return or order page),
// whether or not the buyer returns. The browser pixel sends the same events
// with the same event_id, and Meta keeps only one of each.
import crypto from 'node:crypto';
import { config } from '../config.js';
import { pool } from '../db.js';
import { PRODUCT_ID, getProduct } from './orders.js';
import { getMetaConfig } from './settings.js';

const GRAPH_VERSION = 'v26.0';

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');
const hashed = (value) => (value ? [sha256(value)] : undefined);

// Meta matches on lowercased, trimmed values, hashed. Phones need the country
// code and no symbols, so 01712345678 becomes 8801712345678.
export function normalizePhone(phone) {
  let digits = String(phone ?? '').replace(/\D/g, '');
  if (digits.startsWith('0')) digits = `88${digits}`;
  else if (digits.length === 10 && digits.startsWith('1')) digits = `880${digits}`;
  return digits;
}

// The more of these match a Facebook account, the better Meta learns who buys.
function userData(order) {
  const email = order.customer_email?.trim().toLowerCase();
  const first = String(order.customer_name ?? '').trim().split(/\s+/)[0]?.toLowerCase();
  return {
    em: hashed(email),
    ph: hashed(normalizePhone(order.customer_phone)),
    fn: hashed(first),
    country: hashed('bd'),
    external_id: hashed(email),
    client_ip_address: order.client_ip ?? undefined,
    client_user_agent: order.user_agent ?? undefined,
    fbp: order.fbp ?? undefined,
    fbc: order.fbc ?? undefined,
  };
}

function productData(order, product) {
  return {
    currency: 'BDT',
    value: Number(order.amount),
    content_ids: [String(PRODUCT_ID)],
    content_type: 'product',
    content_name: product.title,
    num_items: 1,
  };
}

// Event IDs shared with the browser pixel, so each event is counted once.
export const purchaseEventId = (order) => order.order_number;
export const checkoutEventId = (order) => `${order.order_number}-pay`;

function event(name, eventId, path, order, product, extra = {}) {
  return {
    event_name: name,
    event_time: Math.floor(Date.now() / 1000),
    event_id: eventId,
    action_source: 'website',
    // Never the order link itself: it is the customer's private access key.
    event_source_url: `${config.publicUrl}${path}`,
    user_data: userData(order),
    custom_data: { ...productData(order, product), ...extra },
  };
}

async function postEvents(meta, events) {
  const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${meta.pixelId}/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    // The token goes in the body, not the URL, so it stays out of proxy logs.
    body: JSON.stringify({
      data: events,
      access_token: meta.token,
      ...(meta.testEventCode ? { test_event_code: meta.testEventCode } : {}),
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error?.message ?? `Meta answered HTTP ${res.status}`);
  return data;
}

/**
 * Reports a paid order's purchase to Meta once. Safe to call any number of
 * times: the first caller claims the order by setting capi_sent_at. Never
 * throws, so Meta can never break a payment. Callers need not await it.
 * Resolves to { sent, message } for the admin's resend button.
 */
export async function sendPurchaseOnce(orderId) {
  try {
    const meta = await getMetaConfig();
    if (!meta.pixelId || !meta.token) {
      return { sent: false, message: 'Add your Pixel ID and Conversions API token in Settings.' };
    }

    const [claim] = await pool.query(
      `UPDATE orders SET capi_sent_at = NOW(), capi_error = NULL
        WHERE id = ? AND status = 'paid' AND capi_sent_at IS NULL`,
      [orderId],
    );
    if (!claim.affectedRows) return { sent: false, message: 'Already sent, or the order is not paid.' };

    const [[order]] = await pool.query('SELECT * FROM orders WHERE id = ?', [orderId]);
    try {
      const product = await getProduct();
      await postEvents(meta, [
        event('Purchase', purchaseEventId(order), '/thank-you', order, product, {
          order_id: order.order_number,
        }),
      ]);
      return { sent: true, message: 'Purchase sent to Meta.' };
    } catch (err) {
      // Release the claim so the next trigger (webhook, page visit) retries.
      await pool.query('UPDATE orders SET capi_sent_at = NULL, capi_error = ? WHERE id = ?', [
        err.message.slice(0, 255),
        orderId,
      ]);
      console.error(`Meta purchase for ${order.order_number} failed:`, err.message);
      return { sent: false, message: `Meta refused it: ${err.message}` };
    }
  } catch (err) {
    console.error(`Meta purchase for order ${orderId} failed:`, err.message);
    return { sent: false, message: err.message };
  }
}

/**
 * Reports a submitted checkout form, with the buyer's details, as
 * AddPaymentInfo. Tells Meta who intends to buy even when they never finish
 * paying. Never throws; callers need not await it.
 */
export async function sendCheckoutEvent(orderId) {
  try {
    const meta = await getMetaConfig();
    if (!meta.pixelId || !meta.token) return;
    const [[order]] = await pool.query('SELECT * FROM orders WHERE id = ?', [orderId]);
    await postEvents(meta, [
      event('AddPaymentInfo', checkoutEventId(order), '/checkout', order, await getProduct()),
    ]);
  } catch (err) {
    console.error(`Meta checkout event for order ${orderId} failed:`, err.message);
  }
}

/** Sends a sample Purchase so the admin can confirm the setup works. */
export async function sendTestEvent() {
  const meta = await getMetaConfig();
  if (!meta.pixelId) return { ok: false, message: 'Save your Pixel ID first.' };
  if (!meta.token) return { ok: false, message: 'Save a Conversions API access token first.' };
  // Without a test code the sample would count as a real sale in your ads.
  if (!meta.testEventCode) {
    return { ok: false, message: 'Save the test event code from Events Manager → Test events first.' };
  }

  const sample = {
    order_number: `TEST-${crypto.randomBytes(4).toString('hex')}`,
    customer_email: 'test@example.com',
    customer_phone: '01700000000',
    customer_name: 'Test',
    amount: 1,
  };
  try {
    const data = await postEvents(meta, [
      event('Purchase', sample.order_number, '/thank-you', sample, await getProduct()),
    ]);
    return {
      ok: true,
      message: `Meta received ${data.events_received} test event. Check the Test events tab in Events Manager.`,
    };
  } catch (err) {
    return { ok: false, message: `Meta refused the event: ${err.message}` };
  }
}

/**
 * Retries purchases Meta did not accept, for orders paid in the last 7 days
 * (Meta rejects older events). Started by index.js.
 */
export async function retryUnsentPurchases() {
  try {
    const meta = await getMetaConfig();
    if (!meta.pixelId || !meta.token) return;
    const [orders] = await pool.query(
      `SELECT id FROM orders
        WHERE status = 'paid' AND capi_sent_at IS NULL
          AND paid_at > NOW() - INTERVAL 7 DAY
        ORDER BY id LIMIT 50`,
    );
    for (const { id } of orders) await sendPurchaseOnce(id);
  } catch (err) {
    console.error('Meta purchase retry failed:', err.message);
  }
}

/** Tracking health for the admin dashboard. */
export async function metaStatus() {
  const meta = await getMetaConfig();
  const [[{ unsent }]] = await pool.query(
    `SELECT COUNT(*) AS unsent FROM orders WHERE status = 'paid' AND capi_sent_at IS NULL`,
  );
  return {
    pixel: Boolean(meta.pixelId),
    server_events: Boolean(meta.pixelId && meta.token),
    test_mode: Boolean(meta.testEventCode),
    unsent_purchases: Number(unsent),
  };
}
