/*
 * Seite /listings: das Formular "Work with YSKAR".
 *
 * Erst die Rolle (Listing, Supporter, Promoter), dann erscheinen die Felder, die zu ihr gehören. Geprüft wird beim
 * Absenden und danach bei jeder Änderung eines markierten Felds. Gesendet wird an die eigene Adresse SEND_URL; dort
 * entsteht die E-Mail an das Projekt. Auf der Seite selbst erscheint dadurch nichts.
 *
 * Schutz vor Automaten ohne fremden Dienst: ein Feld, das Menschen nicht sehen (bleibt leer), und die Zeit zwischen
 * dem Öffnen des Formulars und dem Absenden. Beides prüft der Server noch einmal.
 */
var Listings = (function () {
  'use strict';
  var SEND_URL = '/api/contact', MIN_MS = 4000;
  var form, rest, top, done, btn, roles, opened = 0, tried = false, busy = false;

  function role() { var r = form.querySelector('input[name="role"]:checked'); return r ? r.value : ''; }
  function val(name) {
    var e = form.elements[name];
    if (!e) return '';
    if (e.type === 'checkbox') return e.checked ? 'yes' : '';
    if (e.length && !e.tagName) { for (var i = 0; i < e.length; i++) if (e[i].checked) return e[i].value; return ''; }
    return String(e.value || '').trim();
  }
  /** Ein Feld zählt nur, wenn es zu sehen ist: Teil der gewählten Rolle, und "Preis" nur bei "bezahlt". */
  function active(box) {
    for (var n = box; n && n !== form; n = n.parentNode) if (n.hidden) return false;
    return true;
  }
  function showParts() {
    var r = role();
    roles.classList.toggle('has-pick', !!r);
    U.$$('.wf__role', roles).forEach(function (l) { l.classList.toggle('is-on', l.querySelector('input').checked); });
    U.$$('[data-part]', form).forEach(function (p) { p.hidden = p.getAttribute('data-part') !== r; });
    U.$$('[data-when]', form).forEach(function (f) {
      var w = f.getAttribute('data-when').split('=');
      f.hidden = val(w[0]) !== w[1];
    });
    if (r && rest.hidden) { rest.hidden = false; rest.classList.add('is-in'); opened = Date.now(); }
  }
  function problem(box) {
    var name = box.getAttribute('data-field'), v = val(name), input = box.querySelector('input,textarea,select');
    if (name === 'role') return v ? '' : 'form.err.role';
    if (!input) return '';
    var need = input.hasAttribute('data-req');
    if (!v) return !need ? '' : input.type === 'checkbox' ? 'form.err.check' : (input.type === 'radio' || input.tagName === 'SELECT') ? 'form.err.choose' : 'form.err.req';
    if (input.hasAttribute('data-mail') && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return 'form.err.mail';
    if (input.hasAttribute('data-url') && !/^https?:\/\/[^\s.]+\.[^\s]{2,}$/i.test(v)) return 'form.err.url';
    return '';
  }
  function mark(box, key) {
    var err = box.querySelector('[data-err]'), input = box.querySelector('input,textarea,select');
    box.classList.toggle('is-bad', !!key);
    if (input) { if (key) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid'); }
    if (err) { err.hidden = !key; err.textContent = key ? t(key) : ''; }
  }
  function check() {
    var first = null;
    U.$$('[data-field]', form).forEach(function (box) {
      var key = active(box) ? problem(box) : '';
      mark(box, key);
      if (key && !first) first = box;
    });
    top.hidden = !first;
    top.textContent = first ? t('form.err.top') : '';
    return first;
  }
  /**
   * Nach dem ersten Absenden: das eben geänderte Feld neu prüfen, Meldungen an nicht mehr sichtbaren Feldern entfernen.
   * Die Sammelmeldung über dem Knopf verschwindet schon beim Tippen, nicht erst beim Verlassen des Felds: Sonst rückt der
   * Knopf genau in dem Moment nach oben, in dem jemand auf ihn drückt, und der Klick geht daneben.
   */
  function recheck(target) {
    if (!tried) return;
    var box = target.closest ? target.closest('[data-field]') : null;
    if (box && active(box)) mark(box, problem(box));
    U.$$('.is-bad', form).forEach(function (b) { if (!active(b)) mark(b, ''); });
    var any = !!form.querySelector('.is-bad');
    top.hidden = !any; top.textContent = any ? t('form.err.top') : '';
  }
  /** Was der Server bekommt: nur die Felder der gewählten Rolle. */
  function collect() {
    var d = { role: role(), lang: document.documentElement.lang || 'en', page: location.pathname, ms: Date.now() - opened, fax: val('fax') };
    U.$$('[data-field]', form).forEach(function (box) {
      var n = box.getAttribute('data-field');
      if (n !== 'role' && active(box)) d[n] = val(n);
    });
    return d;
  }
  function send(data) {
    return fetch(SEND_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
      .then(function (r) { if (!r.ok) { var e = new Error('HTTP ' + r.status); e.status = r.status; throw e; } });
  }
  function submit(e) {
    e.preventDefault();
    if (busy) return;
    tried = true;
    var bad = check();
    if (bad) { var f = bad.querySelector('input,textarea,select'); if (f) f.focus(); return; }
    var data = collect();
    busy = true; btn.disabled = true; btn.textContent = t('form.sending');
    var wait = Math.max(0, MIN_MS - data.ms);                        // zu schnell für einen Menschen: kurz warten statt abweisen
    setTimeout(function () {
      data.ms = Date.now() - opened;
      send(data).then(function () {
        form.hidden = true; done.hidden = false; done.classList.add('is-in'); done.focus({ preventScroll: true });
        done.scrollIntoView({ block: 'start', behavior: 'smooth' });
      }).catch(function (e) {
        top.hidden = false; top.textContent = t(e && e.status === 429 ? 'form.err.rate' : 'form.err.send');
      }).then(function () { busy = false; btn.disabled = false; btn.textContent = t('form.send'); });
    }, wait);
  }
  function again() {
    form.reset(); tried = false;
    U.$$('[data-field]', form).forEach(function (box) { mark(box, ''); });
    top.hidden = true; rest.hidden = true; rest.classList.remove('is-in'); done.hidden = true; done.classList.remove('is-in'); form.hidden = false;
    showParts();
    var first = form.querySelector('input[name="role"]'); if (first) first.focus();
  }
  function pick(r) {
    var input = form.querySelector('input[name="role"][value="' + r + '"]');
    if (!input) return;
    if (done && !done.hidden) again();
    input.checked = true; showParts();
  }
  function init() {
    form = document.getElementById('wf-form');
    if (!form) return;
    rest = document.getElementById('wf-rest'); top = document.getElementById('wf-top'); done = document.getElementById('wf-done');
    btn = document.getElementById('wf-send'); roles = form.querySelector('.wf__roles');
    form.addEventListener('change', function (e) { showParts(); recheck(e.target); });
    form.addEventListener('input', function (e) { recheck(e.target); });
    form.addEventListener('submit', submit);
    document.getElementById('wf-again').addEventListener('click', again);
    U.$$('[data-role-pick]').forEach(function (a) { a.addEventListener('click', function () { pick(a.getAttribute('data-role-pick')); }); });
    U.on('lang', function () { U.$$('.is-bad', form).forEach(function (b) { mark(b, problem(b)); }); if (!top.hidden) top.textContent = t('form.err.top'); if (!busy) btn.textContent = t('form.send'); });
    showParts();
  }
  return { init: init, pick: pick };
})();
