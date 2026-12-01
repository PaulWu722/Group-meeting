// 首頁：本次聚會（信息 PDF／聖經進度 兩個分頁）＋ 往期信息
(() => {
  'use strict';
  const { $, $$, esc, fmtDate, today, bibleText, toast } = window.GM;
  const API = window.GM_API;
  const B = window.GM_BIBLE;
  const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38';

  let items = [];
  let current = null;
  let tab = 'pdf';
  window.GM_APP = { tab: () => tab };

  // ---------- 選出「本次聚會」：今天以後最近的一次；都過了就取最新的一次 ----------
  function pickDefault(list) {
    const t = today();
    const upcoming = list.filter((x) => x.meet_date >= t);
    return upcoming.length ? upcoming[upcoming.length - 1] : list[0];
  }

  const FX = window.GM_FX;

  // 載入失敗或還沒有資料：在第一屏顯示說明，不播開場
  function showMessage(title, html) {
    $('#hero-msg-title').textContent = title;
    $('#hero-msg-text').innerHTML = html;
    $('#hero-msg').hidden = false;
    FX.start(false);
  }

  async function load() {
    // 進度＝完成了幾件事（資料＋三種字重的字型）
    const fonts = document.fonts && document.fonts.load
      ? ['300', '400', '500'].map((w) => document.fonts.load(`${w} 1em "Geist"`).catch(() => {})) : [];
    const timeout = new Promise((r) => setTimeout(r, 4000)); // 字型太慢就不等了
    let listError = null;
    const list = API.list().then((r) => { items = r || []; }, (e) => { listError = e; });
    const tasks = [list, ...fonts.map((f) => Promise.race([f, timeout]))];
    let done = 0;
    tasks.forEach((t) => t.then(() => { done++; FX.progress(done / tasks.length); }));
    await Promise.all(tasks);

    if (listError) {
      showMessage('載入失敗', `${esc(listError.message || '連線發生問題')}<br><button type="button" class="link-btn" onclick="location.reload()">重新整理</button>`);
      return;
    }
    if (!items.length) {
      showMessage('還沒有任何信息', '到<a href="admin.html">管理頁面</a>編寫第一週的信息與讀經進度。');
      return;
    }
    let hash = '';
    try { hash = decodeURIComponent(location.hash.slice(1)); } catch { hash = ''; }
    const fromHash = items.find((x) => x.id === hash);
    select(fromHash || pickDefault(items), false);
    FX.start(true);
  }

  // 卡片上的讀經範圍：「可 6」「可 4–5 · 詩 23」
  function cardReading(item) {
    const segs = (item.bible || []).map(B.normalize).filter(Boolean);
    if (!segs.length) return '小排';
    const txt = segs.slice(0, 2).map((s) => (s.book.chapters === 1 ? s.book.short
      : s.c1 === s.c2 ? `${s.book.short} ${s.c1}` : `${s.book.short} ${s.c1}–${s.c2}`)).join(' · ');
    return segs.length > 2 ? txt + ' …' : txt;
  }

  // 第一屏（夜景上的文字與卡片）
  function renderHero(item, label) {
    const ct = item.content || {};
    $('#hero-badge-text').textContent = `${label}・${fmtDate(item.meet_date)}`;
    $('#hero-series').textContent = ct.series || '';
    $('#hero-series').hidden = !ct.series;
    const title = $('#hero-title');
    title.dataset.len = item.title.length <= 6 ? 's' : item.title.length <= 10 ? 'm' : item.title.length <= 16 ? 'l' : 'xl';
    FX.splitWords(title, item.title);
    const pray = ct.pray || {};
    $('#hero-lead').textContent = ct.subtitle || (pray.text ? `${pray.ref ? pray.ref + '　' : ''}${pray.text}` : '')
      || item.note || bibleText(item.bible);
    $('#card-read').textContent = cardReading(item);
    $('#card-date').textContent = item.meet_date.replace(/-/g, ' · ');
    $('#hero-bible').hidden = !(Array.isArray(item.bible) && item.bible.length);
    const i = items.indexOf(item);
    $('#hero-pager').hidden = items.length < 2;
    $('#hero-count').textContent = `${i + 1} / ${items.length}`;
    $('#hero-prev').disabled = i <= 0;
    $('#hero-next').disabled = i >= items.length - 1;
  }

  // 第一屏左右滑動／按鈕／方向鍵切換篇（items 由新到舊）；卡片跟著手指移動
  const cards = () => [$('#card-glass'), $('#card-light')];
  const moveCards = (x, ms = 0) => cards().forEach((c) => {
    c.style.transition = ms ? `translate ${ms}ms ease` : 'none';
    c.style.translate = `${x}px 0`;
  });
  let busy = false;
  function step(d) {
    const it = items[items.indexOf(current) + d];
    if (!it || busy) { moveCards(0, 250); return; }
    busy = true;
    const w = innerWidth;
    moveCards(-d * w, 300);
    setTimeout(() => {
      select(it, false);
      moveCards(d * w);
      requestAnimationFrame(() => requestAnimationFrame(() => moveCards(0, 350)));
      setTimeout(() => { busy = false; }, 360);
    }, 300);
  }
  $('#hero-prev').addEventListener('click', () => step(-1));
  $('#hero-next').addEventListener('click', () => step(1));
  let sx = null, sy = 0, dragging = false;
  $('#hero').addEventListener('pointerdown', (e) => {
    if (busy || e.target.closest('button, a')) return;
    sx = e.clientX; sy = e.clientY; dragging = false;
  });
  window.addEventListener('pointermove', (e) => {
    if (sx === null) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (!dragging && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.5) dragging = true;
    if (!dragging) return;
    const edge = !items[items.indexOf(current) + (dx < 0 ? 1 : -1)];
    moveCards(edge ? dx / 4 : dx); // 沒有下一篇時只拉得動一點
  });
  window.addEventListener('pointerup', (e) => {
    if (sx === null) return;
    const dx = e.clientX - sx;
    sx = null;
    if (!dragging) return;
    dragging = false;
    if (Math.abs(dx) > 60) step(dx < 0 ? 1 : -1); else moveCards(0, 250);
  });
  window.addEventListener('pointercancel', () => { if (dragging) moveCards(0, 250); sx = null; dragging = false; });
  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea') || $('#hero').getBoundingClientRect().bottom < innerHeight / 2) return;
    if (e.key === 'ArrowLeft') step(-1);
    if (e.key === 'ArrowRight') step(1);
  });

  function select(item, scroll = true) {
    current = item;
    const isDefault = item === pickDefault(items);
    if (isDefault) history.replaceState(null, '', location.pathname + location.search);
    else history.replaceState(null, '', '#' + encodeURIComponent(item.id));

    $('#current').hidden = false;
    const upcoming = item.meet_date >= today();
    const label = isDefault ? (upcoming ? '本次聚會' : '最近一次聚會') : '往期信息';
    $('#cur-badge').textContent = label;
    renderHero(item, label);
    $('#cur-badge').className = 'badge' + (isDefault ? '' : ' past');
    $('#cur-date').textContent = fmtDate(item.meet_date);
    FX.splitWords($('#cur-title'), item.title);
    const ct = item.content || {};
    $('#cur-series').textContent = ct.series || '';
    $('#cur-series').hidden = !ct.series;
    $('#cur-sub').textContent = ct.subtitle || '';
    $('#cur-sub').hidden = !ct.subtitle;
    $('#cur-note').textContent = item.note || '';
    $('#cur-note').hidden = !item.note;
    $('#back-current').hidden = isDefault;

    const hasMsg = window.GM_MSG.hasContent(item);
    const hasPdf = hasMsg || !!item.file_path;
    const hasBible = Array.isArray(item.bible) && item.bible.length > 0;
    $('#tab-btn-bible').querySelector('small').textContent = hasBible ? bibleText(item.bible) : '';
    setTab(!hasPdf && hasBible ? 'bible' : tab === 'bible' && hasBible ? 'bible' : 'pdf');

    renderBible();
    renderMessage(item, hasMsg);
    renderArchive();
    FX.buildReady();
    if (scroll) FX.toContent();
  }

  function setTab(t) {
    tab = t;
    $$('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === t));
    $$('.tab').forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === t));
    $('#tab-pdf').hidden = t !== 'pdf';
    $('#tab-bible').hidden = t !== 'bible';
    if (t === 'pdf') relayout();
    FX.updateActive();
  }

  // 換分頁時，如果已經捲過分頁列，就回到分頁內容的開頭
  function tabsToTop() {
    const navH = $('#nav').offsetHeight;
    const top = $('.cur-body').getBoundingClientRect().top;
    if (top < navH - 1) window.scrollTo({ top: window.scrollY + top - navH + 1 });
  }

  // ---------- 聖經進度（列出恢復本經文） ----------
  const READ_KEY = 'groupmeet-read-v1';
  const SIZE_KEY = 'groupmeet-text-size';
  const readSet = () => { try { return new Set(JSON.parse(localStorage.getItem(READ_KEY)) || []); } catch { return new Set(); } };
  const saveRead = (s) => localStorage.setItem(READ_KEY, JSON.stringify([...s].slice(-3000)));
  const readKey = (b, c) => `${current.id}:${b}:${c}`;
  const unitOf = (b) => (b === 19 ? '篇' : '章');
  const chapterTitle = (bk, c) => (bk.chapters === 1 ? bk.name : `${bk.name} 第 ${c} ${unitOf(bk.no)}`);

  const chaptersOf = (item) => {
    const list = [];
    (item.bible || []).map(B.normalize).filter(Boolean).forEach((s) => {
      for (let c = s.c1; c <= s.c2; c++) list.push({ b: s.b, c, book: s.book });
    });
    return list;
  };

  function applyTextSize() {
    const size = localStorage.getItem(SIZE_KEY) || 'm';
    $('#tab-bible').dataset.size = size;
    $$('#bible-body .size-btn').forEach((x) => x.classList.toggle('active', x.dataset.size === size));
  }

  function renderBible() {
    const box = $('#bible-body');
    const chs = chaptersOf(current);
    if (!chs.length) {
      box.innerHTML = '<p class="empty-note">這次聚會沒有設定讀經進度。</p>';
      return;
    }
    box.innerHTML = `
      <div class="bible-bar">
        <div class="progress-row">
          <div class="progress"><div class="progress-bar" id="read-bar"></div></div>
          <span class="progress-text" id="read-text"></span>
        </div>
        <div class="size-switch" aria-label="經文字級">
          <button type="button" class="size-btn" data-size="s">小</button>
          <button type="button" class="size-btn" data-size="m">中</button>
          <button type="button" class="size-btn" data-size="l">大</button>
        </div>
      </div>
      ${chs.length > 1 ? `<nav class="chap-nav">${chs.map((x) =>
        `<button type="button" class="chap-jump" data-b="${x.b}" data-c="${x.c}">${esc(x.book.short)} ${x.c}</button>`).join('')}</nav>` : ''}
      ${chs.map((x) => `
        <article class="chapter" id="ch-${x.b}-${x.c}">
          <h3>${esc(chapterTitle(x.book, x.c))}</h3>
          <div class="verses" data-b="${x.b}" data-c="${x.c}"><p class="muted">經文載入中…</p></div>
          <div class="chapter-foot">
            <button type="button" class="read-btn" data-b="${x.b}" data-c="${x.c}"></button>
            <a class="muted" href="${B.sourceUrl(x.b, x.c)}" target="_blank" rel="noopener">原文對照 ↗</a>
          </div>
        </article>`).join('')}
      <p class="attribution">${esc(B.ATTRIBUTION)}經文資料取自
        <a href="${B.SOURCE_SITE}" target="_blank" rel="noopener">原文對照聖經</a>。</p>`;
    applyTextSize();
    updateRead();
    const my = current.id;
    chs.forEach((x) => loadVerses(x, my));
  }

  // 資料用 [ ] 標示譯者補上的字；印刷版不顯示括號
  const verseHtml = (t) => esc(t).replace(/\[([^\]]*)\]/g, '$1');

  async function loadVerses(x, itemId) {
    const el = $(`#bible-body .verses[data-b="${x.b}"][data-c="${x.c}"]`);
    try {
      const verses = await B.loadChapter(x.b, x.c);
      if (!current || current.id !== itemId || !el.isConnected) return;
      el.innerHTML = verses.map((v) => (v.n === 0
        ? `<p class="v v-title">${verseHtml(v.text)}</p>`
        : `<p class="v"><span class="vn">${v.n}</span><span>${verseHtml(v.text)}</span></p>`)).join('');
    } catch (e) {
      console.warn('load chapter failed', e);
      if (!el.isConnected) return;
      el.innerHTML = '<p class="empty-note">經文載入失敗。<button type="button" class="link-btn retry">再試一次</button></p>';
      el.querySelector('.retry').addEventListener('click', () => {
        el.innerHTML = '<p class="muted">經文載入中…</p>';
        loadVerses(x, itemId);
      });
    }
  }

  function updateRead() {
    const chs = chaptersOf(current);
    const read = readSet();
    const done = chs.filter((x) => read.has(readKey(x.b, x.c))).length;
    const bar = $('#read-bar');
    if (!bar) return;
    bar.style.width = (chs.length ? Math.round((done / chs.length) * 100) : 0) + '%';
    $('#read-text').textContent = `已讀 ${done} / ${chs.length} ${chs.every((x) => x.b === 19) ? '篇' : '章'}`;
    $$('#bible-body .read-btn').forEach((btn) => {
      const on = read.has(readKey(btn.dataset.b, btn.dataset.c));
      btn.classList.toggle('on', on);
      btn.textContent = on ? '✓ 已讀' : '讀完了，打勾';
    });
    $$('#bible-body .chap-jump').forEach((btn) =>
      btn.classList.toggle('read', read.has(readKey(btn.dataset.b, btn.dataset.c))));
  }

  $('#bible-body').addEventListener('click', (e) => {
    const rb = e.target.closest('.read-btn');
    if (rb) {
      const s = readSet();
      const k = readKey(rb.dataset.b, rb.dataset.c);
      if (s.has(k)) s.delete(k); else s.add(k);
      saveRead(s);
      updateRead();
      return;
    }
    const jump = e.target.closest('.chap-jump');
    if (jump) {
      const el = $(`#ch-${jump.dataset.b}-${jump.dataset.c}`);
      const offset = $('#nav').offsetHeight + $('.tabs').offsetHeight + $('.chap-nav').offsetHeight + 8;
      const y = el.getBoundingClientRect().top + window.scrollY - offset;
      window.scrollTo({ top: y, behavior: 'smooth' });
      return;
    }
    const sz = e.target.closest('.size-btn');
    if (sz) {
      localStorage.setItem(SIZE_KEY, sz.dataset.size);
      applyTextSize();
    }
  });

  // ---------- 信息：有填內容就顯示排版好的網頁，否則顯示 PDF ----------
  function renderMessage(item, hasMsg) {
    const view = $('#msg-view');
    view.hidden = !hasMsg;
    $('#pages').hidden = hasMsg;
    if (!hasMsg) { view.innerHTML = ''; openPdf(item); return; }
    ++token; // 停掉還在載入的 PDF
    $('#pdf-tools').hidden = true;
    view.innerHTML = window.GM_MSG.render(item) + (item.file_path
      ? '<p class="msg-pdf-link"><button type="button" class="link-btn" id="show-pdf">看原始 PDF</button></p>' : '');
    const btn = $('#show-pdf');
    if (btn) btn.addEventListener('click', () => { view.hidden = true; $('#pages').hidden = false; openPdf(item); });
  }

  // ---------- PDF 閱讀器（pdf.js，手機也能直接看） ----------
  let pdfjsP = null;
  const loadPdfjs = () => (pdfjsP ||= import(`${PDFJS}/build/pdf.min.mjs`).then((lib) => {
    lib.GlobalWorkerOptions.workerSrc = `${PDFJS}/build/pdf.worker.min.mjs`;
    return lib;
  }));

  let doc = null, zoom = 1, token = 0, observer = null, lastWidth = 0, firstRatio = 1.414;

  async function openPdf(item) {
    const my = ++token;
    const pages = $('#pages');
    doc && doc.destroy && doc.destroy();
    doc = null;
    observer && observer.disconnect();
    zoom = 1;
    $('#zoom-label').textContent = '100%';
    $('#page-count').textContent = '';
    $('#pdf-tools').hidden = !item.file_path;
    if (!item.file_path) {
      pages.innerHTML = '<p class="empty-note">這次聚會沒有上傳信息 PDF。</p>';
      return;
    }
    pages.innerHTML = '<p class="empty-note">PDF 載入中…</p>';
    const url = await API.fileUrl(item);
    if (my !== token) return;
    if (!url) { pages.innerHTML = '<p class="empty-note">找不到 PDF 檔案。</p>'; return; }
    $('#pdf-open').href = url;
    $('#pdf-download').href = url;
    $('#pdf-download').download = item.file_name || `${item.title}.pdf`;
    try {
      const lib = await loadPdfjs();
      const d = await lib.getDocument({
        url, cMapUrl: `${PDFJS}/cmaps/`, cMapPacked: true, standardFontDataUrl: `${PDFJS}/standard_fonts/`,
      }).promise;
      if (my !== token) { d.destroy(); return; }
      doc = d;
      const p1 = await doc.getPage(1);
      const vp = p1.getViewport({ scale: 1 });
      firstRatio = vp.height / vp.width;
      $('#page-count').textContent = `共 ${doc.numPages} 頁`;
      layout();
    } catch (e) {
      console.error(e);
      if (my !== token) return;
      pages.innerHTML = `<p class="empty-note">這台裝置無法直接顯示 PDF，請按上方「開新視窗」或「下載」。</p>
        <iframe class="pdf-frame" src="${esc(url)}" title="PDF"></iframe>`;
    }
  }

  function layout() {
    if (!doc) return;
    const pages = $('#pages');
    observer && observer.disconnect();
    lastWidth = pages.clientWidth;
    const w = Math.floor((lastWidth - 2) * zoom);
    pages.innerHTML = '';
    const my = token;
    observer = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        observer.unobserve(en.target);
        renderPage(en.target, w, my);
      });
    }, { root: null, rootMargin: '800px 0px' });
    for (let n = 1; n <= doc.numPages; n++) {
      const div = document.createElement('div');
      div.className = 'page';
      div.dataset.n = n;
      div.style.width = w + 'px';
      div.style.height = Math.round(w * firstRatio) + 'px';
      pages.appendChild(div);
      observer.observe(div);
    }
  }

  async function renderPage(div, w, my) {
    try {
      const page = await doc.getPage(Number(div.dataset.n));
      if (my !== token) return;
      const base = page.getViewport({ scale: 1 });
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const vp = page.getViewport({ scale: (w / base.width) * dpr });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(vp.width);
      canvas.height = Math.floor(vp.height);
      canvas.style.width = w + 'px';
      canvas.style.height = Math.round(w * (base.height / base.width)) + 'px';
      await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
      if (my !== token || !div.isConnected) return;
      div.style.height = '';
      div.replaceChildren(canvas);
    } catch (e) {
      if (my === token) console.warn('render page failed', e);
    }
  }

  function relayout() {
    const pages = $('#pages');
    if (doc && pages.clientWidth && Math.abs(pages.clientWidth - lastWidth) > 8) layout();
  }
  let rT = null;
  window.addEventListener('resize', () => { clearTimeout(rT); rT = setTimeout(relayout, 250); });

  function setZoom(z) {
    zoom = Math.min(3, Math.max(0.5, Math.round(z * 100) / 100));
    $('#zoom-label').textContent = Math.round(zoom * 100) + '%';
    layout();
  }
  $('#zoom-in').addEventListener('click', () => setZoom(zoom + 0.25));
  $('#zoom-out').addEventListener('click', () => setZoom(zoom - 0.25));
  $('#zoom-label').addEventListener('click', () => setZoom(1));

  // ---------- 往期 ----------
  function renderArchive() {
    const list = $('#archive-list');
    const q = $('#archive-search').value.trim().toLowerCase();
    let lastYear = '';
    const rows = items.filter((x) => !q || `${x.title} ${x.note} ${bibleText(x.bible)} ${x.meet_date}`.toLowerCase().includes(q));
    $('#archive').hidden = items.length < 2 && !q;
    list.innerHTML = rows.map((x) => {
      const y = x.meet_date.slice(0, 4);
      const head = y !== lastYear ? `<li class="year">${y} 年</li>` : '';
      lastYear = y;
      const bt = bibleText(x.bible);
      return `${head}<li><button type="button" class="arch-row${current && x.id === current.id ? ' active' : ''}" data-id="${esc(x.id)}">
        <span class="arch-date">${esc(fmtDate(x.meet_date, false))}</span>
        <span class="arch-main"><span class="arch-title">${esc(x.title)}</span>
          ${bt ? `<span class="arch-bible">📖 ${esc(bt)}</span>` : ''}</span>
        <span class="arch-icons">${x.file_path || window.GM_MSG.hasContent(x) ? '📄' : ''}</span>
      </button></li>`;
    }).join('') || '<li class="empty-note">找不到符合的信息</li>';
  }
  $('#archive-list').addEventListener('click', (e) => {
    const row = e.target.closest('.arch-row');
    if (!row) return;
    const it = items.find((x) => x.id === row.dataset.id);
    if (it) select(it);
  });
  $('#archive-search').addEventListener('input', renderArchive);
  $('#back-current').addEventListener('click', () => select(pickDefault(items)));
  $$('.tab').forEach((b) => b.addEventListener('click', () => { setTab(b.dataset.tab); tabsToTop(); }));

  // 第一屏的兩顆按鈕、導覽列的連結：切到對的分頁再捲過去
  const openTab = (t) => {
    if (!current) return;
    const hasBible = Array.isArray(current.bible) && current.bible.length > 0;
    setTab(t === 'bible' && !hasBible ? 'pdf' : t);
    FX.toContent();
  };
  $('#hero-read').addEventListener('click', () => openTab('pdf'));
  $('#hero-bible').addEventListener('click', () => openTab('bible'));
  $$('[data-nav]').forEach((a) => a.addEventListener('click', () => {
    if (a.dataset.nav === 'archive') FX.toArchive(); else openTab(a.dataset.nav);
  }));
  // href="#" 的連結不要把頁面跳回最上面
  document.addEventListener('click', (e) => { if (e.target.closest('a[href="#"]')) e.preventDefault(); });

  $('#share-btn').addEventListener('click', async () => {
    const url = location.href;
    const text = current ? `${fmtDate(current.meet_date)} ${current.title}` : document.title;
    try {
      if (navigator.share) await navigator.share({ title: text, url });
      else { await navigator.clipboard.writeText(url); toast('已複製連結'); }
    } catch { /* 使用者取消 */ }
  });

  document.title = `${window.GM_CONFIG.SITE_NAME || 'Group Meet'}｜${window.GM_CONFIG.SUBTITLE || ''}`;
  window.GM.demoBanner();
  load();
})();
