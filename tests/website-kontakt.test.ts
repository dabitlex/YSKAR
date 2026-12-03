/**
 * Website, Formular "Work with YSKAR": Prüfung der Angaben, Aufbau der E-Mail und die Antworten der Funktion
 * website/api/contact.js. Der Versand selbst wird nicht ausgelöst: fetch ist hier ersetzt.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const contact = createRequire(import.meta.url)('../website/api/contact.js');

const promoter = {
  role: 'promoter', name: 'Nordlicht Media', site: 'https://nordlicht.example', mail: 'hello@nordlicht.example', handle: '@nordlicht',
  p_channels: 'X: https://x.com/nordlicht\nYouTube: https://youtube.com/@nordlicht', p_reach: '12,000 followers on X', p_lang: 'English, German',
  p_cost: 'paid', p_price: '150 USD for one video', p_rules: 'yes', msg: 'A video about YSKAR.',
};

function call(body: unknown, opts: { method?: string; headers?: Record<string, string> } = {}) {
  const out: { status: number; headers: Record<string, string>; body: any } = { status: 0, headers: {}, body: null };
  const res = {
    statusCode: 200,
    setHeader(k: string, v: string) { out.headers[k.toLowerCase()] = v; },
    end(s: string) { out.status = this.statusCode; out.body = s ? JSON.parse(s) : null; },
  };
  const req = { method: opts.method || 'POST', headers: { host: 'www.yskar.app', 'x-real-ip': '203.0.113.' + Math.floor(Math.random() * 250), ...opts.headers }, body };
  return contact(req, res).then(() => out);
}

test('nur die Felder der gewählten Rolle kommen durch', () => {
  const r = contact.validate({ ...promoter, l_kind: 'Exchange', s_offer: 'x', fremd: 'y' });
  assert.equal(r.ok, true);
  assert.deepEqual(Object.keys(r.data), ['role', 'name', 'site', 'mail', 'handle', 'p_channels', 'p_reach', 'p_lang', 'p_cost', 'p_price', 'p_rules', 'msg']);
});

test('fehlende und falsche Angaben werden je Feld gemeldet', () => {
  const r = contact.validate({ role: 'listing', name: 'x', site: 'ftp://a', mail: 'a@b', l_cost: 'paid', msg: '' });
  assert.deepEqual(r, { ok: false, fields: ['site', 'mail', 'l_kind', 'l_price', 'msg'] });
  assert.deepEqual(contact.validate({ role: 'admin' }), { ok: false, fields: ['role'] });
  assert.deepEqual(contact.validate(null), { ok: false, fields: ['role'] });
});

test('Preis ist nur bei "bezahlt" Pflicht; Promoter muss die Regeln bestätigen', () => {
  const frei = { ...promoter, p_cost: 'free', p_price: '' };
  assert.equal(contact.validate(frei).ok, true);
  assert.equal('p_price' in contact.validate(frei).data, false);
  assert.deepEqual(contact.validate({ ...promoter, p_rules: '' }).fields, ['p_rules']);
});

test('zu lange Angaben werden abgewiesen, Steuerzeichen und Zeilenumbrüche in einzeiligen Feldern entfernt', () => {
  assert.deepEqual(contact.validate({ ...promoter, name: 'a'.repeat(121) }).fields, ['name']);
  const r = contact.validate({ ...promoter, name: 'Nord\r\nlicht\u0000  Media' });
  assert.equal(r.data.name, 'Nord licht Media');
});

test('E-Mail: Betreff, Antwortadresse, deutsche Beschriftungen, mehrzeilige Felder eingerückt', () => {
  const m = contact.buildMail(contact.validate(promoter).data, { lang: 'en', now: new Date('2026-12-03T21:00:00Z') });
  assert.equal(m.subject, '[YSKAR] Promoter – Nordlicht Media');
  assert.equal(m.replyTo, 'hello@nordlicht.example');
  assert.match(m.text, /^Rolle: Promoter\nName \/ Projekt: Nordlicht Media\n/);
  assert.match(m.text, /Kanäle:\n  X: https:\/\/x\.com\/nordlicht\n  YouTube: /);
  assert.match(m.text, /Bezahlung: bezahlt\nPreis und Umfang: 150 USD for one video\nRegeln bestätigt: ja\n\nNachricht:\nA video about YSKAR\.\n/);
  assert.match(m.text, /Sprache: en · 03\.12\.2026, 22:00$/);
});

test('Funktion: nur POST, nur von der eigenen Seite, nur gültiges JSON', async () => {
  assert.equal((await call(promoter, { method: 'GET' })).status, 405);
  assert.equal((await call(promoter, { headers: { origin: 'https://fremd.example' } })).status, 403);
  assert.equal((await call('{kein json')).status, 400);
  assert.equal((await call('[1]')).status, 400);
});

test('Funktion: Automaten bekommen "angekommen", gesendet wird nichts', async () => {
  const alt = globalThis.fetch; let gesendet = 0;
  globalThis.fetch = (async () => { gesendet++; return new Response('{}'); }) as typeof fetch;
  process.env.RESEND_API_KEY = 're_test';
  try {
    assert.deepEqual((await call({ ...promoter, ms: 9000, fax: 'x' })).body, { ok: true });
    assert.deepEqual((await call({ ...promoter, ms: 500 })).body, { ok: true });
    assert.equal(gesendet, 0);
  } finally { globalThis.fetch = alt; delete process.env.RESEND_API_KEY; }
});

test('Funktion: ohne Schlüssel 503; mit Schlüssel geht genau eine E-Mail an Resend', async () => {
  assert.equal((await call({ ...promoter, ms: 9000 })).status, 503);
  const alt = globalThis.fetch; const anfragen: { url: string; init: RequestInit }[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => { anfragen.push({ url, init }); return new Response('{"id":"x"}'); }) as typeof fetch;
  process.env.RESEND_API_KEY = 're_test';
  try {
    const r = await call({ ...promoter, ms: 9000, lang: 'de' }, { headers: { origin: 'https://www.yskar.app' } });
    assert.equal(r.status, 200);
    assert.equal(r.headers['cache-control'], 'no-store');
    assert.equal(anfragen.length, 1);
    assert.equal(anfragen[0].url, 'https://api.resend.com/emails');
    const mail = JSON.parse(String(anfragen[0].init.body));
    assert.deepEqual(mail.to, ['yskar.official@gmail.com']);
    assert.equal(mail.reply_to, 'hello@nordlicht.example');
    assert.equal(mail.subject, '[YSKAR] Promoter – Nordlicht Media');
    assert.equal((anfragen[0].init.headers as Record<string, string>).Authorization, 'Bearer re_test');
  } finally { globalThis.fetch = alt; delete process.env.RESEND_API_KEY; }
});

test('Funktion: Resend lehnt ab -> 502, ungültige Angaben -> 422 mit Feldnamen', async () => {
  const alt = globalThis.fetch;
  globalThis.fetch = (async () => new Response('{"name":"validation_error","message":"The domain is not verified."}', { status: 403 })) as typeof fetch;
  process.env.RESEND_API_KEY = 're_test';
  const fehler = console.error; const protokoll: unknown[][] = []; console.error = (...a: unknown[]) => { protokoll.push(a); };
  try {
    const r = await call({ ...promoter, ms: 9000 });
    assert.equal(r.status, 502);
    assert.deepEqual(r.body, { error: 'send' });                      // der Grund geht nicht an den Besucher …
    assert.deepEqual(protokoll[0].slice(1), [403, 'validation_error: The domain is not verified.']);   // … sondern ins Protokoll
    assert.deepEqual((await call({ ...promoter, mail: 'kaputt', ms: 9000 })).body, { error: 'fields', fields: ['mail'] });
  } finally { globalThis.fetch = alt; console.error = fehler; delete process.env.RESEND_API_KEY; }
});

test('Bremse: fünf Nachrichten je Adresse und Stunde', () => {
  const t = 1_000_000;
  for (let i = 0; i < 5; i++) assert.equal(contact.allowed('198.51.100.7', t + i), true);
  assert.equal(contact.allowed('198.51.100.7', t + 10), false);
  assert.equal(contact.allowed('198.51.100.8', t + 10), true);
  assert.equal(contact.allowed('198.51.100.7', t + 3600e3 + 10), true);
});
