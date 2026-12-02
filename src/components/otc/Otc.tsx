'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useWallet } from '@/lib/wallet/useWallet';
import { useT, fehlerText } from '@/i18n';
import { Notice } from '@/components/ui/Primitives';
import { ExternLink } from '@/components/ui/ExternLink';
import Scanner from '@/components/wallet/Scanner';
import { AdresseVierer, Kappe, KNOPF, UMRISS, WKopf, WertZeile, Zeichen } from '@/components/wallet/Teile';
import { betragGenau } from '@/lib/wallet/betrag';
import { haptik } from '@/lib/telegram/webapp';
import { istNativ } from '@/lib/native/plattform';
import { MIN_FEE, V6_HEIGHT } from '@/lib/core/params';
import { sendeStand } from '@/lib/wallet/gebuehrAuskunft';
import { liesLink, vorbereiten, unterschreibe, sendeAnRuf, NachrichtFehler } from '@/lib/core/signedMessage';
import {
  lesen, istAnmeldeCode, istOtcCode, hashUnterschreiben, sperrenPruefen, einloesenBauen, zurueckBauen, mitGebuehr,
  gebuehrFuer, geheimnisFuer, unterschreiben, bestaetigungen, type Bau, type Fehler, type Gelesen, type Markt,
  type Skriptkonto,
} from '@/lib/otc/auftrag';
import * as buch from '@/lib/otc/tauschbuch';
import { OTC_BASIS, NetzFehler, uebergabeHolen, marktHolen, skriptkontoHolen, einreichen } from '@/lib/otc/netz';

/**
 * OTC-Bereich der Mini App -- dieselben vier Auftraege wie in der YSKAR
 * Wallet 3.1, dazu die Anmeldung (Entwurf vom 29.11.2026).
 *
 *   ohne Code     Liste der offenen Tausche dieses Geraets, Code scannen
 *   login         Anmelden bei otc.yskar.app (signierte Nachricht)
 *   hash          Kauf bestaetigen: nur der Fingerabdruck h geht hinaus
 *   sperren       YSR an die selbst nachgerechnete Sperradresse -- ueber den
 *                 Sendeweg der App, mit fester Adresse und festem Betrag
 *   einloesen     Kaeufer holt die gesperrten YSR mit Geheimnis und Signatur
 *   zurueck       Verkaeufer holt sie nach der Frist zurueck
 *
 * Signiert wird erst nach der PIN, und der Schluessel kommt frisch aus dem
 * Tresor -- wie beim Senden. Das Geheimnis x lebt nur in der Funktion, die
 * es braucht.
 */

export interface SperrVorgabe { adresse: string; betrag: bigint; kennung: string }

type Quelle = { code: string } | { uebergabe: string } | null;

export default function Otc({ quelle, symbol, decimals, onSperren, onZurueck, onGesendet }: {
  quelle: Quelle; symbol: string; decimals: number;
  onSperren: (v: SperrVorgabe) => void;
  onZurueck: () => void;
  onGesendet: () => void;
}) {
  const { t } = useT();
  const [code, setCode] = useState<string | null>(quelle && 'code' in quelle ? quelle.code : null);
  const [laden, setLaden] = useState<string | null>(quelle && 'uebergabe' in quelle ? quelle.uebergabe : null);
  const [ladeFehler, setLadeFehler] = useState<string | null>(null);
  const [scanner, setScanner] = useState(false);

  // Uebergabe aus dem Start-Link: Code bei otc.yskar.app abholen.
  useEffect(() => {
    if (!laden) return;
    let lebt = true;
    uebergabeHolen(laden)
      .then(c => { if (lebt) { setCode(c); setLaden(null); } })
      .catch(e => {
        if (!lebt) return;
        setLaden(null);
        setLadeFehler(e instanceof NetzFehler && e.code === 'abgelaufen' ? t.otc.netz.abgelaufen : t.otc.netz.seite);
      });
    return () => { lebt = false; };
  }, [laden, t]);

  const zurListe = useCallback(() => { setCode(null); setLadeFehler(null); }, []);

  if (scanner) {
    return <Scanner onErgebnis={() => setScanner(false)} onAbbruch={() => setScanner(false)}
                    onAuftrag={c => { setScanner(false); setLadeFehler(null); setCode(c); }} />;
  }
  if (laden) {
    return (
      <div className="flex flex-col">
        <WKopf titel={t.otc.titel} onZurueck={onZurueck} />
        <p className="mt-6 text-[15px] text-dim">{t.otc.laden}</p>
      </div>
    );
  }
  if (code) {
    return <Auftrag key={code} code={code} symbol={symbol} decimals={decimals} onSperren={onSperren}
                    onZurueck={zurListe} onGesendet={onGesendet} />;
  }
  return <Liste symbol={symbol} decimals={decimals} fehler={ladeFehler} onZurueck={onZurueck}
                onScannen={() => setScanner(true)} onCode={setCode} />;
}

// ---------------------------------------------------------------- Liste

function Liste({ symbol, decimals, fehler, onZurueck, onScannen, onCode }: {
  symbol: string; decimals: number; fehler: string | null;
  onZurueck: () => void; onScannen: () => void; onCode: (c: string) => void;
}) {
  const { t, locale } = useT();
  const [offen] = useState(() => buch.offen(buch.laden()));
  // „Code einfuegen": fuer die App auf demselben Handy, das otc.yskar.app zeigt
  // (eigenen Bildschirm kann man nicht scannen). Geprueft wird wie nach einem Scan.
  const [einfuegen, setEinfuegen] = useState(false);
  const [text, setText] = useState('');
  const [hinweis, setHinweis] = useState<string | null>(null);
  const weiter = (roh: string) => {
    const c = roh.trim();
    if (c.length > 8192 || !(istOtcCode(c) || istAnmeldeCode(c))) { setHinweis(t.otc.fehler.FORMAT); return; }
    onCode(c);
  };
  async function ausZwischenablage() {
    setHinweis(null);
    try {
      const c = await navigator.clipboard.readText();
      setText(c);
      if (c.trim()) weiter(c);
    } catch {
      setHinweis(t.otc.liste.einfuegenHand);
    }
  }
  return (
    <div className="flex flex-col">
      <WKopf titel={t.otc.titel} onZurueck={onZurueck} />
      <p className="mt-1 text-[15px] leading-[1.5] text-lese">{istNativ() ? t.otc.liste.introApp : t.otc.liste.intro}</p>
      {fehler && <div className="mt-4"><Notice tone="risk">{fehler}</Notice></div>}

      <div className="mt-6 flex flex-col gap-2.5">
        <button type="button" onClick={onScannen} className={KNOPF}>{Zeichen.Scan(20)}{t.otc.liste.scannen}</button>
        <button type="button" onClick={() => { setEinfuegen(e => !e); setHinweis(null); }} className={UMRISS}
                aria-expanded={einfuegen}>{t.otc.liste.einfuegen}</button>
        {einfuegen && (
          <div className="flex flex-col gap-2.5 pt-1">
            <p className="text-[13.5px] leading-[1.45] text-dim">{t.otc.liste.einfuegenText}</p>
            <textarea value={text} onChange={e => { setText(e.target.value); setHinweis(null); }}
                      rows={3} spellCheck={false} autoCapitalize="off" autoCorrect="off" placeholder="yskar:otc?…"
                      className="feld w-full resize-none bg-transparent px-4 py-3 font-mono text-[13px] leading-[1.4] text-text outline-none" />
            {hinweis && <Notice tone="risk">{hinweis}</Notice>}
            <div className="flex gap-2.5">
              <button type="button" onClick={ausZwischenablage} className={`${UMRISS} flex-1`}>{t.otc.liste.ausZwischenablage}</button>
              <button type="button" onClick={() => weiter(text)} disabled={!text.trim()} className={`${KNOPF} flex-1`}>{t.otc.liste.weiter}</button>
            </div>
          </div>
        )}
        <ExternLink href={OTC_BASIS} className={UMRISS}>{t.otc.liste.seite}{Zeichen.Extern()}</ExternLink>
      </div>

      <section aria-label={t.otc.liste.offen} className="mt-9">
        <Kappe>{t.otc.liste.offen}</Kappe>
        {offen.length === 0 ? (
          <p className="mt-3 border-t border-line pt-4 text-[14.5px] text-dim">{t.otc.liste.leer}</p>
        ) : (
          <div className="mt-3 border-t border-line">
            {offen.map(e => {
              const auftrag = buch.auftrag(e);
              return (
                <div key={`${e.kennung}:${e.rolle}`} className="flex min-h-[70px] items-center gap-3.5 border-b border-line py-[11px]">
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-[16px] font-medium leading-[1.3]">
                      {e.rolle === 'kaeufer' ? t.otc.liste.kauf : t.otc.liste.verkauf}
                      {' · '}<span className="tnum">{betragGenau(e.ysr, locale, decimals)} {symbol}</span>
                    </span>
                    <span className="truncate text-[13.5px] text-dim">
                      {e.gegen && e.gegenMenge ? `${e.gegenMenge} ${e.gegen} · ` : ''}{t.otc.liste.stand[e.stand]}
                      {e.sperre ? ` · #${e.sperre.schluss}` : ''}
                    </span>
                  </span>
                  {auftrag && (
                    <button type="button" onClick={() => onCode(auftrag)}
                            className="shrink-0 rounded-full px-4 py-2.5 text-[14px] font-medium shadow-[inset_0_0_0_1px_rgb(var(--line))] active:scale-[.98]">
                      {e.rolle === 'kaeufer' ? t.otc.liste.einloesen : t.otc.liste.zurueckholen}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <p className="mt-4 text-[13px] leading-[1.45] text-dim">{t.otc.liste.hinweis}</p>
      </section>
    </div>
  );
}

// -------------------------------------------------------------- Auftrag

type Vorbereitung =
  | { stand: 'laeuft' }
  | { stand: 'fehler'; text: string }
  | { stand: 'sperren'; spitze: number }
  | { stand: 'ausgabe'; spitze: number; konto: Skriptkonto; bau: Extract<Bau, { ok: true }> };

type Ergebnis = { art: 'login' | 'hash' } | { art: 'tx'; txid: string };

type Anmeldung = ReturnType<typeof liesLink> & { anmeldung: { domain: string; expires: string } };
type Lesung =
  | { ok: false; text: string }
  | { ok: true; art: 'login'; login: Anmeldung }
  | { ok: true; art: 'auftrag'; auftrag: Gelesen };

function Auftrag({ code, symbol, decimals, onSperren, onZurueck, onGesendet }: {
  code: string; symbol: string; decimals: number;
  onSperren: (v: SperrVorgabe) => void; onZurueck: () => void; onGesendet: () => void;
}) {
  const wallet = useWallet();
  const { t, locale } = useT();
  const adresse = wallet.address ?? '';
  const genau = (v: bigint) => betragGenau(v, locale, decimals);
  const fehlerWort = (f: Fehler) => t.otc.fehler[f];

  // Erst lesen und pruefen, was ohne Netz geht -- vor jedem Abruf.
  const lesung = useMemo((): Lesung => {
    if (istAnmeldeCode(code)) {
      try {
        const link = liesLink(code);
        const { inhalt } = vorbereiten(link.nachricht, adresse);
        if (inhalt.art !== 'login') return { ok: false, text: t.otc.anmeldung.sonst };
        return { ok: true, art: 'login', login: { ...link, anmeldung: inhalt.anmeldung } };
      } catch (e) {
        const c = e instanceof NachrichtFehler ? e.code : '';
        const text = c === 'domain' || c === 'adresse' || c === 'abgelaufen' || c === 'zu_lange'
          ? t.otc.anmeldung[c] : t.otc.anmeldung.sonst;
        return { ok: false, text };
      }
    }
    const l = lesen(code, adresse, Date.now());
    return l.ok ? { ok: true, art: 'auftrag', auftrag: l.auftrag } : { ok: false, text: fehlerWort(l.fehler) };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, adresse]);

  const auftrag: Gelesen | null = lesung.ok && lesung.art === 'auftrag' ? lesung.auftrag : null;

  // Gepruefte Sperren gleich ins Tauschbuch: So geht Einloesen und
  // Zurueckholen auch, wenn die Seite spaeter nicht erreichbar ist.
  useEffect(() => {
    if (!auftrag) return;
    const jetzt = Math.floor(Date.now() / 1000);
    if (auftrag.art === 'sperren') buch.aendern(b => buch.merkeSperre(b, auftrag.sperre, 'verkaeufer', null, jetzt, auftrag.gegen, auftrag.gegenMenge));
    if (auftrag.art === 'einloesen') buch.aendern(b => buch.merkeSperre(b, auftrag.sperre, 'kaeufer', auftrag.n, jetzt));
    if (auftrag.art === 'zurueck') buch.aendern(b => buch.merkeSperre(b, auftrag.sperre, 'verkaeufer', null, jetzt));
  }, [auftrag]);

  // Was der Knoten weiss: Hoehe, Marktlage, Skriptkonto.
  const [vorb, setVorb] = useState<Vorbereitung | null>(null);
  const [runde, setRunde] = useState(0);
  useEffect(() => {
    if (!auftrag || auftrag.art === 'hash') return;
    let lebt = true;
    setVorb({ stand: 'laeuft' });
    (async () => {
      const markt = await marktHolen();
      const hoehe = markt?.hoehe;
      if (!markt || typeof hoehe !== 'number' || hoehe < 1) throw new NetzFehler('knoten');
      const spitze = hoehe - 1;
      if (auftrag.art === 'sperren') {
        const f = sperrenPruefen(auftrag, spitze);
        return f ? { stand: 'fehler', text: fehlerWort(f) } as Vorbereitung : { stand: 'sperren', spitze } as Vorbereitung;
      }
      const stand = sendeStand(markt, V6_HEIGHT);
      if (stand.unbekannt || stand.pause || stand.fassung !== 2) throw new NetzFehler('fassung');
      const konto = await skriptkontoHolen(auftrag.sperre.skriptAdresse);
      const g = (b: number) => gebuehrFuer(markt as Markt, b, MIN_FEE);
      const bau = auftrag.art === 'einloesen'
        ? mitGebuehr(g, f => einloesenBauen(auftrag, adresse, konto, spitze, f, buch.erwartetYsr(buch.laden(), auftrag.sperre.kennung)))
        : mitGebuehr(g, f => zurueckBauen(auftrag, adresse, konto, spitze, f));
      if (!bau.ok) return { stand: 'fehler', text: fehlerWort(bau.fehler) } as Vorbereitung;
      return { stand: 'ausgabe', spitze, konto, bau } as Vorbereitung;
    })()
      .then(v => { if (lebt) setVorb(v); })
      .catch(e => {
        if (!lebt) return;
        const c = e instanceof NetzFehler ? e.code : 'knoten';
        setVorb({ stand: 'fehler', text: c === 'fassung' ? t.otc.netz.fassung : t.otc.netz.knoten });
      });
    return () => { lebt = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auftrag, runde, adresse]);

  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const [ergebnis, setErgebnis] = useState<Ergebnis | null>(null);

  async function schluesselHolen() {
    const auf = await wallet.revealMnemonic(pin);
    if (!auf.ok || !auf.mnemonic) throw new Error(fehlerText(auf.reason ?? 'wrong_pin', t));
    const { keypairFromMnemonic, seedFromMnemonic } = await import('@/lib/core/wallet');
    return { kp: keypairFromMnemonic(auf.mnemonic), seed: () => seedFromMnemonic(auf.mnemonic!) };
  }

  async function bestaetigen() {
    setBusy(true); setFehler(null);
    try {
      const { kp, seed } = await schluesselHolen();
      if (kp.address !== adresse) throw new Error(t.otc.fehler.ADRESSE_FREMD);
      if (lesung.ok && lesung.art === 'login') {
        // Noch einmal pruefen: Die Zeit laeuft.
        const { nachricht } = vorbereiten(lesung.login.nachricht, adresse);
        const r = await sendeAnRuf(lesung.login.ruf, unterschreibe(nachricht, kp));
        if (!r.ok) throw new Error(t.otc.netz.rueckruf(r.text));
        setErgebnis({ art: 'login' });
      } else if (auftrag?.art === 'hash') {
        const e = hashUnterschreiben(code, seed(), kp, Date.now());
        if (!e.ok) throw new Error(fehlerWort(e.fehler));
        const r = await sendeAnRuf(e.auftrag.rueckruf, e.signiert);
        if (!r.ok) throw new Error(t.otc.netz.rueckruf(r.text));
        buch.aendern(b => buch.merkeHash(b, e.auftrag, Math.floor(Date.now() / 1000)));
        setErgebnis({ art: 'hash' });
      } else if (auftrag && (auftrag.art === 'einloesen' || auftrag.art === 'zurueck') && vorb?.stand === 'ausgabe') {
        let x: Uint8Array | null = null;
        if (auftrag.art === 'einloesen') {
          x = geheimnisFuer(auftrag, seed());
          if (!x) throw new Error(t.otc.fehler.GEHEIMNIS);
        }
        const fertig = unterschreiben(auftrag.sperre, vorb.bau, kp, x, vorb.spitze + 1);
        x?.fill(0);
        const { txid } = await einreichen(fertig.rohHex).catch(e => {
          if (e instanceof NetzFehler && e.code === 'abgelehnt') throw new Error(t.otc.netz.abgelehnt(e.message));
          throw new Error(t.otc.netz.knoten);
        });
        const id = txid || fertig.txidHex;
        buch.aendern(b => buch.setzeStand(b, auftrag.sperre.kennungHex,
          auftrag.art === 'einloesen' ? 'kaeufer' : 'verkaeufer', auftrag.art === 'einloesen' ? 'eingeloest' : 'zurueck', id));
        onGesendet();
        setErgebnis({ art: 'tx', txid: id });
      }
      haptik('erfolg');
    } catch (e) {
      haptik('fehler');
      setFehler(e instanceof NachrichtFehler ? t.otc.anmeldung.sonst : String((e as Error).message));
    } finally {
      setPin('');
      setBusy(false);
    }
  }

  const titel = lesung.ok && lesung.art === 'login' ? t.otc.art.login : auftrag ? t.otc.art[auftrag.art] : t.otc.titel;

  // ------------------------------------------------------------ fertig
  if (ergebnis) {
    return (
      <div className="flex min-h-[min(640px,calc(92dvh_-_64px))] flex-col">
        <div className="mt-8 flex flex-col">
          <h1 className="aussage zoom origin-left text-[42px]">{t.otc.fertig.titel}</h1>
          <p className="rise rise-1 mt-4 max-w-[330px] text-[16px] leading-[1.5] text-lese">
            {ergebnis.art === 'login' ? t.otc.fertig.login : ergebnis.art === 'hash' ? t.otc.fertig.hash : t.otc.fertig.tx}
          </p>
          {ergebnis.art === 'tx' && <p className="mt-3 break-all font-mono text-[12.5px] text-dim">{ergebnis.txid}</p>}
        </div>
        <div className="mt-auto flex flex-col gap-2.5 pt-6">
          <button type="button" onClick={onZurueck} className={KNOPF}>{t.otc.fertig.zurListe}</button>
        </div>
      </div>
    );
  }

  // ----------------------------------------------------------- abgelehnt
  if (!lesung.ok) {
    return (
      <div className="flex flex-col">
        <WKopf titel={t.otc.titel} onZurueck={onZurueck} />
        <div className="mt-4"><Notice tone="risk">{lesung.text}</Notice></div>
      </div>
    );
  }

  // Inhalt je Auftrag. Alles, was angezeigt wird, stammt aus dem GEPRUEFTEN Auftrag.
  let inhalt: React.ReactNode = null;
  let bereit = false;
  if (lesung.art === 'login') {
    const a = lesung.login.anmeldung;
    inhalt = (<>
      <p className="text-[15px] leading-[1.5] text-lese">{t.otc.login.text(a.domain)}</p>
      <div className="mt-5 flex flex-col border-b border-line">
        <WertZeile label={t.otc.login.seite}><span className="font-mono text-[14px]">{a.domain}</span></WertZeile>
        <WertZeile label={t.otc.login.gueltig}>{zeit(a.expires, locale)}</WertZeile>
      </div>
    </>);
    bereit = true;
  } else if (auftrag?.art === 'hash') {
    inhalt = (<>
      <p className="text-[15px] leading-[1.5] text-lese">{t.otc.hash.text}</p>
      <div className="mt-5 flex flex-col border-b border-line">
        <WertZeile label={t.otc.hash.bekommst} stark>{genau(auftrag.ysr)} {symbol}</WertZeile>
        <WertZeile label={t.otc.hash.zahlst}>{auftrag.gegenMenge} {auftrag.gegen}</WertZeile>
        <WertZeile label={t.otc.hash.gueltig}>{zeit(auftrag.ablaufText, locale)}</WertZeile>
      </div>
    </>);
    bereit = true;
  } else if (auftrag?.art === 'sperren') {
    inhalt = (<>
      <p className="text-[15px] leading-[1.5] text-lese">{t.otc.sperren.text}</p>
      <div className="mt-5 flex flex-col">
        <WertZeile label={t.otc.sperren.betrag} stark>{genau(auftrag.sperre.ysr)} {symbol}</WertZeile>
        <WertZeile label={t.otc.sperren.gegen}>{auftrag.gegenMenge} {auftrag.gegen}</WertZeile>
        <div className="border-t border-line py-[14px]"><AdresseVierer adresse={auftrag.sperre.skriptAdresse} /></div>
      </div>
      <p className="mt-1 border-t border-line pt-3 text-[13.5px] leading-[1.45] text-dim">{t.otc.sperren.zurueckAb(auftrag.sperre.teile.frist)}</p>
    </>);
  } else if (auftrag && (auftrag.art === 'einloesen' || auftrag.art === 'zurueck')) {
    const a = auftrag;
    inhalt = (<>
      <p className="text-[15px] leading-[1.5] text-lese">{a.art === 'einloesen' ? t.otc.einloesen.text : t.otc.zurueck.text}</p>
      {vorb?.stand === 'ausgabe' && (
        <div className="mt-5 flex flex-col border-b border-line">
          <WertZeile label={t.otc.einloesen.erhaeltst} stark>{genau(vorb.bau.entwurf.amount)} {symbol}</WertZeile>
          <WertZeile label={t.otc.einloesen.gebuehr}><span className="font-mono text-[14px]">{betragGenau(vorb.bau.entwurf.fee, locale, decimals, 4)} {symbol}</span></WertZeile>
          {a.art === 'einloesen' && (<>
            <WertZeile label={t.otc.einloesen.bestaetigt}>{bestaetigungen(vorb.konto, vorb.spitze)} / {a.n.toString()}</WertZeile>
            <WertZeile label={t.otc.einloesen.bis}>#{a.sperre.teile.einloeseSchluss}</WertZeile>
          </>)}
        </div>
      )}
      {a.art === 'einloesen' && vorb?.stand === 'ausgabe' && (
        <p className="mt-3 text-[13px] leading-[1.45] text-dim">{t.otc.einloesen.bald}</p>
      )}
    </>);
    bereit = vorb?.stand === 'ausgabe';
  }

  return (
    <div className="flex min-h-[min(640px,calc(92dvh_-_64px))] flex-col">
      <WKopf titel={titel} onZurueck={onZurueck} />
      <section className="rise mt-2 flex flex-col">{inhalt}</section>

      {vorb?.stand === 'laeuft' && <p className="mt-4 text-[14px] text-dim">{t.otc.pruefen}</p>}
      {vorb?.stand === 'fehler' && (
        <div className="mt-4 flex flex-col gap-2">
          <Notice tone="risk">{vorb.text}</Notice>
          <button type="button" onClick={() => setRunde(r => r + 1)} className={UMRISS}>{t.otc.erneut}</button>
        </div>
      )}

      {auftrag?.art === 'sperren' ? (
        vorb?.stand === 'sperren' && (
          <div className="mt-auto pt-6">
            <button type="button" className={KNOPF}
                    onClick={() => onSperren({ adresse: auftrag.sperre.skriptAdresse, betrag: auftrag.sperre.ysr, kennung: auftrag.sperre.kennungHex })}>
              {t.otc.sperren.weiter}
            </button>
          </div>
        )
      ) : bereit && (
        <form className="mt-auto flex flex-col pt-6" onSubmit={e => { e.preventDefault(); if (pin.length === 6 && !busy) bestaetigen(); }}>
          <label htmlFor="otcpin" className="mb-2 block text-[13.5px] font-medium text-dim">{t.otc.pin}</label>
          <input
            id="otcpin" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} autoFocus
            onChange={e => { setPin(e.target.value.replace(/\D/g, '')); setFehler(null); }}
            className="tnum feld h-14 w-full bg-transparent px-4 text-center font-mono text-[22px] tracking-[0.45em] text-text outline-none"
          />
          {fehler && <div className="mt-3"><Notice tone="risk">{fehler}</Notice></div>}
          <button type="submit" disabled={pin.length !== 6 || busy} className={`${KNOPF} mt-4`}>
            {busy ? t.otc.signiert : t.otc.jetzt}
          </button>
        </form>
      )}
    </div>
  );
}

/** 2026-11-22T12:10:00Z -> Ortszeit, kurz. */
function zeit(iso: string, locale: string): string {
  const d = new Date(iso);
  return Number.isFinite(d.getTime())
    ? new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }).format(d)
    : iso;
}
