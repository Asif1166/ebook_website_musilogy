import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import RichEditor from '../../components/RichEditor.jsx';
import { ErrorNote, Field, Spinner } from '../../components/ui.jsx';

const PAGE_FIELDS = [
  { key: 'contact_text', label: 'Contact Us' },
  { key: 'privacy_policy', label: 'Privacy Policy' },
  { key: 'terms', label: 'Terms & Conditions' },
  { key: 'refund_policy', label: 'Refund Policy' },
];

const toLines = (items) => items.join('\n');
const fromLines = (text) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

export default function Settings() {
  const [settings, setSettings] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [saving, setSaving] = useState(false);
  const [capiToken, setCapiToken] = useState('');
  const [clearToken, setClearToken] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [testing, setTesting] = useState(false);

  async function sendTest() {
    setTesting(true);
    setTestResult(null);
    try {
      setTestResult(await api('/admin/settings/meta-test', { method: 'POST' }));
    } catch (err) {
      setTestResult({ ok: false, message: err.message });
    } finally {
      setTesting(false);
    }
  }

  useEffect(() => {
    api('/admin/settings').then(setSettings).catch((err) => setError(err.message));
  }, []);

  const set = (key, value) => {
    setSaved('');
    setSettings((current) => ({ ...current, [key]: value }));
  };
  const bind = (key) => ({
    value: settings[key] ?? '',
    onChange: (e) => set(key, e.target.value),
  });

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setFieldErrors({});
    setSaved('');
    try {
      const { has_capi_token: _saved, ...values } = settings;
      const body = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v ?? '']));
      body.payment_methods = fromLines(toLines(settings.payment_methods));
      body.meta_capi_token = capiToken;
      body.clear_capi_token = clearToken;
      setSettings(await api('/admin/settings', { method: 'PUT', body }));
      setCapiToken('');
      setClearToken(false);
      setSaved('Changes saved');
    } catch (err) {
      setError(err.message);
      setFieldErrors(err.fields ?? {});
    } finally {
      setSaving(false);
    }
  }

  if (!settings) return error ? <ErrorNote>{error}</ErrorNote> : <Spinner />;

  return (
    <>
      <h1>Settings</h1>
      <form onSubmit={save} className="editor">
        <section className="card">
          <h2>Footer</h2>
          <Field label="Tagline" error={fieldErrors.tagline}>
            <input {...bind('tagline')} />
          </Field>
          <Field
            label="WhatsApp number"
            hint="Leave empty to hide it from the footer"
            error={fieldErrors.whatsapp}
          >
            <input type="tel" inputMode="tel" placeholder="01XXXXXXXXX" {...bind('whatsapp')} />
          </Field>
          <Field
            label="Support email"
            hint="Leave empty to hide it from the footer"
            error={fieldErrors.support_email}
          >
            <input type="email" inputMode="email" {...bind('support_email')} />
          </Field>
          <Field
            label="Payment methods"
            hint="One per line. Also shown on the home and checkout pages."
          >
            <textarea
              rows="4"
              value={toLines(settings.payment_methods)}
              onChange={(e) => set('payment_methods', e.target.value.split('\n'))}
            />
          </Field>
        </section>

        <section className="card">
          <h2>Facebook Pixel</h2>
          <p className="field-hint">
            Tracks page views, checkouts and purchases for your Facebook and Instagram ads. Find
            these in Meta Events Manager → your pixel → Settings.
          </p>
          <Field
            label="Pixel ID"
            hint="Leave empty to turn tracking off"
            error={fieldErrors.meta_pixel_id}
          >
            <input inputMode="numeric" placeholder="1234567890123456" {...bind('meta_pixel_id')} />
          </Field>
          <Field
            label="Conversions API access token"
            hint={
              settings.has_capi_token
                ? 'A token is saved. Paste a new one only to replace it.'
                : 'Events Manager → Settings → Conversions API → Generate access token. Lets purchases be counted even when a browser blocks the pixel.'
            }
            error={fieldErrors.meta_capi_token}
          >
            <input
              type="password"
              autoComplete="off"
              placeholder={settings.has_capi_token ? '•••••••• saved' : 'Paste the token here'}
              value={capiToken}
              onChange={(e) => {
                setSaved('');
                setCapiToken(e.target.value);
              }}
            />
          </Field>
          {settings.has_capi_token && (
            <label className="check">
              <input
                type="checkbox"
                checked={clearToken}
                onChange={(e) => {
                  setSaved('');
                  setClearToken(e.target.checked);
                }}
              />{' '}
              Remove the saved token
            </label>
          )}
          <Field
            label="Test event code"
            hint={
              settings.meta_test_event_code
                ? 'While this is set, purchases appear only under Test events and do NOT count for your ads. Clear it before your campaign starts.'
                : 'Only while testing: Events Manager → Test events. Leave empty when your ads are live.'
            }
            error={fieldErrors.meta_test_event_code}
          >
            <input placeholder="TEST12345" {...bind('meta_test_event_code')} />
          </Field>
          <div className="contact-actions">
            <button type="button" className="btn btn-quiet" disabled={testing} onClick={sendTest}>
              {testing ? 'Sending…' : 'Send a test purchase'}
            </button>
          </div>
          {testResult && (
            <p className={testResult.ok ? 'saved' : 'note note-error'} role="status">
              {testResult.message}
            </p>
          )}
        </section>

        <section className="card">
          <h2>Pages</h2>
          <p className="field-hint">
            Select text, then press a button. Leave a blank line between paragraphs.
          </p>
          {PAGE_FIELDS.map(({ key, label }) => (
            <RichEditor
              key={key}
              label={label}
              value={settings[key] ?? ''}
              error={fieldErrors[key]}
              onChange={(value) => set(key, value)}
            />
          ))}
        </section>

        <div className="save-bar">
          <ErrorNote>{error}</ErrorNote>
          {saved && <p className="saved">{saved}</p>}
          <button className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </form>
    </>
  );
}
