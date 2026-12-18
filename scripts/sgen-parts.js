/* sgen-parts.js - opens and closes the standard's parts: phone menu, age gate, popups and header dropdowns.
 *
 * It works on the standard's names alone, and does nothing on a page without them. A design with a script of its own
 * says what it needs to SGENParts.start({...}) (see designs/<name>/add.js); without that it starts by itself.
 * Nothing is fetched, sent or reported. */
(function () {
  'use strict';
  var doc = document, root = doc.documentElement;
  var STOPS = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])';
  var how = { lock: 'sgs-lock', openClass: '', exit: {}, still: function () { return matchMedia('(prefers-reduced-motion: reduce)').matches; }, stack: [], changed: function () {}, gate: {} };
  var locks = 0, pad = '', popups = {}, started = false;

  function all(sel, at) { return Array.prototype.slice.call((at || doc).querySelectorAll(sel)); }
  function shown(el) { return el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'; }
  function stops(at) { return all(STOPS, at).filter(function (el) { return !el.closest('[hidden],[inert]') && shown(el); }); }
  function focus(el) { try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); } }
  function lock(on) {
    if (on) {
      if (locks++) return;
      var gap = innerWidth - root.clientWidth;
      pad = doc.body.style.paddingRight;
      root.classList.add(how.lock);
      if (gap > 0) doc.body.style.paddingRight = gap + 'px';
    } else if (--locks <= 0) { locks = 0; root.classList.remove(how.lock); doc.body.style.paddingRight = pad; }
  }

  /* one window over the page: the rest of the page is out of reach while it is open, and gets the keyboard back after */
  function windowOf(box, kind, strict) {
    var opener = null, asleep = [], timer = 0;
    var w = { box: box, kind: kind, isOpen: false, open: open, close: close, beforeOpen: null };
    function state(v) { all('[data-state]', box).forEach(function (el) { el.setAttribute('data-state', v); }); }
    function key(e) {
      if (how.stack[how.stack.length - 1] !== w) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (!strict) close(); return; }
      if (e.key !== 'Tab') return;
      var list = stops(box), at = doc.activeElement;
      if (!list.length) { e.preventDefault(); return; }
      if (e.shiftKey && (at === list[0] || !box.contains(at))) { e.preventDefault(); list[list.length - 1].focus(); }
      else if (!e.shiftKey && (at === list[list.length - 1] || !box.contains(at))) { e.preventDefault(); list[0].focus(); }
    }
    function open(from, first) {
      if (w.isOpen) return w;
      w.isOpen = true; clearTimeout(timer);
      opener = from || doc.activeElement;
      if (w.beforeOpen) w.beforeOpen();
      Array.prototype.forEach.call(doc.body.children, function (el) {
        if (el === box || el.tagName === 'SCRIPT' || el.tagName === 'TEMPLATE' || el.inert) return;
        el.inert = true; asleep.push(el);
      });
      lock(true);
      box.hidden = false; state('open');
      box.getBoundingClientRect();
      if (how.openClass) box.classList.add(how.openClass);
      how.stack.push(w);
      doc.addEventListener('keydown', key, true);
      var to = first || stops(box)[0];
      if (to) focus(to);
      if (opener && opener.hasAttribute && opener.hasAttribute('aria-expanded')) { opener.setAttribute('aria-expanded', 'true'); if (opener.hasAttribute('data-state')) opener.setAttribute('data-state', 'open'); }
      how.changed(true, w);
      return w;
    }
    function close(quiet) {
      if (!w.isOpen) return;
      w.isOpen = false;
      doc.removeEventListener('keydown', key, true);
      how.stack.splice(how.stack.indexOf(w), 1);
      state('closed');
      if (how.openClass) box.classList.remove(how.openClass);
      asleep.forEach(function (el) { el.inert = false; }); asleep = [];
      lock(false);
      timer = setTimeout(function () { box.hidden = true; }, how.still() ? 0 : how.exit[kind] || 0);
      if (opener && opener.hasAttribute && opener.hasAttribute('aria-expanded')) { opener.setAttribute('aria-expanded', 'false'); if (opener.hasAttribute('data-state')) opener.setAttribute('data-state', 'closed'); }
      if (quiet !== true && opener && opener.focus && doc.contains(opener)) focus(opener);
      how.changed(how.stack.length > 0, w);
    }
    all('[data-part-cover]', box).forEach(function (el) { el.addEventListener('click', function () { if (!strict) close(); }); });
    all('[data-' + kind + '-close]', box).forEach(function (el) { el.addEventListener('click', function () { close(); }); });
    return w;
  }

  function phoneMenu() {
    var box = doc.querySelector('[data-drawer]'), button = doc.querySelector('[data-drawer-open]');
    if (!box || !button) return;
    var w = windowOf(box, 'drawer');
    button.addEventListener('click', function () { w.open(button); });
    all('a[href]', box).forEach(function (a) {
      a.addEventListener('click', function (e) {
        var here = a.origin === location.origin && a.pathname === location.pathname && a.hash;
        var to = here && doc.getElementById(decodeURIComponent(a.hash.slice(1)));
        if (here) e.preventDefault();
        w.close();
        if (to) setTimeout(function () { to.scrollIntoView({ behavior: how.still() ? 'auto' : 'smooth', block: 'start' }); }, 10);
      });
    });
    addEventListener('resize', function () { if (w.isOpen && !shown(button)) w.close(true); });
  }

  /* after "yes" the keyboard starts at the page's own content, not at the top of the browser */
  function toContent() {
    var m = doc.querySelector('main');
    if (!m) return;
    if (!m.hasAttribute('tabindex')) m.setAttribute('tabindex', '-1');
    m.style.outline = 'none';
    focus(m);
  }

  function ageGate() {
    var box = doc.querySelector('[data-gate]');
    if (!box) return;
    var g = how.gate, KEY = 'sgen-age-ok';
    var passed = g.passed || function () { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } };
    var remember = g.remember || function () { try { localStorage.setItem(KEY, '1'); } catch (e) { /* asked again next time */ } };
    if (passed()) return;
    var w = windowOf(box, 'gate', true), ask = box.querySelector('[data-gate-ask]'), denied = box.querySelector('[data-gate-denied]');
    all('[data-gate-yes]', box).forEach(function (b) { b.addEventListener('click', function () { remember(); w.close(); toContent(); if (g.after) g.after(); }); });
    all('[data-gate-no]', box).forEach(function (b) {
      var away = b.getAttribute('data-gate-no');           // an address: this "no" leaves the site
      b.addEventListener('click', function () { if (away) { location.href = away; return; } if (!denied) return; ask.hidden = true; denied.hidden = false; focus(denied); });
    });
    w.open(null, box.querySelector('[data-gate-yes]'));
  }

  function allPopups() {
    all('[data-popup]').forEach(function (box) { popups[box.getAttribute('data-popup')] = windowOf(box, 'popup'); });
    doc.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-popup-open]');
      var w = b && popups[b.getAttribute('data-popup-open')];
      if (w) { e.preventDefault(); w.open(b); }
    });
  }

  function dropdowns() {
    all('[data-nav-item]').forEach(function (item) {
      var button = item.querySelector('[data-mega-toggle]'), list = item.querySelector('[data-mega]'), timer = 0, finger = false;
      if (!button || !list) return;
      function set(on) { clearTimeout(timer); item.classList.toggle('is-open', on); if (on) item.classList.remove('is-shut'); button.setAttribute('aria-expanded', on ? 'true' : 'false'); }
      function shut() { set(false); item.classList.add('is-shut'); }
      item.addEventListener('mouseenter', function () { clearTimeout(timer); item.classList.remove('is-shut'); button.setAttribute('aria-expanded', 'true'); });
      item.addEventListener('mouseleave', function () { timer = setTimeout(function () { set(false); }, 120); });
      button.addEventListener('click', function (e) {
        // a pointer resting on the item has opened it already, so its click shuts it; a finger has not
        var on = finger ? !item.classList.contains('is-open') : !shown(list);
        if (on) set(true); else shut();
        if (on && e.detail === 0) { var first = list.querySelector('a[href]'); if (first) first.focus(); }
      });
      item.addEventListener('focusout', function (e) { if (e.relatedTarget && !item.contains(e.relatedTarget)) shut(); });
      doc.addEventListener('pointerdown', function (e) { finger = e.pointerType === 'touch'; if (!item.contains(e.target)) shut(); }, true);
      doc.addEventListener('keydown', function (e) { if (e.key === 'Escape' && shown(list)) { e.preventDefault(); shut(); button.focus(); } }, true);
    });
  }

  window.SGENParts = {
    start: function (o) {
      if (started) return;
      started = true;
      for (var k in o || {}) how[k] = o[k];
      phoneMenu(); dropdowns(); allPopups(); ageGate();
    },
    popup: function (name) { return popups[name] || null; }
  };
  setTimeout(function () { window.SGENParts.start(); }, 0);
}());

/* Medleaf v3: ties the standard's parts to the design's own script (window.ML), which stays as it is. */
(function (P, ML) {
  'use strict';
  if (!P || !ML) return;
  var doc = document, yes = false, stored = ML.ageOk;
  function tell(name, detail) { doc.dispatchEvent(new CustomEvent(name, { detail: detail })); }
  // the hero film waits for this answer. A page with no gate of its own has nothing to wait for
  ML.ageOk = function () { return yes || !doc.querySelector('[data-gate]') || stored(); };

  P.start({
    lock: 'ml-scroll-lock', openClass: 'ml-open', exit: { drawer: 300, gate: 200, popup: 200 }, still: ML.reduced, stack: ML.modals,
    changed: function (open) { tell('ml:modal', { open: open }); },
    gate: {
      passed: function () { return stored(); },
      remember: function () { yes = true; ML.store.set('medleaf-ui', { state: { ageVerified: true, showAgeGate: false }, version: 0 }); },
      after: function () { tell('ml:age', { verified: true }); }
    }
  });

  // the waitlist: the design's script opens it by name from the city cards, and may pass the city
  var list = P.popup('waitlist');
  if (list) {
    var form = list.box.querySelector('form'), says = list.box.querySelector('[data-ml-form-error]'), place = list.box.querySelector('[data-ml-location]');
    list.beforeOpen = function () { form.reset(); form.hidden = false; says.hidden = true; list.box.querySelector('[data-ml-form-success]').hidden = true; };
    form.addEventListener('submit', function (e) {   // a preview never sends anything
      e.preventDefault(); says.hidden = true;
      if (form.reportValidity()) { says.textContent = 'Preview only: not sent'; says.hidden = false; }
    });
  }
  ML.openWaitlist = function (opener, city) {
    if (!list) return null;
    list.open(opener);
    if (city) Array.prototype.forEach.call(place.options, function (o) { if (o.value && o.value.toLowerCase() === String(city).toLowerCase()) place.value = o.value; });
    return list;
  };

  // today's deal. All seven cards stand in the page; the design's script looks at the first one, so today's goes there.
  // Its own swap needs hidden templates and finds none: the one it makes for the card it met is taken away again
  var deals = doc.querySelector('[data-ml-today]');
  if (deals) {
    Array.prototype.forEach.call(doc.querySelectorAll('template[data-ml-deal]'), function (t) { t.remove(); });
    var turn = function () {
      var day = ML.pt().weekday, now = null;
      Array.prototype.forEach.call(deals.querySelectorAll('[data-ml-deal-card]'), function (card) {
        var on = card.getAttribute('data-ml-deal-card') === day;
        card.hidden = !on;
        if (on) now = card;
      });
      if (now && now !== deals.querySelector('[data-ml-deal-card]')) now.parentNode.insertBefore(now, deals.querySelector('[data-ml-deal-card]'));
      if (now && deals.getAttribute('data-ml-today') !== day) { deals.setAttribute('data-ml-today', day); tell('ml:dealchange', { day: day, card: now }); }
      setTimeout(turn, Math.max(500, ML.ptEndOfDay() - Date.now() + 500));   // before the design's own timer, which then has nothing to do
    };
    turn();
  }

  // the hero film: wide screens only, once the page has loaded, the visitor is in and nobody asked for less motion; it
  // stops off the screen. The same rules as the design's own, which took the film out of a hidden template
  var film = doc.querySelector('video[data-film]');
  if (film && 'IntersectionObserver' in window) {
    var band = film.closest('section'), still = doc.querySelector('[data-film-still]');
    var seen = false, loaded = doc.readyState === 'complete', broken = false, on = false, wait = 0, idle = 0;
    var wide = window.matchMedia ? matchMedia('(min-width: 768px)') : null;
    var mark = doc.createElement('template');           // the design's pause button is made only where it finds this
    mark.setAttribute('data-ml-hero-video', ''); band.appendChild(mark);
    var may = function () { return !ML.reduced() && ML.ageOk() && (!wide || wide.matches); };
    var picture = function (show) { still.classList.toggle('opacity-100', show); still.classList.toggle('opacity-0', !show); };
    var tellFilm = function (v) { if ((ML.heroVideo || null) === v) return; ML.heroVideo = v; tell('ml:herovideo', { video: v }); };
    var stop = function () {
      if (wait) { clearTimeout(wait); wait = 0; }
      if (idle) { cancelIdleCallback(idle); idle = 0; }
      if (!on) return;
      on = false; film.pause(); film.removeAttribute('src'); film.load(); film.style.opacity = '0'; film.hidden = true;
      picture(true); tellFilm(null);
    };
    var play = function () {
      var p = film.play();
      if (p && p.catch) p.catch(function (e) { if (!(e && e.name === 'AbortError') && on) { broken = true; stop(); } });
    };
    var start = function () {
      if (on || broken || !may()) return;
      on = true; film.hidden = false; film.muted = true; film.defaultMuted = true; film.loop = true;
      film.src = film.getAttribute('data-src'); film.preload = 'auto'; film.load();
      if (ML.heroVideoPaused) tellFilm(film);
    };
    var check = function () {
      if (!may()) { stop(); return; }
      if (!on && !wait && !idle && !broken && seen && loaded) wait = setTimeout(function () {
        wait = 0;
        if (window.requestIdleCallback) idle = requestIdleCallback(function () { idle = 0; start(); }, { timeout: 2000 }); else start();
      }, 300);
      if (on) { if (!seen) { if (!film.paused) film.pause(); } else if (film.paused && !ML.heroVideoPaused && film.readyState >= 2) play(); }
    };
    film.addEventListener('canplay', function () { if (on) { picture(false); film.style.opacity = '1'; tellFilm(film); } });
    film.addEventListener('loadeddata', function () { if (on && !ML.heroVideoPaused && seen) play(); });
    film.addEventListener('playing', function () { if (on && !seen) film.pause(); });
    film.addEventListener('error', function () { if (on) { broken = true; stop(); } }, true);
    new IntersectionObserver(function (l) { seen = l[l.length - 1].isIntersecting; check(); }, { rootMargin: '50px' }).observe(band);
    doc.addEventListener('ml:rm', check); doc.addEventListener('ml:age', check);
    if (wide) { if (wide.addEventListener) wide.addEventListener('change', check); else if (wide.addListener) wide.addListener(check); }
    if (!loaded) addEventListener('load', function () { loaded = true; check(); });
  }

  // the round text-message button, shown once the page is scrolled. The design's script moves it out of the way
  var sms = doc.querySelector('[data-ml-sms]');
  if (sms) {
    var a = sms.querySelector('a'), was = null;
    var look = function () {
      var on = (scrollY || doc.documentElement.scrollTop) > 50;
      if (on === was) return;
      was = on; sms.classList.toggle('ml-sms-in', on);
      if (on && !sms.matches('.ml-sms-docked,.ml-sms-aside')) { a.removeAttribute('tabindex'); a.removeAttribute('aria-hidden'); }
      else { a.setAttribute('tabindex', '-1'); a.setAttribute('aria-hidden', 'true'); }
    };
    addEventListener('scroll', ML.raf(look), { passive: true }); look();
    ML.sms = sms;
  }
}(window.SGENParts, window.ML));
