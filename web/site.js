'use strict';
// Fills in the version and the GitHub links (from package.json, see scripts/build-site.js).
(function () {
  const info = window.SITE_INFO || {};
  for (const el of document.querySelectorAll('.version')) el.textContent = info.version ? `v${info.version}` : '';
  if (info.repo && /^https:\/\/github\.com\//.test(info.repo)) {
    for (const a of document.querySelectorAll('.repo-link')) { a.href = info.repo; a.hidden = false; }
    for (const el of document.querySelectorAll('.repo-link-wrap')) el.hidden = false;
    for (const a of document.querySelectorAll('.download-link')) { a.href = `${info.repo}/releases/latest`; a.hidden = false; }
  }
})();

// The sticky top bar's height, as --top-h on <html>: the menu's jumps (#demo, #features, #role) stop
// just below the bar, also when it wraps to more lines on a narrow phone (site.css, scroll-padding-top).
(function () {
  const bar = document.querySelector('header.top');
  if (!bar) return;
  const set = () => document.documentElement.style.setProperty('--top-h', `${Math.ceil(bar.getBoundingClientRect().height)}px`);
  set();
  if ('ResizeObserver' in window) new ResizeObserver(set).observe(bar);
  else window.addEventListener('resize', set);
})();

// The dark/light theme button: switches the theme and saves the choice in this browser
// (theme-init.js applies it on the next visit). With nothing saved, the system setting decides.
(function () {
  const btn = document.getElementById('themeToggle');
  if (!btn) return;
  const root = document.documentElement;
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
  const isDark = () => (root.getAttribute('data-theme') || (systemDark.matches ? 'dark' : 'light')) === 'dark';
  const sync = () => btn.setAttribute('aria-pressed', String(isDark()));
  sync();
  btn.addEventListener('click', () => {
    const next = isDark() ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    try {
      localStorage.setItem('db-theme', next);
    } catch {
      // Not saved (storage blocked): the choice lasts for this visit.
    }
    sync();
  });
  // Nothing saved and the system switches while the page is open: keep the button's state right.
  systemDark.addEventListener('change', sync);
})();

// "Back to top": shown only on a page at least two screens tall, after half a screen of scrolling
// (at the top, or on a short page, it would only be in the way). Checked again on scroll, resize and
// any change in the page's height (the pictures load lazily). A click scrolls up (instantly with
// reduced motion) and puts keyboard focus on the brand link, at the top.
(function () {
  const btn = document.getElementById('toTop');
  if (!btn) return;
  const shouldShow = (y, vh, ph) => ph >= vh * 2 && y >= vh / 2;
  let queued = false;
  const update = () => {
    queued = false;
    btn.classList.toggle('is-shown', shouldShow(window.scrollY, window.innerHeight, document.documentElement.scrollHeight));
  };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('resize', queue);
  if ('ResizeObserver' in window) new ResizeObserver(queue).observe(document.body);
  btn.addEventListener('click', () => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    const first = document.querySelector('.brand');
    if (first) first.focus({ preventScroll: true });
  });
  update();
})();

// Pictures open large: each screenshot (the one at the top and the one in each feature) gets a
// magnifier button in its corner, and the picture itself can be clicked too. It opens in a <dialog>
// over a dark backdrop, with its description and a link to the full-size file. Esc, the close button
// or a click beside the picture closes it, and focus goes back to the button. The light and dark
// versions of a picture share one button: it opens the one shown.
(function () {
  const groups = new Map();
  for (const img of document.querySelectorAll('.hero-img, .feature img')) {
    if (!groups.has(img.parentElement)) groups.set(img.parentElement, []);
    groups.get(img.parentElement).push(img);
  }
  if (!groups.size || typeof HTMLDialogElement !== 'function') return;

  const make = (tag, cls, attrs = {}) => {
    const el = document.createElement(tag);
    el.className = cls;
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  };
  const dialog = make('dialog', 'zoom-dialog', { 'aria-label': 'Enlarged picture' });
  const closeBtn = make('button', 'zoom-close', { type: 'button', 'aria-label': 'Close' });
  closeBtn.textContent = '×';
  const big = make('img', 'zoom-img', { alt: '' });   // its src is set each time it opens; the caption describes it
  const caption = make('p', 'zoom-caption');
  const full = make('a', 'zoom-full', { target: '_blank', rel: 'noopener' });
  full.textContent = 'Open full size';
  dialog.append(closeBtn, big, caption, full);
  document.body.append(dialog);
  let opener = null;

  // As large as the window allows, but at most twice the file's own size, so a picture is never
  // shown smaller than on the page and never blown up until it blurs.
  const fit = () => {
    const nw = big.naturalWidth, nh = big.naturalHeight;
    if (!nw || !nh) return;
    const scale = Math.min(Math.min(window.innerWidth * 0.96, 1800) / nw, (window.innerHeight - 170) / nh, 2);
    big.style.width = `${Math.round(nw * scale)}px`;
  };
  big.addEventListener('load', fit);
  window.addEventListener('resize', () => { if (dialog.open) fit(); });

  const open = (imgs, btn) => {
    const shown = imgs.find((im) => im.getClientRects().length > 0) || imgs[0];
    const src = shown.currentSrc || shown.src;
    caption.textContent = shown.alt;
    big.style.width = '';
    big.src = src;
    full.href = src;
    if (big.complete) fit();
    opener = btn;
    document.documentElement.classList.add('zoom-open');
    dialog.showModal();
  };
  const close = () => { if (dialog.open) dialog.close(); };
  dialog.addEventListener('close', () => {
    document.documentElement.classList.remove('zoom-open');
    if (opener) opener.focus({ preventScroll: true });
  });
  closeBtn.addEventListener('click', close);
  // A click on the backdrop or beside the picture closes; on the picture, its text or its link it doesn't.
  dialog.addEventListener('click', (e) => { if (![big, caption, full].includes(e.target)) close(); });

  const NS = 'http://www.w3.org/2000/svg';
  for (const imgs of groups.values()) {
    const wrap = make('span', 'zoom-wrap');
    imgs[0].before(wrap);
    wrap.append(...imgs);
    const btn = make('button', 'zoom-btn', { type: 'button', 'aria-label': 'Enlarge picture' });
    const svg = document.createElementNS(NS, 'svg');
    for (const [k, v] of [['viewBox', '0 0 24 24'], ['fill', 'none'], ['stroke', 'currentColor'], ['stroke-width', '2'],
      ['stroke-linecap', 'round'], ['stroke-linejoin', 'round'], ['aria-hidden', 'true']]) svg.setAttribute(k, v);
    const lens = document.createElementNS(NS, 'circle');
    for (const [k, v] of [['cx', '11'], ['cy', '11'], ['r', '7']]) lens.setAttribute(k, v);
    const marks = document.createElementNS(NS, 'path');
    marks.setAttribute('d', 'M21 21l-4.35-4.35M11 8v6M8 11h6');
    svg.append(lens, marks);
    btn.append(svg);
    wrap.append(btn);
    btn.addEventListener('click', () => open(imgs, btn));
    for (const im of imgs) im.addEventListener('click', () => open(imgs, btn));
  }
})();
