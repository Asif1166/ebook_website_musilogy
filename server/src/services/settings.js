import { pool } from '../db.js';

export const SETTINGS_ID = 1;

async function readSettings() {
  const [[settings]] = await pool.query(
    `SELECT tagline, whatsapp, support_email, payment_methods, contact_text, privacy_policy,
            terms, refund_policy, meta_pixel_id, meta_capi_token, meta_test_event_code
       FROM site_settings WHERE id = ?`,
    [SETTINGS_ID],
  );
  return { ...settings, payment_methods: settings.payment_methods ?? [] };
}

// What every visitor may see. The Conversions API token stays on the server.
export async function getSettings() {
  const { meta_capi_token: _token, meta_test_event_code: _code, ...settings } = await readSettings();
  return settings;
}

// The admin sees whether a token is saved, never the token itself.
export async function getAdminSettings() {
  const { meta_capi_token: token, ...settings } = await readSettings();
  return { ...settings, has_capi_token: Boolean(token) };
}

export async function getMetaConfig() {
  const s = await readSettings();
  return {
    pixelId: s.meta_pixel_id,
    token: s.meta_capi_token,
    testEventCode: s.meta_test_event_code,
  };
}
