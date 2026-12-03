/*
 * POST /api/contact – nimmt das Formular "Work with YSKAR" der Seite /listings entgegen und schickt es als E-Mail
 * an das Projekt. Auf der Website erscheint dadurch nichts; gespeichert wird hier nichts.
 *
 * Läuft als Funktion im Vercel-Projekt der Website, getrennt von der API der Kette (/api/v2 liegt in einem anderen Projekt).
 * Versand über Resend (https://resend.com), eingestellt über Umgebungsvariablen des Vercel-Projekts:
 *
 *   RESEND_API_KEY   Schlüssel von Resend (Pflicht; ohne ihn antwortet die Funktion mit 503)
 *   CONTACT_TO       Empfänger; Vorgabe yskar.official@gmail.com
 *   CONTACT_FROM     Absender; Vorgabe "YSKAR Website <onboarding@resend.dev>". Von dieser Testadresse stellt Resend nur an
 *                    die eigene Kontoadresse zu. Ist bei Resend eine eigene Domain bestätigt, hier deren Adresse eintragen.
 *
 * Schutz ohne fremden Dienst: ein Feld, das Menschen nicht sehen ("fax"), eine Mindestzeit bis zum Absenden, feste
 * Längen je Feld und eine Grenze je Absenderadresse. Die Grenze gilt je laufender Instanz und ist deshalb nur eine
 * Bremse, keine Garantie.
 *
 * Die Datei hat keine Abhängigkeiten. tests/website-kontakt.test.ts prüft Prüfung und Aufbau der E-Mail.
 */
'use strict';

const TO = 'yskar.official@gmail.com';
const FROM = 'YSKAR Website <onboarding@resend.dev>';
const MAX_BODY = 16 * 1024;          // Bytes
const MIN_MS = 3000;                 // schneller füllt kein Mensch das Formular aus
const PER_HOUR = 5;                  // Nachrichten je Adresse und Stunde

const ROLES = { listing: 'Listing', supporter: 'Supporter', promoter: 'Promoter' };
const KINDS = ['Coin information', 'Mining directory or calculator', 'Exchange', 'Wallet or explorer', 'Something else'];

/* Feld: [Beschriftung in der E-Mail, höchste Länge, Art]. Die Reihenfolge ist die der E-Mail. */
const COMMON = [
  ['name', 'Name / Projekt', 120, 'text', true],
  ['site', 'Website', 200, 'url', true],
  ['mail', 'E-Mail', 160, 'mail', true],
  ['handle', 'Telegram / X', 80, 'text', false],
];
const BY_ROLE = {
  listing: [
    ['l_kind', 'Art der Seite', 60, 'kind', true],
    ['l_url', 'Eintrag würde erscheinen unter', 200, 'url', false],
    ['l_cost', 'Kosten', 4, 'cost', true],
    ['l_price', 'Preis und Umfang', 200, 'text', 'paid'],
  ],
  supporter: [
    ['s_offer', 'Beitrag', 1200, 'text', true],
    ['s_logo', 'Logo', 300, 'url', false],
    ['s_show', 'Öffentliche Nennung erlaubt', 3, 'yes', false],
  ],
  promoter: [
    ['p_channels', 'Kanäle', 1200, 'text', true],
    ['p_reach', 'Reichweite', 160, 'text', true],
    ['p_lang', 'Sprachen', 120, 'text', true],
    ['p_cost', 'Bezahlung', 4, 'cost', true],
    ['p_price', 'Preis und Umfang', 200, 'text', 'paid'],
    ['p_rules', 'Regeln bestätigt', 3, 'yes', true],
  ],
};
const MESSAGE = ['msg', 'Nachricht', 3000, 'text', true];
const MULTI = new Set(['msg', 's_offer', 'p_channels']);          // mehrzeilige Felder; alle anderen werden zu einer Zeile

const str = v => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim() : '');
const oneLine = v => v.replace(/\s+/g, ' ').trim();
const isMail = v => /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;.]{2,}$/.test(v);
const isUrl = v => { try { const u = new URL(v); return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.'); } catch { return false; } };

/**
 * Prüft die Angaben. Ergebnis: { ok: true, data } mit den bereinigten Feldern der gewählten Rolle
 * oder { ok: false, fields } mit den Namen der Felder, die fehlen oder nicht stimmen.
 */
function validate(input) {
  const src = input && typeof input === 'object' ? input : {}, role = str(src.role), bad = [], data = { role };
  if (!ROLES[role]) return { ok: false, fields: ['role'] };
  const paid = { l_price: str(src.l_cost) === 'paid', p_price: str(src.p_cost) === 'paid' };
  for (const [key, , max, kind, need] of [...COMMON, ...BY_ROLE[role], MESSAGE]) {
    if (need === 'paid' && !paid[key]) continue;                       // "Preis" gibt es nur bei "bezahlt"
    let v = str(src[key]);
    if (!MULTI.has(key)) v = oneLine(v);
    if (!v) { if (need) bad.push(key); else data[key] = ''; continue; }
    if (v.length > max) { bad.push(key); continue; }
    if (kind === 'mail' && !isMail(v)) { bad.push(key); continue; }
    if (kind === 'url' && !isUrl(v)) { bad.push(key); continue; }
    if (kind === 'kind' && !KINDS.includes(v)) { bad.push(key); continue; }
    if (kind === 'cost' && v !== 'free' && v !== 'paid') { bad.push(key); continue; }
    if (kind === 'yes' && v !== 'yes') { bad.push(key); continue; }
    data[key] = v;
  }
  return bad.length ? { ok: false, fields: bad } : { ok: true, data };
}

function word(key, kind, v) {
  if (kind === 'cost') return key === 'p_cost' ? (v === 'paid' ? 'bezahlt' : 'unbezahlt') : (v === 'paid' ? 'kostenpflichtig' : 'kostenlos');
  if (kind === 'yes') return v === 'yes' ? 'ja' : 'nein';
  return v || '–';
}

/** Baut die E-Mail aus geprüften Angaben: Betreff, Text, Antwortadresse. */
function buildMail(data, meta) {
  const lines = ['Rolle: ' + ROLES[data.role]];
  for (const [key, label, , kind] of [...COMMON, ...BY_ROLE[data.role]]) {
    if (!(key in data)) continue;
    const v = word(key, kind, data[key]);
    lines.push(v.includes('\n') ? label + ':\n  ' + v.split('\n').join('\n  ') : label + ': ' + v);
  }
  const m = meta || {}, when = (m.now || new Date()).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Berlin' });
  lines.push('', 'Nachricht:', data.msg, '', '--', `Gesendet über yskar.app/listings · Sprache: ${m.lang || '?'} · ${when}`);
  return { subject: oneLine(`[YSKAR] ${ROLES[data.role]} – ${data.name}`).slice(0, 180), text: lines.join('\n'), replyTo: data.mail };
}

/* Bremse je Adresse: Zeitpunkte der letzten Stunde, je laufender Instanz. */
const seen = new Map();
function allowed(ip, now) {
  const t = now || Date.now(), list = (seen.get(ip) || []).filter(x => t - x < 3600e3);
  if (list.length >= PER_HOUR) { seen.set(ip, list); return false; }
  list.push(t); seen.set(ip, list);
  if (seen.size > 5000) for (const [k, v] of seen) if (!v.some(x => t - x < 3600e3)) seen.delete(k);
  return true;
}

function readBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') return Promise.resolve(req.body);
    if (Buffer.isBuffer(req.body)) return Promise.resolve(req.body.toString('utf8'));
    return Promise.resolve(JSON.stringify(req.body));
  }
  return new Promise((resolve, reject) => {
    let size = 0; const parts = [];
    req.on('data', c => { size += c.length; if (size > MAX_BODY) { reject(new Error('too large')); req.destroy(); } else parts.push(c); });
    req.on('end', () => resolve(Buffer.concat(parts).toString('utf8')));
    req.on('error', reject);
  });
}

function reply(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

/** Kommt die Anfrage von einer Seite dieser Website? Der Browser nennt die Herkunft; sie muss zum angefragten Namen passen. */
function sameSite(req) {
  const origin = req.headers.origin, host = req.headers['x-forwarded-host'] || req.headers.host;
  if (!origin) return true;                                            // kein Browser-Formular einer fremden Seite
  try { return new URL(origin).host === host; } catch { return false; }
}

async function handler(req, res) {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return reply(res, 405, { error: 'method' }); }
  if (!sameSite(req)) return reply(res, 403, { error: 'origin' });
  let input;
  try {
    const raw = await readBody(req);
    if (raw.length > MAX_BODY) return reply(res, 413, { error: 'size' });
    input = JSON.parse(raw);
  } catch { return reply(res, 400, { error: 'json' }); }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return reply(res, 400, { error: 'json' });

  // Automaten: nach außen "angekommen", aber es wird nichts gesendet
  if (str(input.fax) || !(Number(input.ms) >= MIN_MS)) return reply(res, 200, { ok: true });

  const checked = validate(input);
  if (!checked.ok) return reply(res, 422, { error: 'fields', fields: checked.fields });

  const ip = String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unbekannt';
  if (!allowed(ip)) return reply(res, 429, { error: 'rate' });

  const key = process.env.RESEND_API_KEY;
  if (!key) return reply(res, 503, { error: 'not_configured' });
  const mail = buildMail(checked.data, { lang: oneLine(str(input.lang)).slice(0, 5) });
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env.CONTACT_FROM || FROM, to: [process.env.CONTACT_TO || TO], reply_to: mail.replyTo, subject: mail.subject, text: mail.text }),
    });
    if (!r.ok) {
      // Resend nennt den Grund (zum Beispiel: Schlüssel ungültig, Absender nicht bestätigt). Er steht im Protokoll der Funktion,
      // der Besucher sieht nur, dass es nicht geklappt hat.
      let why = '';
      try { const j = await r.json(); why = [j && j.name, j && j.message].filter(Boolean).join(': ').slice(0, 300); } catch { /* keine lesbare Antwort */ }
      console.error('[contact] Resend antwortet mit', r.status, why);
      return reply(res, 502, { error: 'send' });
    }
  } catch (e) { console.error('[contact] Versand nicht möglich:', e && e.name); return reply(res, 502, { error: 'send' }); }
  return reply(res, 200, { ok: true });
}

module.exports = handler;
module.exports.validate = validate;
module.exports.buildMail = buildMail;
module.exports.allowed = allowed;
