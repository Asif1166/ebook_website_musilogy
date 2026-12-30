// Meta Pixel. The Pixel ID comes from the admin Settings page, so nothing loads
// until one is saved there.
//
// Order pages carry the buyer's private access link in their address, and the
// pixel script reports the page address with every event. So the script never
// runs on an order page: the purchase there is sent as a single image request
// that names a neutral address instead (see trackPurchase).

const SCRIPT_URL = 'https://connect.facebook.net/en_US/fbevents.js';
let pixelId = null;

export const isPrivatePath = (pathname) =>
  pathname.startsWith('/order/') || pathname.startsWith('/access/');

export function initPixel(id) {
  if (!id || pixelId) return;
  pixelId = id;

  // Meta's standard loader, written as module code so the page needs no inline script.
  const fbq = function () {
    if (fbq.callMethod) fbq.callMethod.apply(fbq, arguments);
    else fbq.queue.push(arguments);
  };
  fbq.push = fbq;
  fbq.loaded = true;
  fbq.version = '2.0';
  fbq.queue = [];
  // We send PageView ourselves, and never for order pages, so the script must
  // not add its own on route changes.
  fbq.disablePushState = true;
  window.fbq = fbq;
  window._fbq = fbq;

  const script = document.createElement('script');
  script.async = true;
  script.src = SCRIPT_URL;
  document.head.appendChild(script);

  // Automatic events (button clicks) would also report page addresses.
  fbq('set', 'autoConfig', false, id);
  fbq('init', id);
}

export function track(event, params, eventId) {
  if (!pixelId || isPrivatePath(window.location.pathname)) return;
  window.fbq('track', event, params, eventId ? { eventID: eventId } : undefined);
}

// The single product is id 1, matching the server's Conversions API events.
export function productEvent(product) {
  return {
    content_ids: ['1'],
    content_type: 'product',
    content_name: product.title,
    value: product.discount_price,
    currency: 'BDT',
  };
}

function cookie(name) {
  return document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`))?.[1];
}

// The server sends the same purchase through the Conversions API with the same
// event ID (the order number), and Meta keeps only one. Sent once per browser.
// Meta wants matching details SHA-256 hashed. crypto.subtle exists on https and
// localhost, which covers the live site.
async function sha256(value) {
  if (!crypto.subtle) return null;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function trackPurchase(id, order) {
  const key = `meta-purchase-${order.order_number}`;
  // A buyer reopening the link later, perhaps on another device, is not a new
  // sale. Meta only merges duplicates sent within 48 hours of each other.
  const recent = Date.now() - new Date(order.created_at).getTime() < 24 * 3600 * 1000;
  if (!id || !recent || localStorage.getItem(key)) return;

  const params = new URLSearchParams({
    id,
    ev: 'Purchase',
    eid: order.order_number,
    dl: `${window.location.origin}/thank-you`,
    'cd[currency]': 'BDT',
    'cd[value]': String(order.amount),
    'cd[content_type]': 'product',
    'cd[content_ids]': '["1"]',
    'cd[content_name]': order.product_title,
    'cd[order_id]': order.order_number,
    noscript: '1',
  });
  for (const name of ['_fbp', '_fbc']) {
    const value = cookie(name);
    if (value) params.set(name.slice(1), value);
  }
  // Marked before the hashing below, so a quick re-render cannot send twice.
  localStorage.setItem(key, '1');
  // Lets Meta link the sale to the buyer's Facebook account, so it learns who buys.
  const [email, country] = await Promise.all([
    order.customer_email ? sha256(order.customer_email.trim().toLowerCase()) : null,
    sha256('bd'),
  ]);
  if (email) {
    params.set('ud[em]', email);
    params.set('ud[external_id]', email);
  }
  if (country) params.set('ud[country]', country);

  const image = new Image();
  image.referrerPolicy = 'no-referrer';
  image.src = `https://www.facebook.com/tr?${params}`;
}
