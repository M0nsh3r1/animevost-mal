// ==UserScript==
// @name         Animevost → MyAnimeList
// @namespace    animevost-mal
// @version      2.5
// @description  Находит аниме на MAL, отмечает серии прямо на странице, темы оформления для animevost
// @homepageURL  https://github.com/M0nsh3r1/animevost-mal
// @supportURL   https://github.com/M0nsh3r1/animevost-mal/issues
// @updateURL    https://raw.githubusercontent.com/M0nsh3r1/animevost-mal/main/animevost-mal.user.js
// @downloadURL  https://raw.githubusercontent.com/M0nsh3r1/animevost-mal/main/animevost-mal.user.js
// @match        https://animevost.org/*
// @run-at       document-start
// @noframes
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_listValues
// @grant        GM_info
// @grant        GM_registerMenuCommand
// @connect      api.jikan.moe
// @connect      api.myanimelist.net
// @connect      myanimelist.net
// ==/UserScript==

(function () {
  'use strict';

  const REDIRECT = 'https://animevost.org/mal-auth';
  const JIKAN = 'https://api.jikan.moe/v4/anime';
  const TOKEN_URL = 'https://myanimelist.net/v1/oauth2/token';

  /* =====================================================================
   *  ХРАНИЛИЩЕ И РЕЗЕРВНАЯ КОПИЯ
   *  Настройки (выбранные тайтлы, сдвиги серий, тема…) автоматически
   *  дублируются в localStorage animevost.org и сами восстанавливаются, если
   *  хранилище Tampermonkey пустое (например, после переустановки).
   *  Токены и Client Secret НИКОГДА не копируются: сайт может читать свой localStorage.
   * ===================================================================== */
  const VERSION = (typeof GM_info !== 'undefined' && GM_info.script && GM_info.script.version) || '?';
  const BK_KEY = 'mal-backup-v1';
  const BK_FIXED = ['theme', 'recolor', 'enabled', 'wpos', 'wmode', 'whide', 'mal_client_id'];
  const isBk = (k) => BK_FIXED.includes(k) || /^(map|off):\d+$/.test(k);
  const okVal = (k, v) => (/^(map|off):/.test(k) ? Number.isFinite(v)
    : ['recolor', 'enabled', 'whide'].includes(k) ? typeof v === 'boolean' : typeof v === 'string');

  function bkSnapshot() {
    const d = {};
    GM_listValues().filter(isBk).forEach((k) => { d[k] = GM_getValue(k); });
    return d;
  }
  let bkTimer;
  function bkMirror() {
    clearTimeout(bkTimer);
    bkTimer = setTimeout(() => {
      try {
        const d = bkSnapshot();
        if (!Object.keys(d).length) return;           // пустое хранилище не затирает копию
        localStorage.setItem(BK_KEY, JSON.stringify({ v: 1, t: Date.now(), d }));
      } catch (e) { /* ignore */ }
    }, 400);
  }
  const sv = (k, v) => { GM_setValue(k, v); if (isBk(k)) bkMirror(); };
  const dv = (k) => { GM_deleteValue(k); if (isBk(k)) bkMirror(); };

  let RESTORED = 0;
  (function restore() {
    try {
      if (GM_listValues().some(isBk)) return;          // данные на месте — восстанавливать нечего
      const b = JSON.parse(localStorage.getItem(BK_KEY) || 'null');
      if (!b || !b.d) return;
      Object.entries(b.d).forEach(([k, v]) => { if (isBk(k) && okVal(k, v)) { GM_setValue(k, v); RESTORED++; } });
    } catch (e) { /* ignore */ }
  })();
  bkMirror();

  function exportBackup() {
    const data = { app: 'animevost-mal', version: VERSION, date: new Date().toISOString(), data: bkSnapshot() };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'animevost-mal-backup-' + data.date.slice(0, 10) + '.json';
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  function importBackup() {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = '.json,application/json';
    inp.addEventListener('change', async () => {
      const f = inp.files && inp.files[0];
      if (!f) return;
      try {
        const j = JSON.parse(await f.text());
        const d = j && j.data;
        if (!d || typeof d !== 'object') throw new Error('в файле нет данных');
        const keys = Object.keys(d).filter((k) => isBk(k) && okVal(k, d[k]));
        if (!keys.length) throw new Error('в файле нет подходящих записей');
        if (!confirm('Загрузить из копии записей: ' + keys.length + '?\nТекущие значения с теми же ключами будут заменены.')) return;
        keys.forEach((k) => GM_setValue(k, d[k]));
        bkMirror();
        alert('Готово, страница перезагрузится.');
        location.reload();
      } catch (e) { alert('Не удалось прочитать файл: ' + e.message); }
    });
    inp.click();
  }

  /* =====================================================================
   *  ТЕМЫ  (применяются сразу, до отрисовки страницы — без «мигания»)
   * ===================================================================== */
  const THEMES = {
    light: {
      name: 'Анимевост',
      v: { bg: '#fde8cc', bg2: '#fde1c5', bg3: '#fbd29a', bd: '#f0b050', tx: '#6b4300', tx2: '#98702c', lk: '#b86d00', ac: '#f0a020',
        h1: '#ffc969', h2: '#f8a931', htx: '#fff', b1: '#ffdc9b', b2: '#fbb94f', bb: '#e09a2e', btx: '#7a4600',
        gh: 'rgba(255,255,255,.45)', card: 'rgba(255,255,255,.45)', best: 'rgba(255,222,150,.7)', 'in': '#fffdf8', ok: '#2f8f2f', pbg: 'rgba(255,255,255,.22)' },
    },
    mal: {
      name: 'MAL (тёмная)',
      v: { bg: '#1a1a1a', bg2: '#242424', bg3: '#2d2d2d', bd: '#3a3a3a', tx: '#e2e2e2', tx2: '#9a9a9a', lk: '#8fb0ff', ac: '#4a76e8',
        h1: '#2f55b0', h2: '#254390', htx: '#fff', b1: '#3d66d0', b2: '#2e51a2', bb: '#2a4a96', btx: '#fff',
        gh: '#333', card: '#2b2b2b', best: '#2a3555', 'in': '#1c1c1c', ok: '#5ad66a', pbg: '#242424' },
    },
    malr: {
      name: 'MAL Redesign',
      v: { bg: '#0e131a', bg2: '#171d26', bg3: '#202835', bd: '#2b3442', tx: '#e7eaef', tx2: '#8d97a6', lk: '#3fdc9c', ac: '#3fdc9c',
        h1: '#222c3a', h2: '#182030', htx: '#fff', b1: '#f2566f', b2: '#d93a58', bb: '#c0304c', btx: '#fff',
        gh: '#232c39', card: '#1d2430', best: '#17382f', 'in': '#121820', ok: '#3fdc9c', pbg: '#171d26' },
    },
    discord: {
      name: 'Discord',
      v: { bg: '#313338', bg2: '#2b2d31', bg3: '#1e1f22', bd: '#3f4147', tx: '#dbdee1', tx2: '#949ba4', lk: '#00a8fc', ac: '#5865f2',
        h1: '#5865f2', h2: '#4752c4', htx: '#fff', b1: '#5865f2', b2: '#4752c4', bb: '#3c45a5', btx: '#fff',
        gh: '#383a40', card: '#35373c', best: '#3b4270', 'in': '#1e1f22', ok: '#23a55a', pbg: '#2b2d31' },
    },
    discordg: {
      name: 'Discord (серая)',
      v: { bg: '#2b2d31', bg2: '#313338', bg3: '#232428', bd: '#3f4147', tx: '#dbdee1', tx2: '#949ba4', lk: '#00a8fc', ac: '#5865f2',
        h1: '#3a3c42', h2: '#2e3035', htx: '#f2f3f5', b1: '#4e5058', b2: '#43454c', bb: '#5a5d66', btx: '#fff',
        gh: '#383a40', card: '#35373c', best: '#3a3d4f', 'in': '#1e1f22', ok: '#23a55a', pbg: '#313338' },
    },
  };

  const PANEL_CSS = `
    iframe[src*="html5banner"]{display:none!important}
    #mal-panel{margin:10px 0;border:1px solid var(--m-bd);border-radius:6px;overflow:hidden;background:var(--m-pbg);color:var(--m-tx);font:12px/1.35 Arial,sans-serif;text-align:left}
    #mal-panel *{box-sizing:border-box}
    #mal-panel .mal-head{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:4px 10px;background:linear-gradient(var(--m-h1),var(--m-h2));color:var(--m-htx);font-weight:bold;font-size:13px;text-shadow:0 1px 0 rgba(0,0,0,.25)}
    #mal-panel .mal-head-r{display:flex;align-items:center;gap:10px;font-weight:normal;font-size:12px}
    #mal-panel .mal-head a{color:var(--m-htx)!important;text-decoration:none;border-bottom:1px dotted currentColor}
    #mal-panel .mal-head select{background:rgba(0,0,0,.22);color:var(--m-htx);border:1px solid rgba(255,255,255,.4);border-radius:3px;font-size:11px;padding:1px 2px}
    #mal-panel .mal-head select option{color:#222;background:#fff}
    #mal-panel .mal-head label{display:flex;align-items:center;gap:3px;font-size:11px;cursor:pointer}
    #mal-panel .mal-body{padding:8px 10px}
    #mal-panel a{color:var(--m-lk)!important}
    #mal-panel .mal-row{display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center;margin:5px 0}
    #mal-panel .mal-btn{background:linear-gradient(var(--m-b1),var(--m-b2));border:1px solid var(--m-bb);color:var(--m-btx);font-weight:bold;font-size:12px;padding:3px 9px;border-radius:4px;cursor:pointer}
    #mal-panel .mal-btn:hover{filter:brightness(1.08)}
    #mal-panel .mal-btn:disabled{opacity:.55;cursor:default}
    #mal-panel .mal-btn.big{font-size:13px;padding:5px 14px}
    #mal-panel .mal-btn.ghost{background:var(--m-gh);border-color:var(--m-bd);color:var(--m-tx2);font-weight:normal}
    #mal-panel .mal-card{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:5px 8px;margin:4px 0;border:1px solid var(--m-bd);border-radius:4px;background:var(--m-card)}
    #mal-panel .mal-card.best{border-color:var(--m-ac);background:var(--m-best);box-shadow:inset 3px 0 0 var(--m-ac)}
    #mal-panel .mal-meta{color:var(--m-tx2);font-size:11px}
    #mal-panel input[type=number],#mal-panel input[type=text],#mal-panel select{padding:2px 4px;border:1px solid var(--m-bd);border-radius:3px;background:var(--m-in);color:var(--m-tx);font-size:12px}
    #mal-panel input[type=number]{width:50px}
    #mal-panel .mal-msg{font-size:12px}
    #mal-panel .mal-ok{color:var(--m-ok)}#mal-panel .mal-err{color:#e5484d}
    #mal-panel details{margin-top:4px;color:var(--m-tx2)}
    #mal-panel summary{cursor:pointer;font-size:11px}
    .epizode.mal-seen::before{content:'✓ ';color:var(--m-ok);font-weight:bold}
    .epizode.active.mal-seen::before{color:inherit}
  `;

  // Перекраска всего сайта (только для тёмных тем). Селекторы взяты из HTML страницы.
  const SITE_CSS = `
    html{color-scheme:dark}
    html,body,#wrap{background:var(--m-bg)!important;color:var(--m-tx)!important}
    .topLine{background:var(--m-bg3)!important}
    .sar{background:var(--m-bg2)!important;border-color:var(--m-bd)!important}
    .sar a{color:var(--m-lk)!important}
    .interDub,.interDub-2,.interDubBg,.interDubBgTwo,#moduleLeft,#moduleLeft-1,.moduleLeft{background:var(--m-bg2)!important;border-color:var(--m-bd)!important;color:var(--m-tx)!important}
    .interDub h2{background:linear-gradient(var(--m-h1),var(--m-h2))!important;color:var(--m-htx)!important;text-shadow:none!important}
    .interDub b,.interDub p{color:var(--m-tx2)!important;border-color:var(--m-bd)!important}
    .interDub a[style*="ffb84d"]{background:var(--m-h2)!important;color:var(--m-htx)!important}
    .raspis,.raspis li{background:transparent!important;border-color:var(--m-bd)!important}
    .raspis a{color:var(--m-lk)!important;background:transparent!important}
    .shortstory,.shortstoryHead,.shortstoryContent,.shortstoryFuter,.batre{background:var(--m-bg2)!important;border-color:var(--m-bd)!important;color:var(--m-tx)!important}
    .staticInfo{background:var(--m-bg3)!important;border-color:var(--m-bd)!important}
    .staticInfo *{color:var(--m-tx2)!important;text-shadow:none!important}
    .shortstoryHead h1{color:var(--m-tx)!important;text-shadow:none!important}
    .shortstoryContent p,.shortstoryContent p *{color:var(--m-tx)!important}
    .shortstoryContent h4{background:var(--m-bg3)!important;color:var(--m-tx)!important;text-shadow:none!important}
    .shortstoryContent a,.shortstoryFuter a{color:var(--m-lk)!important}
    #shortstoryContentTegi{background:var(--m-bg3)!important;color:var(--m-tx2)!important;border-color:var(--m-bd)!important}
    #scrolltwo,#stdplayer,#items{background:transparent!important}
    .epizode,.prev,.next{background:var(--m-bg3)!important;color:var(--m-lk)!important;border-color:var(--m-bd)!important;text-shadow:none!important}
    .epizode.active{background:var(--m-ac)!important;color:#fff!important}
    .functionPanel,.fastPunkt,.modeKino,.bottomProblem{background:var(--m-bg3)!important;color:var(--m-tx2)!important;border-color:var(--m-bd)!important}
    #comment,.panes,.block_6,#newComment,#form_comment,.block_9,#rulesComment,.form_comment{background:transparent!important;color:var(--m-tx)!important;border-color:var(--m-bd)!important}
    .commentContent_4,.commentFinal,.commentFinalText{background:var(--m-bg2)!important;border-color:var(--m-bd)!important;color:var(--m-tx)!important}
    .commentFinalAva,.commentFinalData,.commentFinalIt{background:var(--m-bg3)!important;color:var(--m-tx2)!important;border-color:var(--m-bd)!important}
    .commentFinal a{color:var(--m-lk)!important}
    .titlequote{background:var(--m-bg3)!important;color:var(--m-tx2)!important}
    .quote{background:var(--m-bg3)!important;color:var(--m-tx)!important;border-color:var(--m-bd)!important}
    textarea,input[type=text],.bb-editor,.bb-pane{background:var(--m-bg3)!important;color:var(--m-tx)!important;border-color:var(--m-bd)!important}
    #comment button{background:var(--m-ac)!important;color:#fff!important;border-color:var(--m-bd)!important}
    #futer,#fraind,#copyr,#copyrText{background:var(--m-bg2)!important;color:var(--m-tx2)!important;border-color:var(--m-bd)!important}
    #copyr a{color:var(--m-lk)!important}
    [style*="feb94f"],.imgOngoing,.interDub{border-color:var(--m-bd)!important}
    .interDub *,.shortstoryFuter,.shortstoryFuter *{text-shadow:none!important}
    .shortstoryFuter strong{color:var(--m-tx2)!important}
    #nexttime{background:var(--m-bg3)!important;color:var(--m-tx)!important;border-color:var(--m-bd)!important;text-shadow:none!important}
    #rulesComment a,#newComment p{color:var(--m-tx2)!important;border-color:var(--m-bd)!important}

    /* ---- главная и списки: убрать «контур», перекрасить названия ---- */
    .present{background:var(--m-bg2)!important;border-color:var(--m-bd)!important;color:var(--m-tx2)!important}
    .present h1{color:var(--m-tx)!important}
    .present p,.present b,.present strong{color:var(--m-tx2)!important}
    #stext{background:var(--m-bg2)!important;border:1px solid var(--m-bd)!important;border-radius:6px;color:var(--m-tx2)!important}
    #stext a,#news_set_sort a{color:var(--m-lk)!important}
    #stext,#stext *,.present,.present *,.shortstoryHead *{text-shadow:none!important;-webkit-text-stroke:0!important}
    .shortstoryHead h1,.shortstoryHead h2{text-shadow:none!important;-webkit-text-stroke:0!important}
    .shortstoryHead h2 a{color:var(--m-tx)!important;background:none!important}
    .shortstoryHead h2 a:hover{color:var(--m-lk)!important}

    /* ---- стрелка у названия: старую прячем, рисуем свою без контура ---- */
    .shortstoryHead h1,.shortstoryHead h2,.shortstoryHead h1 a,.shortstoryHead h2 a,
    .shortstoryHead::before,.shortstoryHead::after,
    .shortstoryHead h1::before,.shortstoryHead h1::after,
    .shortstoryHead h2::before,.shortstoryHead h2::after{background-image:none!important}
    .shortstoryHead h1,.shortstoryHead h2{padding-left:14px!important}
    mal-chev{display:inline-block!important}

    /* ---- «Это аниме состоит из» ---- */
    .title_spoiler{background:var(--m-bg3)!important;border:1px solid var(--m-bd)!important;border-radius:4px 4px 0 0;color:var(--m-tx)!important;text-shadow:none!important}
    .title_spoiler a{color:var(--m-lk)!important;text-shadow:none!important}
    .text_spoiler{background:var(--m-bg3)!important;border:1px solid var(--m-bd)!important;border-top:0!important;border-radius:0 0 4px 4px;color:var(--m-tx2)!important;text-shadow:none!important}
    .text_spoiler li,.text_spoiler li::marker{color:var(--m-tx2)!important}
    .text_spoiler a{color:var(--m-lk)!important}

    /* ---- «нестабильный релиз» ---- */
    .miniInfo{background:rgba(229,72,77,.14)!important;border:1px solid rgba(229,72,77,.5)!important;border-radius:6px;color:#ff9b9e!important;text-shadow:none!important}
    .miniInfo *{color:inherit!important;text-shadow:none!important}

    /* ---- кнопки «Смотреть» / «Вернуться» ---- */
    .shortstoryFuter form a{background:linear-gradient(var(--m-b1),var(--m-b2))!important;border:1px solid var(--m-bb)!important;border-radius:6px;color:var(--m-btx)!important;text-shadow:none!important;box-shadow:none!important}
    .shortstoryFuter form a:hover{filter:brightness(1.12)}

    /* ---- переключатель страниц ---- */
    .block_2{background:transparent!important}
    .block_3,.block_5{background:none!important}
    .block_4{background:var(--m-bg2)!important;border:1px solid var(--m-bd)!important;border-radius:6px;color:var(--m-tx2)!important;text-shadow:none!important}
    .block_4 a,.block_4 span{display:inline-block;padding:2px 8px;margin:1px 2px;border-radius:4px;border:1px solid var(--m-bd)!important;background:var(--m-bg3)!important;color:var(--m-lk)!important;text-shadow:none!important;box-shadow:none!important}
    .block_4 a:hover{background:var(--m-ac)!important;border-color:var(--m-ac)!important;color:#fff!important}
    .block_4 span{background:var(--m-ac)!important;border-color:var(--m-ac)!important;color:#fff!important}
    .block_4 span.nav_ext{background:none!important;border-color:transparent!important;color:var(--m-tx2)!important}
  `;

  // «стрелка» у названия вместо старой картинки с контуром (в светлой теме скрыта)
  const CHEVRON_CSS = `
    mal-chev{display:none;vertical-align:middle;width:26px;height:34px;margin:-6px 14px -6px 0;background:var(--m-ac);clip-path:polygon(0 0,42% 0,100% 50%,42% 100%,0 100%,58% 50%);pointer-events:none}
  `;

  /* ---------- кнопка-виджет в углу (на всех страницах сайта) ---------- */
  const WIDGET_CSS = `
    .mal-w{position:fixed;z-index:2147483000;font:13px/1.4 Arial,sans-serif;color:var(--m-tx,#222);text-shadow:none}
    .mal-w *{box-sizing:border-box;text-shadow:none!important}
    .mal-w.bar{position:absolute}
    .mal-w.bar .mal-w-pop{right:0;top:38px}
    .mal-w.tr{top:10px;right:14px}.mal-w.tl{top:10px;left:14px}
    .mal-w.br{bottom:14px;right:14px}.mal-w.bl{bottom:14px;left:14px}
    .mal-w .mal-w-btn{width:34px;height:30px;padding:0;border-radius:8px;border:1px solid var(--m-bb,#bbb);background:linear-gradient(var(--m-b1,#fff),var(--m-b2,#e6e6e6));color:var(--m-btx,#444);font:bold 15px/28px Arial,sans-serif;letter-spacing:1px;cursor:pointer;opacity:.7}
    .mal-w .mal-w-btn:hover,.mal-w.open .mal-w-btn{opacity:1}
    .mal-w.off .mal-w-btn{filter:grayscale(1);opacity:.45}
    .mal-w .mal-w-pop{display:none;position:absolute;width:272px;padding:10px 12px;border-radius:10px;border:1px solid var(--m-bd,#ccc);background:var(--m-bg2,#fff);color:var(--m-tx,#222);box-shadow:0 8px 24px rgba(0,0,0,.4)}
    .mal-w.open .mal-w-pop{display:block}
    .mal-w.tr .mal-w-pop,.mal-w.br .mal-w-pop{right:0}
    .mal-w.tl .mal-w-pop,.mal-w.bl .mal-w-pop{left:0}
    .mal-w.tr .mal-w-pop,.mal-w.tl .mal-w-pop{top:38px}
    .mal-w.br .mal-w-pop,.mal-w.bl .mal-w-pop{bottom:38px}
    .mal-w .mal-w-title{font-weight:bold;font-size:14px;margin-bottom:6px;color:var(--m-tx,#222)}
    .mal-w .mal-w-row{display:flex;justify-content:space-between;align-items:center;gap:10px;margin:7px 0;color:var(--m-tx,#222)}
    .mal-w .mal-w-b{padding:3px 8px;border-radius:5px;border:1px solid var(--m-bd,#bbb);background:var(--m-in,#fff);color:var(--m-tx,#222);font-size:12px;cursor:pointer}
    .mal-w .mal-w-b:hover{filter:brightness(1.12)}
    .mal-w .mal-w-title small{font-weight:normal;color:var(--m-tx2,#777);font-size:11px;margin-left:6px}
    .mal-w .mal-w-sub{color:var(--m-tx2,#777);font-size:11px;margin-top:8px}
    .mal-w .mal-w-sub a{color:var(--m-lk,#06c)!important;text-decoration:none}
    .mal-w select{max-width:140px;padding:2px 4px;border:1px solid var(--m-bd,#bbb);border-radius:4px;background:var(--m-in,#fff);color:var(--m-tx,#222);font-size:12px}
    .mal-w .mal-sw{position:relative;width:38px;height:20px;flex:none}
    .mal-w .mal-sw input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:pointer;z-index:1}
    .mal-w .mal-sw i{position:absolute;inset:0;border-radius:20px;background:#777;transition:background .15s}
    .mal-w .mal-sw i::after{content:'';position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;transition:left .15s}
    .mal-w .mal-sw input:checked+i{background:var(--m-ac,#f0a020)}
    .mal-w .mal-sw input:checked+i::after{left:20px}
  `;

  const ENABLED = GM_getValue('enabled', true) !== false;
  const themeKey = () => (THEMES[GM_getValue('theme', 'light')] ? GM_getValue('theme', 'light') : 'light');

  const themeStyle = document.createElement('style');
  themeStyle.id = 'mal-theme';
  (document.head || document.documentElement).append(themeStyle);

  function applyTheme() {
    if (!ENABLED) { themeStyle.textContent = ''; return; }   // скрипт выключен — сайт как был
    const key = themeKey();
    const recolor = GM_getValue('recolor', true);
    let css = ':root{' + Object.entries(THEMES[key].v).map(([k, v]) => '--m-' + k + ':' + v).join(';') + '}' + PANEL_CSS + CHEVRON_CSS;
    if (key !== 'light' && recolor) css += SITE_CSS;
    themeStyle.textContent = css;
  }
  applyTheme();

  // стили виджета живут отдельно: кнопка должна быть видна и при выключенном скрипте
  const widgetStyle = document.createElement('style');
  widgetStyle.id = 'mal-widget-css';
  widgetStyle.textContent = WIDGET_CSS;
  (document.head || document.documentElement).append(widgetStyle);

  // все элементы выбора темы (в панели и в виджете) держим синхронными
  const themeUI = { sels: [], chks: [], lbls: [] };
  function syncThemeUI() {
    const k = themeKey();
    themeUI.sels.forEach((s) => { s.value = k; });
    themeUI.chks.forEach((c) => { c.checked = GM_getValue('recolor', true); });
    themeUI.lbls.forEach((l) => { l.style.display = k === 'light' ? 'none' : ''; });
  }
  function bindThemeControls(sel, chk, lbl) {
    themeUI.sels.push(sel); themeUI.chks.push(chk); themeUI.lbls.push(lbl);
    sel.addEventListener('change', () => { sv('theme', sel.value); applyTheme(); syncThemeUI(); });
    chk.addEventListener('change', () => { sv('recolor', chk.checked); applyTheme(); syncThemeUI(); });
    syncThemeUI();
  }

  /* ---------- утилиты ---------- */
  const gm = (opts) => new Promise((resolve, reject) => {
    GM_xmlhttpRequest(Object.assign({
      timeout: 15000,
      onload: resolve,
      onerror: reject,
      ontimeout: () => reject(new Error('timeout')),
    }, opts));
  });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const form = (o) => new URLSearchParams(o).toString();

  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    }
    kids.flat().forEach((c) => { if (c != null) e.append(c); });
    return e;
  }

  /* ---------- OAuth (PKCE) ---------- */
  function rand(n) {
    const c = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
    const a = new Uint8Array(n);
    crypto.getRandomValues(a);
    return Array.from(a, (x) => c[x % c.length]).join('');
  }

  function setupClientId() {
    const v = prompt('Client ID приложения MAL:', GM_getValue('mal_client_id', ''));
    if (v !== null) { sv('mal_client_id', v.trim()); location.reload(); }
  }

  function setupSecret() {
    const v = prompt('Client Secret приложения MAL (оставьте пустым, если тип приложения "other"):', GM_getValue('mal_client_secret', ''));
    if (v !== null) { sv('mal_client_secret', v.trim()); alert('Сохранено. Теперь нажмите «Войти в MAL» ещё раз.'); }
  }

  function clientAuth() {
    const s = GM_getValue('mal_client_secret', '');
    return s ? { client_secret: s } : {};
  }

  // Для приложений типа web отправляем секрет и в теле, и в заголовке Basic
  function tokHeaders() {
    const hd = { 'Content-Type': 'application/x-www-form-urlencoded' };
    const s = GM_getValue('mal_client_secret', '');
    if (s) hd.Authorization = 'Basic ' + btoa(GM_getValue('mal_client_id', '') + ':' + s);
    return hd;
  }

  function diag() {
    const id = GM_getValue('mal_client_id', '');
    const s = GM_getValue('mal_client_secret', '');
    return ' [client_id: ' + (id ? id.slice(0, 4) + '…' + id.slice(-4) + ' (' + id.length + ' симв.)' : 'нет')
      + '; secret: ' + (s ? 'задан (' + s.length + ' симв.)' : 'НЕ задан') + ']';
  }

  function login() {
    const cid = GM_getValue('mal_client_id', '');
    if (!cid) { setupClientId(); return; }
    const verifier = rand(100);
    const state = rand(16);
    sv('mal_pkce', { verifier, state, back: location.href });
    location.href = 'https://myanimelist.net/v1/oauth2/authorize?' + form({
      response_type: 'code',
      client_id: cid,
      code_challenge: verifier,
      code_challenge_method: 'plain',
      state,
      redirect_uri: REDIRECT,
    });
  }

  function saveTok(t) {
    sv('mal_tok', {
      access_token: t.access_token,
      refresh_token: t.refresh_token,
      expires_at: Date.now() + (t.expires_in || 3600) * 1000 - 60000,
    });
  }

  async function handleCallback() {
    document.body.innerHTML = '';
    const msg = h('p', { text: 'Подключаю MAL…', style: 'font:16px sans-serif;padding:24px' });
    document.body.append(msg);
    const p = new URLSearchParams(location.search);
    const saved = GM_getValue('mal_pkce');
    try {
      if (!saved || p.get('state') !== saved.state || !p.get('code')) {
        throw new Error(p.get('error') || 'неверный state/code');
      }
      const r = await gm({
        method: 'POST',
        url: TOKEN_URL,
        headers: tokHeaders(),
        data: form(Object.assign({
          client_id: GM_getValue('mal_client_id', ''),
          grant_type: 'authorization_code',
          code: p.get('code'),
          code_verifier: saved.verifier,
          redirect_uri: REDIRECT,
        }, clientAuth())),
      });
      if (r.status !== 200) throw new Error('token ' + r.status + ' ' + r.responseText + diag());
      saveTok(JSON.parse(r.responseText));
      dv('mal_pkce');
      msg.textContent = 'Готово, возвращаю на страницу…';
      location.href = saved.back || 'https://animevost.org/';
    } catch (e) {
      msg.textContent = 'Ошибка входа в MAL: ' + e.message;
    }
  }

  GM_registerMenuCommand('MAL: ввести Client ID', setupClientId);
  GM_registerMenuCommand('MAL: ввести Client Secret', setupSecret);
  GM_registerMenuCommand('MAL: войти', login);
  GM_registerMenuCommand('MAL: выйти', () => { dv('mal_tok'); location.reload(); });
  GM_registerMenuCommand('Кнопка: скрывать на страницах аниме (вкл / выкл)', () => {
    const v = !GM_getValue('whide', false); sv('whide', v);
    alert('Скрывать кнопку на страницах аниме: ' + (v ? 'ВКЛ' : 'ВЫКЛ') + '. Применится после перезагрузки страницы.');
  });
  GM_registerMenuCommand('Кнопка: режим «угол / шапка у поиска»', () => {
    const v = GM_getValue('wmode', 'float') === 'bar' ? 'float' : 'bar'; sv('wmode', v); location.reload();
  });
  GM_registerMenuCommand('Копия настроек: сохранить в файл', exportBackup);
  GM_registerMenuCommand('Копия настроек: загрузить из файла', importBackup);
  GM_registerMenuCommand('Скрипт: включить / выключить', () => { sv('enabled', !ENABLED); location.reload(); });

  async function refreshTok() {
    const t = GM_getValue('mal_tok');
    if (!t) throw new Error('not-auth');
    const r = await gm({
      method: 'POST',
      url: TOKEN_URL,
      headers: tokHeaders(),
      data: form(Object.assign({
        client_id: GM_getValue('mal_client_id', ''),
        grant_type: 'refresh_token',
        refresh_token: t.refresh_token,
      }, clientAuth())),
    });
    if (r.status !== 200) { dv('mal_tok'); throw new Error('not-auth'); }
    saveTok(JSON.parse(r.responseText));
    return GM_getValue('mal_tok');
  }

  async function malApi(method, path, body) {
    let tok = GM_getValue('mal_tok');
    if (!tok) throw new Error('not-auth');
    if (tok.expires_at < Date.now()) tok = await refreshTok();
    const call = (t) => gm({
      method,
      url: 'https://api.myanimelist.net/v2' + path,
      headers: Object.assign(
        { Authorization: 'Bearer ' + t.access_token },
        body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}
      ),
      data: body ? form(body) : undefined,
    });
    let r = await call(tok);
    if (r.status === 401) { tok = await refreshTok(); r = await call(tok); }
    if (r.status < 200 || r.status >= 300) throw new Error('MAL ' + r.status + ': ' + r.responseText.slice(0, 200));
    return JSON.parse(r.responseText);
  }

  /* =====================================================================
   *  ОСНОВНАЯ ЧАСТЬ (после загрузки DOM)
   * ===================================================================== */
  // страница тайтла: здесь уже есть панель MAL, плеер и серии
  function isAnimePage() {
    return !!document.querySelector('.shortstoryHead h1') && /\/(\d+)-/.test(location.pathname);
  }
  const getMode = () => (GM_getValue('wmode', 'float') === 'bar' ? 'bar' : 'float');

  function buildWidget() {
    if (document.querySelector('.mal-w')) return;
    if (ENABLED && GM_getValue('whide', false) && isAnimePage()) return;   // скрыто на страницах аниме

    const POS = [['tr', '↗ справа сверху'], ['tl', '↖ слева сверху'], ['br', '↘ справа снизу'], ['bl', '↙ слева снизу']];
    const curPos = () => { const p = GM_getValue('wpos', 'tr'); return POS.some(([k]) => k === p) ? p : 'tr'; };

    const root = h('div', { class: 'mal-w' });
    const btn = h('button', { class: 'mal-w-btn', type: 'button', title: 'Animevost → MAL: настройки', text: '•••' });

    // раскладка: в углу экрана (fixed) или рядом с поиском в шапке сайта (absolute, считается по положению поиска)
    function layout() {
      const open = root.classList.contains('open');
      let mode = getMode();
      const box = document.querySelector('.topLine .search') || document.querySelector('form.search');
      const r = box ? box.getBoundingClientRect() : null;
      if (mode === 'bar' && (!r || !r.width)) mode = 'float';     // поиска нет — остаёмся в углу
      root.className = 'mal-w ' + (mode === 'bar' ? 'bar' : curPos()) + (ENABLED ? '' : ' off') + (open ? ' open' : '');
      root.style.left = root.style.top = '';
      if (mode !== 'bar') return;
      const W = 34, H = 30;
      let ox = -window.scrollX, oy = -window.scrollY;
      if (getComputedStyle(document.body).position !== 'static') {
        const br = document.body.getBoundingClientRect();
        ox = br.left + document.body.clientLeft; oy = br.top + document.body.clientTop;
      }
      let left = r.right + 8 - ox;
      if (r.right + 8 + W > document.documentElement.clientWidth) left = r.left - 8 - W - ox;
      root.style.left = Math.max(0, left) + 'px';
      root.style.top = Math.max(0, r.top + (r.height - H) / 2 - oy) + 'px';
    }

    const onChk = h('input', { type: 'checkbox' });
    onChk.checked = ENABLED;
    onChk.addEventListener('change', () => { sv('enabled', onChk.checked); location.reload(); });

    const sel = h('select', { title: 'Тема оформления' },
      Object.entries(THEMES).map(([k, t]) => h('option', { value: k, text: t.name })));
    const reChk = h('input', { type: 'checkbox' });
    const reSw = h('span', { class: 'mal-sw' }, reChk, h('i'));
    const reRow = h('div', { class: 'mal-w-row' }, h('span', { text: 'Перекрасить весь сайт' }), reSw);
    bindThemeControls(sel, reChk, reRow);

    const modeSel = h('select', { title: 'Где живёт кнопка' },
      h('option', { value: 'float', text: 'В углу экрана' }),
      h('option', { value: 'bar', text: 'В шапке, у поиска' }));
    modeSel.value = getMode();
    const posSel = h('select', { title: 'В каком углу' }, POS.map(([k, t]) => h('option', { value: k, text: t })));
    posSel.value = curPos();
    const posRow = h('div', { class: 'mal-w-row' }, h('span', { text: 'Угол' }), posSel);
    const syncRows = () => { posRow.style.display = getMode() === 'bar' ? 'none' : ''; };
    modeSel.addEventListener('change', () => { sv('wmode', modeSel.value); syncRows(); layout(); });
    posSel.addEventListener('change', () => { sv('wpos', posSel.value); layout(); });

    const hideChk = h('input', { type: 'checkbox' });
    hideChk.checked = !!GM_getValue('whide', false);
    hideChk.addEventListener('change', () => { sv('whide', hideChk.checked); });

    const pop = h('div', { class: 'mal-w-pop' },
      h('div', { class: 'mal-w-title' }, 'Animevost → MAL', h('small', { text: 'v' + VERSION })),
      h('div', { class: 'mal-w-row' }, h('span', { text: 'Скрипт включён' }), h('span', { class: 'mal-sw' }, onChk, h('i'))),
      h('div', { class: 'mal-w-row' }, h('span', { text: 'Тема' }), sel),
      reRow,
      h('div', { class: 'mal-w-row' }, h('span', { text: 'Кнопка' }), modeSel),
      posRow,
      h('div', { class: 'mal-w-row', title: 'На странице тайтла уже есть панель MAL, плеер и серии — кнопка там не нужна. Применится при следующей загрузке страницы. Вернуть можно в меню Tampermonkey.' },
        h('span', { text: 'Скрывать на страницах аниме' }), h('span', { class: 'mal-sw' }, hideChk, h('i'))),
      h('div', { class: 'mal-w-row' }, h('span', { text: 'Копия настроек' }),
        h('span', null,
          h('button', { class: 'mal-w-b', type: 'button', text: 'Сохранить', title: 'Скачать файл с выбранными тайтлами, сдвигами и темой', onclick: exportBackup }), ' ',
          h('button', { class: 'mal-w-b', type: 'button', text: 'Загрузить', title: 'Восстановить из файла', onclick: importBackup }))),
      RESTORED ? h('div', { class: 'mal-w-sub', text: 'Данные восстановлены из автоматической копии (' + RESTORED + ').' }) : null,
      h('div', { class: 'mal-w-sub' },
        h('a', { href: 'https://github.com/M0nsh3r1/animevost-mal', target: '_blank', rel: 'noopener', text: 'GitHub' }), ' · ',
        h('a', { href: 'https://github.com/M0nsh3r1/animevost-mal/issues', target: '_blank', rel: 'noopener', text: 'Сообщить об ошибке' })));

    btn.addEventListener('click', (e) => { e.stopPropagation(); root.classList.toggle('open'); });
    document.addEventListener('click', (e) => { if (!root.contains(e.target)) root.classList.remove('open'); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') root.classList.remove('open'); });

    root.append(btn, pop);
    document.body.append(root);
    syncRows();
    layout();
    window.addEventListener('resize', layout);
    window.addEventListener('load', layout);
    setTimeout(layout, 600);
    setTimeout(layout, 2000);
    const tl = document.querySelector('.topLine');
    if (tl && window.ResizeObserver) new ResizeObserver(layout).observe(tl);
  }

  // своя стрелка у названий (старая картинка с контуром скрывается в тёмных темах)
  function addChevrons() {
    document.querySelectorAll('.shortstoryHead').forEach((hd) => {
      const t = hd.querySelector('h1, h2');
      if (t && !t.querySelector('mal-chev')) t.prepend(document.createElement('mal-chev'));
    });
  }

  function main() {
    if (location.pathname === '/mal-auth') { handleCallback(); return; }

    buildWidget();
    if (!ENABLED) return;     // скрипт выключен: остаётся только кнопка в углу
    addChevrons();

    const h1 = document.querySelector('.shortstoryHead h1');
    const postId = (location.pathname.match(/\/(\d+)-/) || [])[1];
    if (!h1 || !postId) return;

    const h4 = document.querySelector('.shortstoryContent h4');

    function field(label) {
      for (const s of document.querySelectorAll('.shortstoryContent p > strong')) {
        if (s.textContent.trim().startsWith(label)) {
          return s.parentElement.textContent.replace(s.textContent, '').trim();
        }
      }
      return '';
    }

    const info = {
      year: parseInt(field('Год выхода'), 10) || null,
      type: field('Тип'),
    };

    const TYPE_MAP = {
      'ТВ': ['tv'],
      'ТВ-спэшл': ['tv_special', 'special'],
      'OVA': ['ova'],
      'ONA': ['ona'],
      'Полнометражный фильм': ['movie'],
      'Короткометражный фильм': ['movie', 'special', 'ona'],
      'Дунхуа': ['ona', 'tv'],
    };

    function buildQueries() {
      const clean = (s) => s.replace(/\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim();
      const parts = clean(h1.textContent).split(/\s+\/\s+/).map((s) => s.trim()).filter(Boolean);
      const latin = parts.filter((p) => /[A-Za-z]/.test(p) && !/[А-Яа-яЁё]/.test(p));
      const q = [];
      const add = (s) => {
        s = (s || '').replace(/\s+/g, ' ').trim().slice(0, 64).trim();
        if (s.length >= 3 && !q.includes(s)) q.push(s);
      };

      const main = latin.length ? latin[latin.length - 1] : '';
      add(main);
      add(main.replace(/\(\d{4}\)/g, ''));
      if (h4) {
        const t = h4.textContent.replace(/\s+/g, ' ').trim();
        if (/[A-Za-z]/.test(t)) {
          add(t.split(/\.\s/)[0]);
          add(t.split(' ').slice(0, 7).join(' '));
        }
      }
      add(main.split(':')[0]);
      if (!q.length) add(parts[parts.length - 1]);
      return q.slice(0, 4);
    }

    const queries = buildQueries();
    const searchUrl = () => 'https://myanimelist.net/anime.php?cat=anime&q=' + encodeURIComponent(queries[0] || h1.textContent);

    /* ---------- поиск кандидатов ---------- */
    const normType = (t) => (t || '').toLowerCase().replace(/\s+/g, '_');
    const yearOf = (d) => (d ? parseInt(d, 10) || null : null);

    async function searchMal(q) {
      const d = await malApi('GET', '/anime?' + form({
        q, limit: 6,
        fields: 'media_type,start_season,start_date,num_episodes,mean,alternative_titles',
      }));
      return (d.data || []).map(({ node: n }) => ({
        id: n.id,
        title: n.title,
        eng: n.alternative_titles && n.alternative_titles.en,
        type: n.media_type,
        year: (n.start_season && n.start_season.year) || yearOf(n.start_date),
        eps: n.num_episodes,
        score: n.mean,
      }));
    }

    async function searchJikan(q) {
      for (let i = 0; i < 2; i++) {
        const r = await gm({ method: 'GET', url: JIKAN + '?' + form({ q, limit: 6 }), headers: { Accept: 'application/json' } });
        if (r.status === 429) { await sleep(1200); continue; }
        if (r.status !== 200) return [];
        return (JSON.parse(r.responseText).data || []).map((a) => ({
          id: a.mal_id,
          title: a.title,
          eng: a.title_english,
          type: normType(a.type),
          year: a.year || (a.aired && a.aired.prop && a.aired.prop.from && a.aired.prop.from.year) || null,
          eps: a.episodes,
          score: a.score,
        }));
      }
      return [];
    }

    async function findCandidates() {
      let lists = [];
      if (GM_getValue('mal_tok')) {
        lists = await Promise.all(queries.map((q) => searchMal(q).catch(() => [])));
      }
      if (!lists.some((l) => l.length)) {
        lists = [];
        for (const q of queries.slice(0, 2)) {
          lists.push(await searchJikan(q).catch(() => []));
          await sleep(350);
        }
      }
      const seen = new Map();
      lists.forEach((l) => l.forEach((a) => { if (!seen.has(a.id)) seen.set(a.id, a); }));
      return [...seen.values()];
    }

    function scoreOf(a) {
      let s = 0;
      if (info.year && a.year === info.year) s += 2;
      else if (info.year && a.year && Math.abs(a.year - info.year) === 1) s += 0.5;
      if ((TYPE_MAP[info.type] || []).includes(a.type)) s += 1;
      return s;
    }

    /* ---------- панель ---------- */
    const themeSel = h('select', { title: 'Тема оформления' },
      Object.entries(THEMES).map(([k, t]) => h('option', { value: k, text: t.name })));
    const reChk = h('input', { type: 'checkbox' });
    const reLbl = h('label', { title: 'Перекрашивать весь сайт, а не только эту панель' }, reChk, 'весь сайт');
    bindThemeControls(themeSel, reChk, reLbl);

    const panel = h('div', { id: 'mal-panel' });
    const body = h('div');
    const track = h('div');
    panel.append(
      h('div', { class: 'mal-head' },
        h('span', { text: 'MyAnimeList' }),
        h('div', { class: 'mal-head-r' }, reLbl, themeSel,
          h('a', { href: searchUrl(), target: '_blank', rel: 'noopener', text: 'Поиск на MAL ↗' }))),
      h('div', { class: 'mal-body' }, body, track));

    // вместо рекламного баннера (если он есть) — иначе под шапкой тайтла
    const ad = document.querySelector('iframe[src*="html5banner"], iframe[src*="loliland"]');
    if (ad) (ad.closest('center') || ad).replaceWith(panel);
    else (document.querySelector('.staticInfo') || h1).after(panel);

    /* ---------- выбор тайтла ---------- */
    const mapKey = 'map:' + postId;
    const offKey = 'off:' + postId;
    const candKey = 'cand:' + postId;

    function choose(id) { sv(mapKey, id); render(); }

    function pasteRow() {
      const inp = h('input', { type: 'text', placeholder: 'ссылка на страницу MAL', size: '30' });
      return h('div', { class: 'mal-row' }, inp,
        h('button', {
          class: 'mal-btn ghost', text: 'Указать',
          onclick: () => {
            const m = inp.value.match(/myanimelist\.net\/anime\/(\d+)/);
            if (m) choose(+m[1]); else inp.style.borderColor = 'red';
          },
        }),
        h('button', { class: 'mal-btn ghost', text: 'Искать заново', onclick: () => { dv(candKey); render(); } }));
    }

    function showCands(list) {
      list = list.map((a, i) => ({ a, i, s: scoreOf(a) })).sort((x, y) => y.s - x.s || x.i - y.i);
      body.textContent = '';
      if (!list.length) body.append(h('div', { class: 'mal-msg', text: 'Автоматически не нашлось — откройте «Поиск на MAL» и вставьте ссылку на нужную страницу.' }));
      list.forEach(({ a, s }, idx) => {
        const best = idx === 0 && s >= 3;
        const eng = a.eng && a.eng !== a.title ? ' · ' + a.eng : '';
        body.append(h('div', { class: 'mal-card' + (best ? ' best' : '') },
          h('div', null,
            h('a', { href: 'https://myanimelist.net/anime/' + a.id, target: '_blank', rel: 'noopener', text: a.title }),
            h('div', { class: 'mal-meta', text: `${(a.type || '?').toUpperCase()} · ${a.year || '?'} · ${a.eps ? a.eps : '?'} эп. · ★${a.score != null ? a.score : '–'}${eng}${best ? ' · похоже на оно' : ''}` })),
          h('button', { class: 'mal-btn', text: 'Это оно', onclick: () => choose(a.id) })));
      });
      body.append(pasteRow());
    }

    async function renderCandidates() {
      const c = GM_getValue(candKey);
      if (c && Date.now() - c.t < 12 * 3600 * 1000) { showCands(c.list); return; }
      body.textContent = 'Ищу на MAL…';
      let list = [];
      try { list = await findCandidates(); } catch (e) { /* ignore */ }
      if (list.length) sv(candKey, { t: Date.now(), list });
      showCands(list);
    }

    /* ---------- отметка серий ---------- */
    const STATUSES = [['', 'не в списке'], ['watching', 'Watching'], ['completed', 'Completed'], ['on_hold', 'On hold'], ['dropped', 'Dropped'], ['plan_to_watch', 'Plan to watch']];
    const epListeners = [];

    function currentEp() {
      const a = document.querySelector('#items .epizode.active');
      const n = a ? parseInt(a.textContent, 10) : NaN;
      return Number.isFinite(n) ? n : null;
    }

    // галочки на вкладках серий над плеером
    function markSeen(w, off) {
      document.querySelectorAll('#items .epizode').forEach((e) => {
        const m = parseInt(e.textContent, 10) - (off || 0);
        e.classList.toggle('mal-seen', Number.isFinite(m) && m >= 1 && m <= w);
      });
    }
    function clearSeen() { document.querySelectorAll('.epizode.mal-seen').forEach((e) => e.classList.remove('mal-seen')); }

    const items = document.querySelector('#items');
    if (items) {
      new MutationObserver(() => epListeners.forEach((f) => f()))
        .observe(items, { attributes: true, subtree: true, childList: true, attributeFilter: ['class'] });
    }

    function buildTracker(id, data, state) {
      const total = data.total || 0;
      const ls = data.ls || {};
      const detKey = 'det:' + id;

      const statusSel = h('select', null, STATUSES.map(([v, t]) => h('option', { value: v, text: t })));
      statusSel.value = ls.status || '';
      const scoreSel = h('select', null, Array.from({ length: 11 }, (_, i) => h('option', { value: i, text: i === 0 ? '—' : i })));
      scoreSel.value = ls.score || 0;
      const watched = h('input', { type: 'number', min: '0', value: ls.num_episodes_watched || 0 });
      const offset = h('input', { type: 'number', value: GM_getValue(offKey, 0) });
      const msg = h('span', { class: 'mal-msg' });
      const hint = h('div', { class: 'mal-msg' });
      const markBtn = h('button', { class: 'mal-btn big' });
      const known = h('input', { type: 'number', min: '1', placeholder: '№' });
      const calcBtn = h('button', {
        class: 'mal-btn ghost', text: 'Посчитать сдвиг',
        onclick: () => {
          const n = currentEp();
          const k = parseInt(known.value, 10);
          if (n == null || !k) { hint.className = 'mal-msg mal-err'; hint.textContent = 'Выберите серию в плеере и введите её номер на MAL.'; return; }
          offset.value = n - k;
          offset.dispatchEvent(new Event('change'));
          hint.className = 'mal-msg mal-ok';
          hint.textContent = 'Сдвиг: ' + (n - k) + ' (серия ' + n + ' на animevost = серия ' + k + ' на MAL)';
        },
      });
      const det = h('details', null,
        h('summary', { text: 'Нумерация не совпадает с MAL?' }),
        h('div', { class: 'mal-row' },
          'Сдвиг:', offset,
          h('span', { class: 'mal-meta', text: 'Сколько серий на animevost идёт ДО первой серии этого сезона на MAL. Если у них сезон начинается с 13-й серии — сдвиг 12.' })),
        h('div', { class: 'mal-row' },
          'Или: серия в плеере сейчас — это серия №', known, 'на MAL', calcBtn),
        hint);

      const say = (t, ok) => { msg.className = 'mal-msg ' + (ok ? 'mal-ok' : 'mal-err'); msg.textContent = t; };
      const refreshSeen = () => markSeen(parseInt((data.ls || {}).num_episodes_watched, 10) || 0, parseInt(offset.value, 10) || 0);

      function normalize() {
        let w = Math.max(0, parseInt(watched.value, 10) || 0);
        if (total && w > total) w = total;
        watched.value = w;
        if (total && w >= total) statusSel.value = 'completed';
        else if (w > 0 && ['', 'plan_to_watch', 'completed'].includes(statusSel.value)) statusSel.value = 'watching';
      }

      let chain = Promise.resolve();
      function save() {
        state.dirty = true;
        chain = chain.then(async () => {
          const b = {
            status: statusSel.value || 'watching',
            score: scoreSel.value,
            num_watched_episodes: watched.value,
          };
          statusSel.value = b.status;
          say('Сохраняю…', true);
          try {
            const r = await malApi('PATCH', '/anime/' + id + '/my_list_status', b);
            data.ls = { status: r.status, score: r.score, num_episodes_watched: r.num_episodes_watched };
            sv(detKey, data);
            refreshSeen();
            say('✓ Сохранено: ' + r.num_episodes_watched + (total ? '/' + total : '') + ' эп.', true);
          } catch (e) { say(e.message, false); }
        });
      }
      let timer;
      const saveLater = () => { state.dirty = true; clearTimeout(timer); timer = setTimeout(save, 700); };

      function updateMark() {
        const n = currentEp();
        const off = parseInt(offset.value, 10) || 0;
        if (n == null) { markBtn.disabled = true; markBtn.textContent = 'Выберите серию в плеере'; return; }
        markBtn.disabled = false;
        markBtn.textContent = '✓ Серия ' + n + ' просмотрена' + (off ? ' (на MAL: ' + (n - off) + ')' : '');
        if (total && n - off > total) {
          hint.className = 'mal-msg mal-err';
          hint.textContent = 'На MAL всего ' + total + ' эп., а у вас серия ' + (n - off) + ' — возможно, нужен сдвиг.';
          det.open = true;
        } else hint.textContent = '';
      }

      markBtn.addEventListener('click', () => {
        const n = currentEp();
        if (n == null) return;
        const m = n - (parseInt(offset.value, 10) || 0);
        if (m < 1) { say('Номер на MAL получился ' + m + ' — проверьте сдвиг.', false); det.open = true; return; }
        if (total && m > total) { say('На MAL всего ' + total + ' эп. — проверьте сдвиг.', false); det.open = true; return; }
        if (m < (parseInt(watched.value, 10) || 0) && !confirm('Это меньше текущего прогресса (' + watched.value + '). Уменьшить?')) return;
        watched.value = m;
        normalize();
        clearTimeout(timer);
        save();
      });

      statusSel.addEventListener('change', save);
      scoreSel.addEventListener('change', save);
      watched.addEventListener('change', () => { normalize(); saveLater(); });
      offset.addEventListener('change', () => { sv(offKey, parseInt(offset.value, 10) || 0); updateMark(); refreshSeen(); });
      epListeners.length = 0;
      epListeners.push(updateMark, refreshSeen);
      updateMark();
      refreshSeen();

      const step = (d) => () => { watched.value = (parseInt(watched.value, 10) || 0) + d; normalize(); saveLater(); };

      track.textContent = '';
      track.append(
        h('div', { class: 'mal-row' }, markBtn, msg),
        h('div', { class: 'mal-row' },
          'Статус', statusSel, 'Оценка', scoreSel, 'Серий',
          h('button', { class: 'mal-btn ghost', text: '−', onclick: step(-1) }),
          watched,
          h('button', { class: 'mal-btn ghost', text: '+', onclick: step(1) }),
          total ? '/ ' + total : ''),
        det);
    }

    async function renderChosen(id) {
      body.textContent = '';
      track.textContent = '';
      const link = h('a', { href: 'https://myanimelist.net/anime/' + id, target: '_blank', rel: 'noopener', text: 'MAL #' + id });
      body.append(h('div', { class: 'mal-row' }, link,
        h('button', { class: 'mal-btn ghost', text: 'Сменить', onclick: () => { dv(mapKey); render(); } })));
      const setTitle = (d) => { link.textContent = d.title + ' (' + (d.type || '?') + ', ' + (d.total ? d.total : '?') + ' эп.)'; };

      if (!GM_getValue('mal_client_id')) {
        track.append(h('div', { class: 'mal-row' }, 'Чтобы отмечать серии отсюда, подключите MAL: ',
          h('button', { class: 'mal-btn', text: 'Ввести Client ID', onclick: setupClientId })));
        return;
      }
      if (!GM_getValue('mal_tok')) {
        track.append(h('div', { class: 'mal-row' }, h('button', { class: 'mal-btn', text: 'Войти в MAL', onclick: login })));
        return;
      }

      const detKey = 'det:' + id;
      const state = { dirty: false };
      const cached = GM_getValue(detKey);
      if (cached) { setTitle(cached); buildTracker(id, cached, state); }
      else track.textContent = 'Загружаю ваш список…';

      try {
        const d = await malApi('GET', '/anime/' + id + '?fields=title,media_type,num_episodes,my_list_status');
        const data = { title: d.title, type: (d.media_type || '').toUpperCase(), total: d.num_episodes || 0, ls: d.my_list_status || {} };
        sv(detKey, data);
        setTitle(data);
        if (!state.dirty) buildTracker(id, data, state);
      } catch (e) {
        if (!cached) {
          track.textContent = '';
          track.append(h('div', { class: 'mal-msg mal-err', text: e.message === 'not-auth' ? 'Нужно заново войти в MAL (меню Tampermonkey → MAL: войти).' : e.message }));
        }
      }
    }

    /* ---------- запуск ---------- */
    function render() {
      epListeners.length = 0;
      clearSeen();
      track.textContent = '';
      const id = GM_getValue(mapKey);
      if (id) renderChosen(id); else renderCandidates();
    }
    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', main);
  else main();
})();
