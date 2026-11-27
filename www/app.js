'use strict';
/* Album Dex — PWA cartunesco, sem dependências (OCR carregado sob demanda). */
const API = 'https://api.pokemontcg.io/v2';
const SEL = 'id,name,number,rarity,set,images,tcgplayer,cardmarket';
const OCR_JS = 'vendor/tesseract.min.js'; // OCR embutido no app (funciona offline)
const SPR = 'https://cdn.jsdelivr.net/gh/PokeAPI/sprites@master/sprites/pokemon/';
const art = id => `${SPR}other/official-artwork/${id}.png`;
const thumb = id => `${SPR}${id}.png`;
const DEX_URL = 'https://cdn.jsdelivr.net/gh/PokeAPI/api-data@master/data/api/v2/pokemon-species/index.json';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const memStore = {};
const LS_OK = (() => { try { localStorage.setItem('_t', '1'); localStorage.removeItem('_t'); return true; } catch { return false; } })();
const LS = {
  get(k, d) { try { const v = LS_OK ? localStorage.getItem(k) : memStore[k] ?? null; return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { const j = JSON.stringify(v); if (LS_OK) localStorage.setItem(k, j); else memStore[k] = j; return true; } catch { toast('Sem espaço para salvar!'); return false; } }
};

let col = LS.get('col', {});            // id -> carta + qty
let nicks = LS.get('nicks', {});        // id -> apelido
let prefs = Object.assign({ theme: 'fogo', trainer: '', mascot: 25, bg: {}, titles: {} }, LS.get('prefs', {}));
const known = {};
let setsCache = LS.get('sets', null);
let view = 'col', current = null;
const mem = { setCards: {} };
const THEMES = [['fogo', 'Fogo', '#ff5a3c'], ['agua', 'Água', '#2f8cff'], ['planta', 'Planta', '#3fb950'], ['eletrico', 'Elétrico', '#f5a800'], ['psiquico', 'Psíquico', '#a45cf0'], ['noite', 'Noite', '#1a1d3f']];

const BALL = (c = '') => `<svg class="ball ${c}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="#fff" stroke="#2a1a3a" stroke-width="7"/><path d="M4 50a46 46 0 0 1 92 0z" fill="#ff4b3e" stroke="#2a1a3a" stroke-width="7" stroke-linejoin="round"/><path d="M4 50h92" stroke="#2a1a3a" stroke-width="9"/><circle cx="50" cy="50" r="15" fill="#fff" stroke="#2a1a3a" stroke-width="7"/><circle cx="50" cy="50" r="6" fill="#fff" stroke="#2a1a3a" stroke-width="3"/></svg>`;
const CARDBACK = `<svg viewBox="0 0 245 342" preserveAspectRatio="none"><defs><radialGradient id="bg" cx="50%" cy="45%" r="70%"><stop offset="0" stop-color="#4f86ff"/><stop offset="1" stop-color="#14286e"/></radialGradient></defs><rect width="245" height="342" fill="url(#bg)"/><rect x="10" y="10" width="225" height="322" rx="14" fill="none" stroke="#ffcb05" stroke-width="5"/><g fill="#ffffff" fill-opacity=".18"><circle cx="122" cy="171" r="104"/><circle cx="122" cy="171" r="82"/></g><g transform="translate(62 111) scale(1.2)"><circle cx="50" cy="50" r="46" fill="#fff" stroke="#14286e" stroke-width="7"/><path d="M4 50a46 46 0 0 1 92 0z" fill="#ff4b3e" stroke="#14286e" stroke-width="7" stroke-linejoin="round"/><path d="M4 50h92" stroke="#14286e" stroke-width="9"/><circle cx="50" cy="50" r="15" fill="#fff" stroke="#14286e" stroke-width="7"/><circle cx="50" cy="50" r="6" fill="#fff" stroke="#14286e" stroke-width="3"/></g><text x="122" y="62" text-anchor="middle" font-family="Bangers,Impact,sans-serif" font-size="34" fill="#ffcb05" stroke="#14286e" stroke-width="2" paint-order="stroke" letter-spacing="2">ALBUM</text><text x="122" y="305" text-anchor="middle" font-family="Bangers,Impact,sans-serif" font-size="30" fill="#ffcb05" stroke="#14286e" stroke-width="2" paint-order="stroke" letter-spacing="3">DEX</text><g fill="#ffcb05"><path d="M30 60l4 9 9 4-9 4-4 9-4-9-9-4 9-4z"/><path d="M215 285l4 9 9 4-9 4-4 9-4-9-9-4 9-4z"/><path d="M212 70l3 7 7 3-7 3-3 7-3-7-7-3 7-3z"/><path d="M33 278l3 7 7 3-7 3-3 7-3-7-7-3 7-3z"/></g></svg>`;

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 2200); }
const save = () => LS.set('col', col);
const savePrefs = () => LS.set('prefs', prefs);
const saveNicks = () => LS.set('nicks', nicks);

/* ---------- API com tentativas (a pokemontcg.io oscila bastante) ---------- */
async function api(path, tries = 4) {
  const key = LS.get('apikey', '');
  let last;
  if (!navigator.onLine) tries = 1;
  for (let i = 0; i < tries; i++) {
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 30000);
    try {
      const r = await fetch(API + path, { signal: ctl.signal, headers: key ? { 'X-Api-Key': key } : {} });
      clearTimeout(to);
      if (r.ok) return await r.json();
      last = new Error('Servidor respondeu ' + r.status);
      if (r.status === 400 || r.status === 404) throw last;
    } catch (e) { clearTimeout(to); last = e; if (/respondeu (400|404)/.test(e.message)) throw e; }
    await new Promise(r => setTimeout(r, 800 * (i + 1)));
  }
  throw new Error(!navigator.onLine ? 'Sem internet, e esses dados ainda não foram salvos no aparelho. Conecte-se uma vez para baixá-los.' : 'Não consegui falar com o servidor de cartas. Verifique a internet e tente de novo. (' + (last?.message || '') + ')');
}
function priceOf(c) {
  const tp = c.tcgplayer?.prices;
  if (tp) for (const k of Object.keys(tp)) { const v = tp[k]?.market ?? tp[k]?.mid; if (v) return { price: v, cur: 'USD' }; }
  const cm = c.cardmarket?.prices, v = cm?.averageSellPrice ?? cm?.trendPrice;
  return v ? { price: v, cur: 'EUR' } : { price: null, cur: null };
}
function slim(c) {
  const p = priceOf(c);
  const o = { id: c.id, name: c.name, number: c.number, rarity: c.rarity || '', setId: c.set?.id, setName: c.set?.name, total: c.set?.printedTotal, img: c.images?.small || '', imgL: c.images?.large || '', price: p.price, cur: p.cur };
  known[o.id] = Object.assign(known[o.id] || {}, o);
  return known[o.id];
}
const money = (v, cur) => v == null ? '' : (cur === 'EUR' ? '€ ' : 'US$ ') + v.toFixed(2);

/* ---------- Pokédex (para escolher Pokémon de fundo/mascote) ---------- */
const pretty = n => n.split('-').map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
async function getDex() {
  let d = LS.get('dex', null); if (d && d.length > 1000) return d;
  const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 30000);
  try {
    const r = await fetch(DEX_URL, { signal: ctl.signal }); if (!r.ok) throw new Error('Pokédex indisponível (' + r.status + ')');
    d = (await r.json()).results.map(x => [+x.url.match(/species\/(\d+)/)[1], x.name]);
    LS.set('dex', d); return d;
  } catch (e) { throw new Error('Não consegui carregar a lista de Pokémon. Verifique a internet.'); } finally { clearTimeout(to); }
}

/* ---------- Coleção ---------- */
const qtyOf = id => col[id]?.qty || 0;
const dispName = c => nicks[c.id] ? '⭐ ' + nicks[c.id] : c.name;
function change(id, d) {
  const c = known[id]; if (!c) return;
  const q = Math.max(0, qtyOf(id) + d);
  if (q === 0) delete col[id]; else col[id] = { ...c, qty: q };
  save(); refreshTile(id); stats();
  if (d > 0) { pf(c.img); pf(c.imgL); }
  const mq = $('#mq'); if (mq && mq.dataset.id === id) mq.textContent = q;
  if (view === 'set') updateSetBanner();
}
function refreshTile(id) {
  document.querySelectorAll(`[data-tile="${CSS.escape(id)}"]`).forEach(t => { const q = qtyOf(id); t.classList.toggle('own', q > 0); t.querySelector('.qty b').textContent = q; });
}
function totals() {
  let uniq = 0, cards = 0; const val = { USD: 0, EUR: 0 };
  for (const c of Object.values(col)) { uniq++; cards += c.qty; if (c.price) val[c.cur] += c.price * c.qty; }
  return { uniq, cards, val };
}
const valueText = val => [val.USD ? money(val.USD, 'USD') : '', val.EUR ? money(val.EUR, 'EUR') : ''].filter(Boolean).join(' + ') || '—';
function stats() { const t = totals(); $('#stats').textContent = (navigator.onLine ? '' : '📴 offline · ') + `${t.uniq} diferentes · ${t.cards} cartas · ${valueText(t.val)}`; }

function tile(c, showSet) {
  const q = qtyOf(c.id), nk = nicks[c.id];
  return `<div class="tile ${q ? 'own' : ''}" data-tile="${esc(c.id)}">
    <img loading="lazy" src="${esc(c.img)}" alt="${esc(c.name)}"><span class="ob">${BALL()}</span>
    <div class="meta"><span class="nm">${esc(dispName(c))}</span><span class="sub">#${esc(c.number)}${nk ? ' · ' + esc(c.name) : showSet ? ' · ' + esc(c.setName) : ''}</span>${c.price ? `<span class="pr">${money(c.price, c.cur)}</span>` : '<span class="sub">&nbsp;</span>'}</div>
    <div class="qty"><button data-act="dec" data-id="${esc(c.id)}" aria-label="Tirar uma">−</button><b>${q}</b><button data-act="inc" data-id="${esc(c.id)}" aria-label="Pôr uma">+</button></div></div>`;
}
const loading = m => `<p class="ld">${BALL()}<span>${esc(m)}</span></p>`;
const byNum = (a, b) => (parseInt(a.number) || 0) - (parseInt(b.number) || 0) || String(a.number).localeCompare(String(b.number));
const mascotImg = () => `<img src="${art(prefs.mascot)}" alt="" onerror="this.style.display='none'">`;

/* ---------- Visual: tema, mascote, Pokémon de fundo ---------- */
function applyPrefs() {
  document.documentElement.dataset.theme = prefs.theme;
  const m = THEMES.find(t => t[0] === prefs.theme);
  document.querySelector('meta[name=theme-color]').content = prefs.theme === 'noite' ? '#1a1d3f' : m?.[2] || '#ff5a3c';
  $('#title').textContent = prefs.trainer ? `Album Dex de ${prefs.trainer}` : 'Album Dex';
  const mas = $('#mascot'); mas.style.display = ''; mas.src = art(prefs.mascot);
}
const albumKey = () => view === 'set' && current ? current.id : 'all';
function applyBg() {
  const id = prefs.bg[albumKey()], el = $('#bgpoke');
  el.classList.toggle('on', !!id);
  if (id) el.style.backgroundImage = `url(${art(id)})`;
}

/* ---------- Janelas (sheets) ---------- */
function closeModal() { $('#modal')?.remove(); document.removeEventListener('keydown', escKey); }
const escKey = e => e.key === 'Escape' && closeModal();
function openModal(cls, inner) {
  closeModal();
  const m = document.createElement('div'); m.id = 'modal'; m.className = 'modal ' + cls; m.innerHTML = inner;
  m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-close]')) closeModal(); });
  document.body.appendChild(m); document.addEventListener('keydown', escKey); return m;
}
const sheet = inner => openModal('sheetwrap', `<div class="sheet"><button class="x" data-close aria-label="Fechar">✕</button>${inner}</div>`);

async function pickPokemon(cb, allowNone = true) {
  sheet(`<h3>Escolha um Pokémon</h3><input id="pq" type="search" placeholder="Buscar (ex: pikachu, charizard, 150)…" autocomplete="off"><div id="pg" class="pgrid">${loading('Carregando Pokédex…')}</div>${allowNone ? '<button class="btn sec" id="pnone">Sem Pokémon</button>' : ''}`);
  const pg = $('#pg'); let dex;
  try { dex = await getDex(); } catch (e) { pg.innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
  let shown = 60, q = '';
  const draw = () => {
    const l = dex.filter(([id, n]) => !q || n.includes(q) || String(id) === q);
    pg.innerHTML = l.slice(0, shown).map(([id, n]) => `<button class="pk" data-pk="${id}"><img loading="lazy" src="${thumb(id)}" alt=""><span>${esc(pretty(n))}</span></button>`).join('') + (l.length > shown ? '<button class="btn sec" id="more">Mostrar mais</button>' : '') + (l.length ? '' : '<p class="mut">Nenhum Pokémon encontrado.</p>');
  };
  draw();
  $('#pq').oninput = e => { q = e.target.value.trim().toLowerCase(); shown = 60; draw(); };
  pg.onclick = e => { if (e.target.closest('#more')) { shown += 90; draw(); return; } const b = e.target.closest('[data-pk]'); if (b) { closeModal(); cb(+b.dataset.pk); } };
  const none = $('#pnone'); if (none) none.onclick = () => { closeModal(); cb(null); };
}

function personalize(key, def, st = {}) {
  let sel = 'sel' in st ? st.sel : (prefs.bg[key] ?? null);
  const title = 'title' in st ? st.title : (prefs.titles[key] || '');
  sheet(`<h3>🎨 Personalizar álbum</h3>
    <label>Nome do álbum</label><input id="pt" type="text" maxlength="30" value="${esc(title)}" placeholder="${esc(def)}">
    <label>Pokémon de fundo</label>
    <div class="row"><div class="pprev" id="pprev"></div><div><button class="btn" id="ppick">Escolher Pokémon</button><button class="btn sec" id="prm">Sem fundo</button></div></div>
    <button class="btn red" id="psave">Salvar</button>`);
  const prev = () => { $('#pprev').innerHTML = sel ? `<img src="${art(sel)}" alt="">` : '<span class="mut">nenhum</span>'; };
  prev();
  $('#ppick').onclick = () => { const t = $('#pt').value; pickPokemon(id => personalize(key, def, { sel: id, title: t }), false); };
  $('#prm').onclick = () => { sel = null; prev(); };
  $('#psave').onclick = () => {
    const t = $('#pt').value.trim();
    if (t) prefs.titles[key] = t; else delete prefs.titles[key];
    if (sel) prefs.bg[key] = sel; else delete prefs.bg[key];
    savePrefs(); closeModal(); applyBg(); refreshAlbum(); toast('Álbum personalizado!');
  };
}
function refreshAlbum() { if (view === 'set') updateSetBanner(); else if (view === 'col') vCol($('#q')?.value || ''); }

/* ---------- Carta ampliada em 3D ---------- */
function openCard(id) {
  const c = known[id]; if (!c) return;
  const m = openModal('', `<div class="cm"><button class="x" data-close aria-label="Fechar">✕</button>
    <div class="stage" id="stage"><div class="c3d" id="c3d"><div class="face front"><img src="${esc(c.imgL || c.img)}" data-alt="${esc(c.img)}" alt="${esc(c.name)}" draggable="false"><div class="shine"></div></div><div class="face back">${CARDBACK}</div></div></div>
    <div class="hintb">👆 Arraste para girar · toque na carta para virar</div>
    <div class="cinfo">
      <div class="cname">${esc(c.name)}</div>
      <div class="chips"><span class="chip">#${esc(c.number)}</span><span class="chip y">${esc(c.setName || '')}</span>${c.rarity ? `<span class="chip">${esc(c.rarity)}</span>` : ''}${c.price ? `<span class="chip g">${money(c.price, c.cur)}</span>` : ''}</div>
      <label for="nick">⭐ Apelido do Pokémon</label>
      <input id="nick" type="text" maxlength="24" placeholder="Ex: Fumaça, Raio, Docinho…" value="${esc(nicks[id] || '')}">
      <label>Quantas eu tenho</label>
      <div class="qty"><button data-act="dec" data-id="${esc(id)}">−</button><b id="mq" data-id="${esc(id)}">${qtyOf(id)}</b><button data-act="inc" data-id="${esc(id)}">+</button></div>
      <button class="btn sec" id="flip">🔄 Virar carta</button>
    </div></div>`);
  const el = $('#c3d'), st = $('#stage'); let ry = -100, rx = 0, drag = false, moved = 0, lx = 0, ly = 0;
  const set = () => { el.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg)`; el.style.setProperty('--sh', (50 + Math.sin(ry * Math.PI / 180) * 60 + rx) + '%'); };
  const snap = (flip) => { el.classList.add('snap'); ry = Math.round(ry / 180) * 180 + (flip ? 180 : 0); rx = 0; set(); };
  set(); requestAnimationFrame(() => requestAnimationFrame(() => { el.classList.add('snap'); ry = 0; set(); }));
  st.onpointerdown = e => { drag = true; moved = 0; lx = e.clientX; ly = e.clientY; el.classList.remove('snap'); st.setPointerCapture(e.pointerId); };
  st.onpointermove = e => { if (!drag) return; const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY; moved += Math.abs(dx) + Math.abs(dy); ry += dx * .6; rx = Math.max(-30, Math.min(30, rx - dy * .3)); set(); };
  st.onpointerup = st.onpointercancel = () => { if (!drag) return; drag = false; snap(moved < 6); };
  $('#flip').onclick = () => snap(true);
  $('#nick').oninput = e => {
    const v = e.target.value.trim(); if (v) nicks[id] = v; else delete nicks[id]; saveNicks();
    document.querySelectorAll(`[data-tile="${CSS.escape(id)}"]`).forEach(t => { t.querySelector('.nm').textContent = dispName(c); t.querySelector('.sub').textContent = '#' + c.number + (v ? ' · ' + c.name : c.setName && view === 'col' ? ' · ' + c.setName : ''); });
  };
}

/* ---------- Telas ---------- */
function show(v) {
  view = v; current = null; closeModal();
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === v || (v === 'set' && b.dataset.tab === 'sets')));
  applyBg();
  ({ col: vCol, sets: vSets, add: vAdd, more: vMore }[v] || vCol)();
  scrollTo(0, 0);
}

function vCol(q = '') {
  const ql = q.toLowerCase();
  const list = Object.values(col).filter(c => !q || (c.name + ' ' + c.setName + ' ' + (nicks[c.id] || '')).toLowerCase().includes(ql))
    .sort((a, b) => (a.setName || '').localeCompare(b.setName || '') || byNum(a, b));
  const t = totals();
  $('#view').innerHTML = `<div class="banner"><div class="top"><h2>${esc(prefs.titles.all || 'Minha coleção')}</h2><button class="btn small" data-pz="all" data-def="Minha coleção">🎨 Personalizar</button></div>
      <div class="chips"><span class="chip y">${t.uniq} diferentes</span><span class="chip">${t.cards} cartas</span><span class="chip g">${esc(valueText(t.val))}</span></div></div>
    <input id="q" type="search" placeholder="🔎 Buscar na minha coleção (nome, set ou apelido)…" value="${esc(q)}">
    ${list.length ? `<div class="grid" id="g" style="margin-top:12px">${list.map(c => tile(c, true)).join('')}</div>` :
      `<div class="box empty">${mascotImg()}<h3>${t.uniq ? 'Nada encontrado' : 'Seu álbum está vazio!'}</h3><p class="mut">Toque em <b>Adicionar</b> para buscar ou fotografar cartas, ou abra <b>Sets</b> e marque as que você tem.</p></div>`}`;
  list.forEach(c => known[c.id] = known[c.id] || c);
  const inp = $('#q'); inp.oninput = () => { clearTimeout(vCol.h); vCol.h = setTimeout(() => { vCol(inp.value); const n = $('#q'); n.focus(); n.setSelectionRange(99, 99); }, 250); };
}

async function getSets() {
  if (setsCache && Date.now() - setsCache.at < 7 * 864e5) return setsCache.list;
  try {
    const r = await api('/sets?orderBy=-releaseDate&select=id,name,series,printedTotal,total,releaseDate,images');
    setsCache = { at: Date.now(), list: r.data }; LS.set('sets', setsCache); return r.data;
  } catch (e) { if (setsCache) return setsCache.list; throw e; }
}
async function vSets(filter = '') {
  const v = $('#view');
  if (!filter) v.innerHTML = loading('Carregando coleções (sets)…');
  let sets;
  try { sets = await getSets(); } catch (e) { v.innerHTML = `<p class="err">${esc(e.message)}</p><button class="btn" id="retry">Tentar de novo</button>`; $('#retry').onclick = () => vSets(); return; }
  if (view !== 'sets') return;
  const own = {}; for (const c of Object.values(col)) own[c.setId] = (own[c.setId] || 0) + 1;
  const f = filter.toLowerCase();
  const shown = sets.filter(s => !f || ((prefs.titles[s.id] || '') + ' ' + s.name + ' ' + s.series).toLowerCase().includes(f));
  let html = `<input id="q" type="search" placeholder="🔎 Buscar set (ex: Base, Scarlet, 151)…" value="${esc(filter)}">`, ser = null;
  for (const s of shown) {
    if (s.series !== ser) { if (ser !== null) html += '</div>'; ser = s.series; html += `<div class="series">${esc(ser)}</div><div class="sets">`; }
    const n = own[s.id] || 0, pc = s.total ? Math.min(100, n / s.total * 100) : 0;
    html += `<div class="set" data-set="${esc(s.id)}"><img loading="lazy" src="${esc(s.images?.logo || '')}" alt=""><div class="nm">${esc(prefs.titles[s.id] || s.name)}</div><div class="bar sbar"><div style="width:${pc}%"></div></div><div class="mut"><b>${n}</b>/${s.total}</div></div>`;
  }
  v.innerHTML = html + (shown.length ? '</div>' : '<p class="mut">Nenhum set encontrado.</p>');
  const inp = $('#q'); inp.oninput = () => { clearTimeout(vSets.h); vSets.h = setTimeout(() => { vSets(inp.value).then(() => { const n = $('#q'); n.focus(); n.setSelectionRange(99, 99); }); }, 250); };
}

async function loadSetCards(id, force = false) {
  if (!force && mem.setCards[id]) return mem.setCards[id];
  if (!force) {
    const d = await idb.get(id);
    if (d?.cards?.length) { d.cards.forEach(c => known[c.id] = Object.assign(known[c.id] || {}, c)); return (mem.setCards[id] = d.cards.map(c => known[c.id])); }
  }
  let all = [], page = 1;
  for (;;) {
    const r = await api(`/cards?q=set.id:${id}&orderBy=number&pageSize=250&page=${page}&select=${SEL}`);
    all = all.concat(r.data.map(slim));
    if (all.length >= r.totalCount || !r.data.length) break;
    page++;
  }
  all.sort(byNum);
  return (mem.setCards[id] = all);
}
async function openSet(id) {
  view = 'set'; current = { id, only: false };
  const s = (setsCache?.list || []).find(x => x.id === id);
  current.def = s?.name || id; current.series = s?.series || '';
  const v = $('#view');
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === 'sets'));
  v.innerHTML = `<button class="back" data-tab="sets">‹ Voltar aos sets</button>${loading('Abrindo o álbum…')}`;
  applyBg(); scrollTo(0, 0);
  let cards;
  try { cards = await loadSetCards(id); } catch (e) { v.innerHTML = `<button class="back" data-tab="sets">‹ Voltar</button><p class="err">${esc(e.message)}</p><button class="btn" id="retry">Tentar de novo</button>`; $('#retry').onclick = () => openSet(id); return; }
  if (view !== 'set' || current?.id !== id) return;
  current.cards = cards;
  v.innerHTML = `<button class="back" data-tab="sets">‹ Voltar aos sets</button><div class="banner" id="sb"></div>
    <div id="dlrow" style="margin-bottom:8px"></div><label class="chk"><input type="checkbox" id="only"> Mostrar só as que faltam</label><div class="grid" id="g"></div>`;
  $('#only').onchange = e => { current.only = e.target.checked; drawSetGrid(); };
  drawSetGrid(); updateSetBanner(); renderDl();
}
function drawSetGrid() {
  const list = current.only ? current.cards.filter(c => !qtyOf(c.id)) : current.cards;
  $('#g').innerHTML = list.map(c => tile(c)).join('') || `<div class="box empty">${mascotImg()}<h3>Álbum completo! 🎉</h3></div>`;
}
function updateSetBanner() {
  if (!current?.cards || !$('#sb')) return;
  const n = current.cards.filter(c => qtyOf(c.id)).length, t = current.cards.length, pc = t ? n / t * 100 : 0;
  $('#sb').innerHTML = `<div class="top"><div><h2>${esc(prefs.titles[current.id] || current.def)}</h2><div class="mut">${esc(current.series)}</div></div><button class="btn small" data-pz="${esc(current.id)}" data-def="${esc(current.def)}">🎨 Personalizar</button></div>
    <div class="bar"><div style="width:${pc}%"></div></div><div class="chips"><span class="chip y">${n} de ${t}</span><span class="chip g">${Math.round(pc)}%</span><span class="chip">faltam ${t - n}</span></div>`;
}

/* ---------- Adicionar: busca manual + foto ---------- */
function vAdd() {
  $('#view').innerHTML = `
    <div class="box"><h3>📷 Adicionar por foto</h3>
      <p class="mut">Tire uma foto da carta inteira, de frente, bem iluminada e sem reflexo. O app lê o nome e o número (ex: 025/165) e sugere as cartas.</p>
      <label class="btn red" style="margin-bottom:0">Tirar foto / escolher imagem
        <input id="photo" type="file" accept="image/*" capture="environment" hidden></label>
      <img id="pv" class="pv" hidden alt="" style="margin-top:12px">
      <div id="ocrstat" class="mut"></div></div>
    <div class="box"><h3>🔎 Buscar manualmente</h3>
      <input id="sn" type="search" placeholder="Nome da carta (ex: Charizard)" autocomplete="off">
      <div class="row"><input id="snum" type="search" inputmode="numeric" placeholder="Número (ex: 4)"><input id="stot" type="search" inputmode="numeric" placeholder="Total do set (ex: 102)"></div>
      <button class="btn" id="go">Buscar</button></div>
    <div id="res"></div>`;
  $('#go').onclick = () => search($('#sn').value, $('#snum').value, $('#stot').value);
  $('#sn').onkeydown = e => { if (e.key === 'Enter') $('#go').click(); };
  $('#photo').onchange = e => e.target.files[0] && scan(e.target.files[0]);
}
const cleanQ = s => String(s).replace(/["\\*:()]/g, ' ').replace(/\s+/g, ' ').trim();
function showCards(out, cards, note, extra) { out.innerHTML = (note || '') + `<div class="grid" id="rg">${cards.map(c => tile(c, true)).join('')}</div>` + (extra || ''); }
async function localSearch(name, num, tot) {
  const n = name.toLowerCase(), all = await idb.all();
  return all.flatMap(x => x.cards).filter(c => (!n || c.name.toLowerCase().includes(n) || (nicks[c.id] || '').toLowerCase().includes(n)) && (!num || String(c.number).replace(/^0+/, '') === num) && (!tot || String(c.total) === tot))
    .slice(0, 36).map(c => (known[c.id] = Object.assign(known[c.id] || {}, c)));
}
async function search(name, num, tot, into = '#res') {
  name = cleanQ(name || ''); num = String(num || '').replace(/\D/g, '').replace(/^0+(?=\d)/, ''); tot = String(tot || '').replace(/\D/g, '');
  const out = $(into);
  if (!name && !num) { out.innerHTML = '<p class="mut">Digite um nome ou número.</p>'; return; }
  const local = async why => { const l = await localSearch(name, num, tot); if (!l.length) return false; showCards(out, l, `<p class="mut">${why} Mostrando cartas dos sets baixados.</p>`); return true; };
  if (!navigator.onLine) { if (!(await local('Sem internet.'))) out.innerHTML = '<p class="mut">Sem internet e nada encontrado nos sets baixados. Em <b>Sets</b>, abra um set e toque em "Baixar este set" para buscar offline.</p>'; return; }
  const parts = [];
  if (name) parts.push(`name:"${name}*"`);
  if (num) parts.push(`number:${num}`);
  if (tot) parts.push(`(set.printedTotal:${tot} OR set.total:${tot})`);
  const run = p => api(`/cards?q=${encodeURIComponent(p.join(' '))}&orderBy=-set.releaseDate&pageSize=36&select=${SEL}`);
  out.innerHTML = loading('Buscando…');
  try {
    let r = await run(parts), note = '';
    const first = name.split(' ')[0];
    if (!r.data.length && name.includes(' ') && first.length > 2) { parts[0] = `name:"${first}*"`; r = await run(parts); }
    if (!r.data.length && name && (num || tot)) { r = await run([`name:"${name}*"`]); note = '<p class="mut">Não achei com esse número; mostrando só pelo nome.</p>'; }
    if (!r.data.length) { out.innerHTML = '<p class="mut">Nenhuma carta encontrada. Ajuste o nome/número e tente de novo.</p>'; return; }
    showCards(out, r.data.map(slim), note, r.totalCount > r.data.length ? `<p class="mut">Mostrando ${r.data.length} de ${r.totalCount}. Refine a busca para ver outras.</p>` : '');
  } catch (e) { if (!(await local('Servidor indisponível.'))) out.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}

/* OCR */
function loadOcr() {
  return new Promise((ok, no) => {
    if (window.Tesseract) return ok();
    const s = document.createElement('script'); s.src = OCR_JS; s.onload = ok; s.onerror = () => no(new Error('Não consegui carregar o leitor de texto (OCR).'));
    document.head.appendChild(s);
  });
}
function crop(img, y0, y1, maxW = 1400) {
  const sw = img.naturalWidth || img.width, sh = img.naturalHeight || img.height;
  const sy = Math.round(sh * y0), shh = Math.round(sh * (y1 - y0));
  const sc = Math.min(2, maxW / sw), c = document.createElement('canvas');
  c.width = Math.round(sw * sc); c.height = Math.round(shh * sc);
  const x = c.getContext('2d'); x.filter = 'grayscale(1) contrast(1.4)'; x.drawImage(img, 0, sy, sw, shh, 0, 0, c.width, c.height);
  return c;
}
function parseOcr(top, bottom, full) {
  const all = [bottom, full, top].join('\n');
  let num = '', tot = '';
  const m = all.match(/(\d{1,3})\s*[\/|\\]\s*(\d{2,3})/);
  if (m) { num = m[1]; tot = m[2]; }
  const bad = /^(basic|stage|pok[eé]mon|trainer|item|supporter|energy|hp|v?max|vstar|tool|stadium|evolves|put|mega|break|restored|lv\.?|ex|gx)$/i;
  let name = '';
  for (const line of top.split('\n')) {
    const words = line.replace(/[^A-Za-zÀ-ÿ'’.\- ]/g, ' ').split(/\s+/).filter(w => w.length > 1 && !bad.test(w));
    if (words.join('').length >= 3) { name = words.filter((w, i) => i === 0 || w.length >= 3).slice(0, 3).join(' '); break; }
  }
  return { name, num, tot };
}
async function scan(file) {
  const st = $('#ocrstat'), res = $('#res'), pv = $('#pv');
  const url = URL.createObjectURL(file); pv.src = url; pv.hidden = false; res.innerHTML = '';
  try {
    st.innerHTML = loading('Preparando o leitor de texto…');
    await loadOcr();
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Não consegui abrir a imagem.')); i.src = url; });
    const worker = await Tesseract.createWorker('eng', 1, { workerPath: 'vendor/worker.min.js', corePath: 'vendor', langPath: 'vendor/lang', workerBlobURL: false, logger: m => { if (m.status === 'recognizing text') st.innerHTML = loading('Lendo a carta… ' + Math.round(m.progress * 100) + '%'); } });
    await worker.setParameters({ tessedit_pageseg_mode: '6' });
    const top = (await worker.recognize(crop(img, 0, 0.16))).data.text;
    const bottom = (await worker.recognize(crop(img, 0.86, 1))).data.text;
    let full = '';
    if (!/\d{1,3}\s*[\/|\\]\s*\d{2,3}/.test(bottom)) { await worker.setParameters({ tessedit_pageseg_mode: '3' }); full = (await worker.recognize(crop(img, 0, 1, 1600))).data.text; }
    await worker.terminate();
    const p = parseOcr(top, bottom, full);
    st.innerHTML = '';
    res.innerHTML = `<div class="box"><h3>Li na carta</h3><p class="mut">Corrija se precisar e toque em Buscar.</p>
      <input id="on" type="search" value="${esc(p.name)}" placeholder="Nome"><div class="row"><input id="onum" type="search" inputmode="numeric" value="${esc(p.num)}" placeholder="Número"><input id="otot" type="search" inputmode="numeric" value="${esc(p.tot)}" placeholder="Total do set"></div>
      <button class="btn" id="ogo">Buscar</button></div><div id="ores"></div>`;
    const go = () => search($('#on').value, $('#onum').value, $('#otot').value, '#ores');
    $('#ogo').onclick = go; if (p.name || p.num) go(); else $('#ores').innerHTML = '<p class="mut">Não consegui ler. Tente outra foto, mais perto e sem reflexo, ou use a busca manual.</p>';
  } catch (e) { st.innerHTML = `<span class="err">${esc(e.message)}</span>`; }
}

/* ---------- Mais: estilo, backup, preços, chave ---------- */
function download(name, text, type) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); a.remove();
}
function vMore() {
  $('#view').innerHTML = `
    <div class="box"><h3>🎨 Meu estilo</h3>
      <label>Nome do treinador</label><input id="tn" type="text" maxlength="20" placeholder="Ex: Ash" value="${esc(prefs.trainer)}">
      <label>Tema de cores</label>
      <div class="themes">${THEMES.map(([k, n, c]) => `<button class="th ${prefs.theme === k ? 'on' : ''}" data-theme="${k}" style="--c:${c}"><i></i>${n}</button>`).join('')}</div>
      <label>Mascote no topo</label>
      <div class="row"><div class="pprev" id="mprev"><img src="${art(prefs.mascot)}" alt=""></div><button class="btn" id="mpick">Escolher Pokémon</button></div>
      <p class="mut">Cada álbum (set) e a sua coleção têm botão 🎨 para dar nome e escolher um Pokémon de fundo. Toque numa carta para ampliar, girar em 3D e dar apelido.</p></div>
    <div class="box"><h3>📴 Uso offline</h3>
      <p class="mut">O app abre e funciona sem internet, e sua coleção fica salva no aparelho. Cartas que você adiciona ficam com a imagem guardada. Para ver um set inteiro offline, abra-o em Sets e toque em "Baixar este set".</p>
      <div id="offst" class="chip" style="display:inline-block;margin:4px 0"></div>
      <button class="btn" id="offprep">Preparar uso offline</button>
      <button class="btn sec" id="offpersist">Proteger armazenamento</button>
      <button class="btn sec" id="offclear">Liberar espaço (imagens e sets baixados)</button>
      <div id="offmsg" class="mut"></div></div>
    <div class="box"><h3>💾 Backup</h3><p class="mut">Sua coleção fica salva só neste aparelho. Exporte de vez em quando para não perder se trocar de celular ou limpar os dados do navegador.</p>
      <button class="btn" id="exj">Exportar backup (JSON)</button>
      <button class="btn sec" id="exc">Exportar planilha (CSV)</button>
      <label class="btn sec">Importar backup (JSON)<input id="imp" type="file" accept=".json,application/json" hidden></label></div>
    <div class="box"><h3>💲 Preços</h3><p class="mut">Preços vêm da TCGplayer (US$) ou Cardmarket (€) e são só uma estimativa.</p>
      <label class="chk"><input type="checkbox" id="autop" ${prefs.autoPrices !== false ? 'checked' : ''}> Atualizar automaticamente 1x por semana</label>
      <div class="mut" id="pdate"></div>
      <button class="btn sec" id="upr">Atualizar preços agora</button><div id="prs" class="mut"></div></div>
    <div class="box"><h3>🔑 Chave da API (opcional)</h3><p class="mut">Sem chave funciona, mas mais lento. Chave grátis em dev.pokemontcg.io.</p>
      <input id="key" type="password" placeholder="Cole a chave aqui" value="${esc(LS.get('apikey', ''))}">
      <button class="btn sec" id="sk">Salvar chave</button></div>
    <div class="box"><h3>⚠️ Apagar tudo</h3><button class="btn sec" id="clr">Apagar minha coleção</button></div>
    <p class="mut">Dados das cartas: pokemontcg.io · imagens de Pokémon: PokeAPI. App não oficial. Pokémon e as imagens das cartas são marcas da Nintendo/Creatures/GAME FREAK.</p>`;
  initOffline();
  $('#tn').oninput = e => { prefs.trainer = e.target.value.trim(); savePrefs(); applyPrefs(); };
  document.querySelectorAll('.th').forEach(b => b.onclick = () => { prefs.theme = b.dataset.theme; savePrefs(); applyPrefs(); document.querySelectorAll('.th').forEach(x => x.classList.toggle('on', x === b)); });
  $('#mpick').onclick = () => pickPokemon(id => { prefs.mascot = id; savePrefs(); applyPrefs(); $('#mprev').innerHTML = `<img src="${art(id)}" alt="">`; }, false);
  $('#exj').onclick = () => download('colecao-pokemon-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify({ app: 'album-tcg', v: 2, col, nicks, prefs }, null, 1), 'application/json');
  $('#exc').onclick = () => {
    const q = s => '"' + String(s ?? '').replace(/"/g, '""') + '"';
    const rows = [['id', 'nome', 'apelido', 'set', 'numero', 'raridade', 'quantidade', 'preco', 'moeda'].join(',')].concat(Object.values(col).map(c => [c.id, c.name, nicks[c.id] || '', c.setName, c.number, c.rarity, c.qty, c.price ?? '', c.cur ?? ''].map(q).join(',')));
    download('colecao-pokemon.csv', '\ufeff' + rows.join('\n'), 'text/csv');
  };
  $('#imp').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const d = JSON.parse(await f.text()); const c = d.col || d;
      if (typeof c !== 'object' || Object.values(c).some(x => !x.id || !(x.qty > 0))) throw 0;
      if (!confirm(`Importar ${Object.keys(c).length} cartas? Isso SUBSTITUI a coleção atual deste aparelho.`)) return;
      col = c; nicks = d.nicks || {}; if (d.prefs) prefs = Object.assign(prefs, d.prefs);
      save(); saveNicks(); savePrefs(); Object.values(col).forEach(x => known[x.id] = x); applyPrefs(); stats(); toast('Backup importado!'); show('col');
    } catch { toast('Arquivo de backup inválido'); }
  };
  $('#sk').onclick = () => { LS.set('apikey', $('#key').value.trim()); toast('Chave salva'); };
  $('#clr').onclick = () => { if (confirm('Apagar TODA a coleção deste aparelho? Não dá para desfazer.') && confirm('Tem certeza mesmo? Exporte um backup antes se quiser guardar.')) { col = {}; save(); stats(); toast('Coleção apagada'); } };
  $('#upr').onclick = async () => {
    const out = $('#prs'); if (!Object.keys(col).length) { out.textContent = 'Coleção vazia.'; return; }
    try { await refreshPrices(m => out.innerHTML = loading(m)); out.textContent = 'Preços atualizados ✔'; } catch (e) { out.innerHTML = `<span class="err">${esc(e.message)}</span>`; }
    showPriceDate();
  };
  $('#autop').onchange = e => { prefs.autoPrices = e.target.checked; savePrefs(); };
  showPriceDate();
}

/* ---------- Offline ---------- */
const pf = u => { if (u) fetch(u, { mode: 'cors' }).then(r => r.blob()).catch(() => {}); };
async function pool(items, n, fn) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const x = items[i++]; await fn(x); } })); }
const idb = {
  db: null,
  open() { return this.db || (this.db = new Promise((ok, no) => { const r = indexedDB.open('albumdex', 1); r.onupgradeneeded = () => r.result.createObjectStore('sets'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); })); },
  async run(mode, fn) { try { const d = await this.open(); return await new Promise((ok, no) => { const t = d.transaction('sets', mode), q = fn(t.objectStore('sets')); t.oncomplete = () => ok(q && 'result' in q ? q.result : true); t.onerror = () => no(t.error); }); } catch { return undefined; } },
  get(k) { return this.run('readonly', s => s.get(k)); },
  put(k, v) { return this.run('readwrite', s => s.put(v, k)); },
  async all() { return (await this.run('readonly', s => s.getAll())) || []; },
  clear() { return this.run('readwrite', s => s.clear()); }
};
const PH = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 245 342"><rect width="245" height="342" fill="#e9dff5"/><g transform="translate(82 128) scale(.8)"><circle cx="50" cy="50" r="46" fill="#fff" stroke="#2a1a3a" stroke-width="7"/><path d="M4 50a46 46 0 0 1 92 0z" fill="#ff4b3e" stroke="#2a1a3a" stroke-width="7"/><path d="M4 50h92" stroke="#2a1a3a" stroke-width="9"/><circle cx="50" cy="50" r="15" fill="#fff" stroke="#2a1a3a" stroke-width="7"/></g><text x="122" y="290" text-anchor="middle" font-family="sans-serif" font-size="16" fill="#7a5f78">imagem offline</text></svg>');
document.addEventListener('error', e => {
  const i = e.target; if (i.tagName !== 'IMG' || i.dataset.fb || !i.closest('.tile, .cm, .set')) return;
  if (i.dataset.alt && i.dataset.alt !== i.src) { const a = i.dataset.alt; i.dataset.alt = ''; i.src = a; return; }
  i.dataset.fb = 1; i.src = PH;
}, true);
function renderDl() {
  const row = $('#dlrow'); if (!row || !current) return;
  const t = LS.get('dl', {})[current.id];
  row.innerHTML = t ? '<span class="chip g">✔ Salvo para uso offline</span> <button class="btn small sec" id="dl">Atualizar</button>' : `<button class="btn sec" id="dl">⬇️ Baixar este set para usar offline (${current.cards.length} cartas)</button>`;
  $('#dl').onclick = () => downloadSet(current.id);
}
async function downloadSet(id) {
  const btn = $('#dl'); if (!navigator.onLine) { toast('Conecte-se à internet para baixar'); return; }
  btn.disabled = true; btn.textContent = 'Baixando dados…';
  try {
    const cards = await loadSetCards(id, true);
    await idb.put(id, { id, name: current?.def, cards, at: Date.now() });
    let done = 0, ok = 0;
    await pool(cards, 6, async c => { try { const r = await fetch(c.img, { mode: 'cors' }); if (r.ok) { await r.blob(); ok++; } } catch {} btn.textContent = `Baixando imagens ${++done}/${cards.length}`; });
    const dl = LS.get('dl', {}); dl[id] = Date.now(); LS.set('dl', dl);
    toast(ok < cards.length ? `Salvo (${cards.length - ok} imagens falharam; toque em Atualizar)` : 'Set salvo para uso offline ✔');
  } catch (e) { toast('Falhou: ' + e.message.slice(0, 80)); }
  if (view === 'set' && current?.id === id) renderDl();
}
function initOffline() {
  const st = $('#offst');
  const upd = async () => {
    let t = (navigator.onLine ? '🟢 Online' : '📴 Sem internet') + ` · ${Object.keys(LS.get('dl', {})).length} set(s) offline`;
    try { const e = await navigator.storage.estimate(); t += ` · ${(e.usage / 1048576).toFixed(0)} MB usados`; if (await navigator.storage.persisted?.()) t += ' · protegido ✔'; } catch {}
    st.textContent = t;
  };
  upd();
  $('#offprep').onclick = async () => {
    const out = $('#offmsg'); out.innerHTML = loading('Preparando…');
    try {
      await getSets(); await getDex();
      await Promise.all(['vendor/tesseract.min.js', 'vendor/worker.min.js', 'vendor/tesseract-core-simd-lstm.wasm.js', 'vendor/tesseract-core-lstm.wasm.js', 'vendor/lang/eng.traineddata.gz'].map(u => fetch(u).then(r => r.blob())));
      await pool(Array.from({ length: 151 }, (_, i) => i + 1), 8, i => fetch(thumb(i), { mode: 'cors' }).then(r => r.blob()).catch(() => {}));
      out.textContent = 'Pronto! O app, a lista de sets, a Pokédex e o leitor de fotos já funcionam sem internet.';
    } catch (e) { out.innerHTML = `<span class="err">${esc(e.message)}</span>`; }
    upd();
  };
  $('#offpersist').onclick = async () => { let ok = false; try { ok = await navigator.storage.persist(); } catch {} toast(ok ? 'Armazenamento protegido ✔' : 'O navegador não concedeu. Instale o app na tela inicial.'); upd(); };
  $('#offclear').onclick = async () => {
    if (!confirm('Apagar imagens e sets baixados para offline? Sua coleção NÃO é apagada.')) return;
    await caches.delete('album-dex-data-v1'); await idb.clear(); LS.set('dl', {}); mem.setCards = {}; toast('Espaço liberado'); upd();
  };
}
addEventListener('online', stats); addEventListener('offline', stats);
try { navigator.storage?.persist?.(); } catch {}

/* ---------- Preços semanais ---------- */
let pricing = false;
async function refreshPrices(say = () => {}) {
  if (pricing) return; pricing = true;
  try {
    const ids = Object.keys(col);
    for (let i = 0; i < ids.length; i += 40) {
      say(`Atualizando preços… ${Math.min(i + 40, ids.length)}/${ids.length}`);
      const r = await api(`/cards?q=${encodeURIComponent(ids.slice(i, i + 40).map(x => 'id:' + x).join(' OR '))}&pageSize=40&select=${SEL}`);
      r.data.forEach(c => { const s = slim(c); if (col[s.id]) col[s.id] = { ...col[s.id], price: s.price, cur: s.cur }; });
    }
    save(); stats();
    for (const id of Object.keys(LS.get('dl', {}))) { // sets baixados: atualiza só os dados/preços, sem baixar imagens
      try { say('Atualizando sets salvos…'); const cards = await loadSetCards(id, true); const old = await idb.get(id); await idb.put(id, { ...(old || {}), id, cards, at: Date.now() }); } catch {}
    }
    LS.set('priceAt', Date.now());
  } finally { pricing = false; }
}
function showPriceDate() { const el = $('#pdate'); if (!el) return; const t = LS.get('priceAt', 0); el.textContent = t ? 'Última atualização: ' + new Date(t).toLocaleDateString('pt-BR') : 'Ainda não atualizado.'; }
function autoPrices() {
  if (prefs.autoPrices === false || pricing || !navigator.onLine || !Object.keys(col).length) return;
  const last = LS.get('priceAt', 0);
  if (!last) { LS.set('priceAt', Date.now()); return; }
  if (Date.now() - last < 7 * 864e5) return;
  toast('Atualizando os preços da semana…');
  refreshPrices().then(() => { toast('Preços da semana atualizados ✔'); if (view === 'col') vCol($('#q')?.value || ''); }).catch(() => {});
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) autoPrices(); });

/* ---------- Eventos globais ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (b) { change(b.dataset.id, b.dataset.act === 'inc' ? 1 : -1); return; }
  const pz = e.target.closest('[data-pz]'); if (pz) { personalize(pz.dataset.pz, pz.dataset.def); return; }
  const t = e.target.closest('#tabs [data-tab], .back[data-tab]'); if (t) { show(t.dataset.tab); return; }
  const s = e.target.closest('[data-set]'); if (s) { openSet(s.dataset.set); return; }
  const tl = e.target.closest('.tile'); if (tl && !e.target.closest('#modal')) openCard(tl.dataset.tile);
});
Object.values(col).forEach(c => known[c.id] = c);
applyPrefs(); stats(); show('col'); setTimeout(autoPrices, 4000);
if (!LS_OK) { toast('⚠️ Este modo não salva a coleção. Para salvar, use o link hospedado.'); toast.h = setTimeout(() => $('#toast').classList.remove('on'), 7000); }
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
