{
'use strict';

const COUNTRY = {AD:'Andora',AL:'Albania',AM:'Armenia',AT:'Austria',BA:'Bośnia i Hercegowina',BE:'Belgia',BG:'Bułgaria',BY:'Białoruś',
  CH:'Szwajcaria',CY:'Cypr',CZ:'Czechy',DE:'Niemcy',DK:'Dania',EE:'Estonia',ES:'Hiszpania',FI:'Finlandia',FR:'Francja',GB:'Wielka Brytania',
  GE:'Gruzja',GR:'Grecja',HR:'Chorwacja',HU:'Węgry',IE:'Irlandia',IS:'Islandia',IT:'Włochy',LI:'Liechtenstein',LT:'Litwa',LV:'Łotwa',
  ME:'Czarnogóra',MK:'Macedonia Północna',NL:'Holandia',NO:'Norwegia',PL:'Polska',PT:'Portugalia',RO:'Rumunia',RS:'Serbia',RU:'Rosja (cz. europejska)',
  SE:'Szwecja',SI:'Słowenia',SK:'Słowacja',TR:'Turcja',UA:'Ukraina',XK:'Kosowo'};
const KM_STEPS = [0,5,10,15,20,30,40,50,60,80,100,120,150,200,250,300,400,500,600,800,1000];
const MIX = {g:'Zielone',b:'Niebieskie',r:'Czerwone',k:'Czarne',e:'Łatwe (ziel. + nieb.)'};
const SORTS = [
  ['t','Łączna długość tras'],['s','Ocena narciarzy'],['n','Nazwa'],['of','Liczba ofert biur'],
  ['g','Zielone, km'],['b','Niebieskie, km'],['e','Łatwe (ziel.+nieb.), km'],['r','Czerwone, km'],['k','Czarne, km'],
  ['pg','Zielone, %'],['pb','Niebieskie, %'],['pe','Łatwe (ziel.+nieb.), %'],['pr','Czerwone, %'],['pk','Czarne, %'],
  ['l','Liczba wyciągów'],['lk','Kanapy (krzesełkowe)'],['lg','Gondole i kolejki'],['ld','Orczyki'],['lkg','Kanapy + gondole'],['lo','Wysokość dolnej stacji'],['hi','Wysokość górnej stacji'],['v','Przewyższenie'],['d','Odległość z Białegostoku'],['dt','Czas dojazdu z Białegostoku'],['pd','Cena karnetu dziennego']];
// dodatkowe nazwy, pod którymi ludzie szukają ośrodków
const ALIAS = [
  [/Kotelnica Białczańska/, 'Białka Tatrzańska'], [/Zermatt/, 'Matterhorn Cervinia'],
  [/^Chopok/, 'Jasna Low Tatras Demänovská dolina'], [/Tatranská Lomnica/, 'Skalnaté pleso Lomnický štít Łomnica'],
  [/^Salamandra/, 'Bańska Szczawnica Banska Stiavnica Štiavnické Bane Hodruša'],
  [/^(Kasprowy Wierch|Harenda|Stacja narciarska Małe Ciche)$/, 'Zakopane'], [/^(Soszów|Stożek)$/, 'Wisła'],
  [/^(Jaworzyna Krynicka|Słotwiny)/, 'Krynica Zdrój'], [/^KitzSki$/, 'Kitzbühel Kirchberg'],
  [/Campiglio Dolomiti di Brenta/, 'Madonna di Campiglio'], [/^Les Trois Vallées$/, '3 Vallées Courchevel Méribel Val Thorens'],
  [/^Les Deux Alpes$/, 'Les 2 Alpes'], [/^Corviglia$/, 'St. Moritz Sankt Moritz Engadin'], [/^Parsenn$/, 'Davos Klosters'],
  [/^Pec pod Sněžkou$/, 'Sněžka Śnieżka'], [/^(Dolomiti Superski|Val Gardena|Alta Badia|Arabba)/, 'Sella Ronda'],
  [/^(Montgenèvre|Sauze D'Oulx|Claviere|Sansicario|Sestriere)$/, 'Via Lattea Vialattea'],
];
const HOME = {name:'Białystok', lat:53.1325, lon:23.1688};
const ASC = new Set(['n','d','dt','pd']);  // klucze sortowane domyślnie rosnąco
// ulubione ośrodki (identyfikatory) trzymane osobno, żeby „Wyczyść filtry” ich nie kasowało
const FAV_STORE = 'trasy-narciarskie:ulubione';
let FAV = new Set();
try { FAV = new Set(JSON.parse(localStorage.getItem(FAV_STORE)) || []); } catch (e) {}
const saveFav = () => { try { localStorage.setItem(FAV_STORE, JSON.stringify([...FAV])); } catch (e) {} };
const PAGE_GROUP = 15, PAGE_FLAT = 100, STORE = 'trasy-narciarskie:v1';

const fresh = () => ({q:'', pick:null, km:0, combine:false, mix:{g:0,b:0,r:0,k:0,e:0}, rating:0, curated:false, off:false, cs:[],
  fav:false, bot:0, top:0, vert:0, lifts:0, comfy:0, hideSub:false, view:'group', sort:'t', dir:-1, from:'Białystok', dmax:0, tmax:0});


const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nf1 = new Intl.NumberFormat('pl-PL',{minimumFractionDigits:1,maximumFractionDigits:1});
const nf0 = new Intl.NumberFormat('pl-PL',{maximumFractionDigits:0});
const nf2 = new Intl.NumberFormat('pl-PL',{minimumFractionDigits:2,maximumFractionDigits:2});
const nf4 = new Intl.NumberFormat('pl-PL',{minimumFractionDigits:4,maximumFractionDigits:4});
const km1 = v => v >= 100 ? nf0.format(v) : nf1.format(v);
const plural = (n, one, few, many) => {
  const d = n % 10, h = n % 100;
  return n === 1 ? one : (d >= 2 && d <= 4 && (h < 10 || h >= 20)) ? few : many;
};
const resorts = n => `${nf0.format(n)} ${plural(n,'ośrodek','ośrodki','ośrodków')}`;
const fold = s => s.toLowerCase().replace(/ł/g,'l').normalize('NFKD').replace(/[\u0300-\u036f]/g,'');
const cname = c => COUNTRY[c] || c;
function haversine(a, b) {
  const r = Math.PI / 180, dl = (b.lat - a.lat) * r, dn = (b.lon - a.lon) * r;
  const h = Math.sin(dl / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dn / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
const hm = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')} min` : ''}`;
const fromHome = () => fold(state.from || '') === fold(HOME.name);

let PRICES = null;  // ceny karnetów (prices.json) i kursy NBP
let DATA = [], state = fresh(), expanded = new Set(), flatShown = PAGE_FLAT, lastRows = [];

function load() {
  try { const s = JSON.parse(localStorage.getItem(STORE)); if (s) state = Object.assign(fresh(), s, {mix:Object.assign(fresh().mix, s.mix)}); } catch (e) {}
  state.tmax = Math.min(state.tmax || 0, 30);
}
function save() { try { localStorage.setItem(STORE, JSON.stringify({...state, q:'', pick:null})); } catch (e) {} }

function prep(d) {
  for (const x of d) {
    x.e = Math.round((x.g + x.b) * 10) / 10;
    for (const k of ['g','b','r','k','e']) x['p' + k] = x.t ? x[k] / x.t * 100 : 0;
    x.v = (x.hi && x.lo) ? x.hi - x.lo : 0;
    x.lk ||= 0; x.lg ||= 0; x.ld ||= 0; x.lkg = x.lk + x.lg;
    x.l = x.l || 0;
    // odległość drogowa z Białegostoku (OSRM), a gdy jej brak: w linii prostej x 1,3
    if (x.dk == null) { x.dk = Math.round(haversine(HOME, x) * 1.3); x.dka = 1; }
    if (x.dt == null) { x.dt = Math.round(x.dk / 75 * 60); x.dta = 1; }  // czas w minutach; szacunek 75 km/h
    x.d = x.dk;
    if (x.nr) { x.d = x.dt = 1e6; }  // bez dojazdu drogą: na koniec listy i poza filtrem odległości
    x._n = fold(`${x.n} ${x.a || ''} ${ALIAS.filter(a => a[0].test(x.n)).map(a => a[1]).join(' ')}`);
    x._f = fold(`${x.n} ${x.a || ''} ${x.ml || ''} ${(x.mx || []).map(m => m[0]).join(' ')} ${x.rg || ''} ${cname(x.c)} ${x.p || ''}`);
  }
  return d;
}

/* ---------- ceny karnetów ---------- */
const CUR = {EUR:'€', CHF:'CHF', CZK:'Kč', GBP:'£', PLN:'zł'};
const money = (v, c) => `${nf2.format(v).replace(/,00$/, '')} ${CUR[c] || c}`;
// przelicza ceny na złote po kursach z PRICES.rates i dopisuje je do ośrodków
function applyPrices() {
  if (!PRICES || !DATA.length) return;
  const r = c => c === 'PLN' ? 1 : PRICES.rates[c];
  for (const x of DATA) {
    const q = PRICES.p[x.id];
    if (!q || !r(q[0])) { x.pd = x.ph = null; continue; }
    const [c, d, h, hl, note, si] = q;
    x.pd = Math.round(d * r(c)); x.ph = h ? Math.round(h * r(c)) : null; x.phl = hl;
    x.pc = c; x.po = d; x.pho = h; x.pn = note; x.pu = PRICES.src[si];
  }
}
function priceTip(x) {
  const rate = x.pc === 'PLN' ? '' : ` · kurs NBP ${nf4.format(PRICES.rates[x.pc])} zł${PRICES.ratesDate ? ` z ${PRICES.ratesDate.split('-').reverse().join('.')}` : ''}`;
  return `Karnet dzienny ${money(x.po, x.pc)}${x.pho ? `, ${x.phl}: ${money(x.pho, x.pc)}` : ''}${rate}. Dorosły, sezon ${PRICES.season}, cena w kasie w sezonie wysokim${x.pn ? ` (${x.pn})` : ''}. Online bywa taniej.`;
}
// widoczna linijka szczegółów (na telefonie, gdzie dymek po przytrzymaniu się nie pokazuje)
function priceInfo(x) {
  const parts = [];
  if (x.pc !== 'PLN') {
    parts.push(`${money(x.po, x.pc)}${x.pho ? `, ${x.phl} ${money(x.pho, x.pc)}` : ''}`);
    parts.push(`kurs NBP ${nf4.format(PRICES.rates[x.pc])} zł${PRICES.ratesDate ? ` z ${PRICES.ratesDate.split('-').reverse().join('.')}` : ''}`);
  }
  if (x.pn) parts.push(x.pn);
  return parts.length ? `<span class="kx">${esc(parts.join(' · '))}</span>` : '';
}
function priceCell(x) {
  if (x.pd == null) return `<td class="kr none"><span class="u" title="Brak ceny karnetu w danych">–</span></td>`;
  const tip = esc(priceTip(x));
  return `<td class="kr" title="${tip}">${ICON.ticket}<a class="k" href="${esc(x.pu)}" target="_blank" rel="noopener"><span class="kd"><b>${nf0.format(x.pd)} zł</b><small> dzień</small></span>`
    + `${x.ph ? `<span class="kh"><b>${nf0.format(x.ph)} zł</b><small> ${esc(x.phl)}</small></span>` : ''}</a>`
    + `<a class="src" href="${esc(x.pu)}" target="_blank" rel="noopener" aria-label="Źródło ceny karnetu: ${esc(x.n)}">źródło</a>${priceInfo(x)}</td>`;
}
// kursy NBP na dziś; gdy się nie uda, zostają kursy zapisane w prices.json
function liveRates() {
  const ctl = new AbortController(); setTimeout(() => ctl.abort(), 5000);
  fetch('https://api.nbp.pl/api/exchangerates/tables/A/?format=json', {signal: ctl.signal})
    .then(r => r.ok ? r.json() : Promise.reject())
    .then(([t]) => {
      for (const q of t.rates) if (q.code in PRICES.rates) PRICES.rates[q.code] = q.mid;
      PRICES.ratesDate = t.effectiveDate; if (DATA.length) { applyPrices(); render(); }
    }).catch(() => {});
}

/* ---------- pokrywa śnieżna ---------- */
let SNOW = null;  // snow.json: {updated: data pobrania, s: {id: [dół cm, góra cm, nazwa w adresie skiresort.com]}}
const SNOW_MAX_DAYS = 7;  // starszych danych nie pokazujemy
function applySnow() {
  if (!SNOW || !DATA.length) return;
  const ok = (Date.now() - Date.parse(SNOW.updated)) / 864e5 <= SNOW_MAX_DAYS;
  for (const x of DATA) [x.sl, x.sh, x.su] = ok && SNOW.s[x.id] || [null, null, null];
}
const snowTag = (x, v, where) => v == null ? '' : ` <a class="snow" href="https://www.skiresort.com/en/ski-resort/${esc(x.su)}/snow-report/" target="_blank" rel="noopener" title="Pokrywa śniegu przy ${where} stacji: ${v} cm. Stan z ${SNOW.updated.split('-').reverse().join('.')}, źródło: skiresort.com">(${v} cm)</a>`;

/* ---------- filtrowanie i sortowanie ---------- */
function passes(x, s, skipCountry) {
  if (x.t < KM_STEPS[s.km]) return false;
  if (s.rating && x.s < s.rating - 1e-9) return false;
  if (s.curated && !x.sq) return false;
  if (s.off && OFF && !offCnt[x.id] && !offVia[x.id]) return false;
  if (s.bot && (x.lo || 0) < s.bot) return false;
  if (s.top && (x.hi || 0) < s.top) return false;
  if (s.vert && x.v < s.vert) return false;
  if (s.lifts && x.l < s.lifts) return false;
  if (s.comfy && x.lkg < s.comfy) return false;
  if (s.dmax && x.d > s.dmax) return false;
  if (s.tmax && x.dt > s.tmax * 60) return false;
  if (s.hideSub && x.p) return false;
  const m = s.mix;
  if (s.combine) { if (x.pe < m.e) return false; }
  else { if (x.pg < m.g || x.pb < m.b) return false; }
  if (x.pr < m.r || x.pk < m.k) return false;
  if (!skipCountry && s.cs.length && !s.cs.includes(x.c)) return false;
  return true;
}
function sorter(key, dir) {
  if (key === 'pd') return (a, b) => (a.pd == null) - (b.pd == null) || dir * ((a.pd || 0) - (b.pd || 0)) || (b.t - a.t);
  if (key === 'n') return (a, b) => dir * -1 * a.n.localeCompare(b.n, 'pl');
  return (a, b) => (dir * ((a[key] || 0) - (b[key] || 0))) || (b.t - a.t);
}

/* ---------- filtry: budowa kontrolek ---------- */
function buildMix() {
  const keys = state.combine ? ['e','r','k'] : ['g','b','r','k'];
  $('mix').innerHTML = keys.map(k => `
    <div class="mix-row" id="row-${k}">
      <span class="dot ${k}" aria-hidden="true"></span>
      <label for="mix-${k}">${MIX[k]}</label>
      <output id="mix-${k}-o" for="mix-${k}">${state.mix[k] ? '≥ ' + state.mix[k] + '%' : 'dowolnie'}</output>
      <input type="range" id="mix-${k}" data-k="${k}" min="0" max="100" step="5" value="${state.mix[k]}">
    </div>`).join('');
}
function buildSort() {
  $('sort').innerHTML = SORTS.map(([k, l]) => `<option value="${k}">${l}</option>`).join('');
}

function syncControls() {
  $('q').value = state.q;
  $('minKm').value = state.km;
  $('combine').checked = state.combine;
  $('minRating').value = state.rating;
  $('onlyCurated').checked = state.curated; $('onlyOff').checked = state.off;
  $('minBot').value = state.bot; $('minTop').value = state.top; $('minVert').value = state.vert; $('minLifts').value = state.lifts; $('minComfy').value = state.comfy;
  $('from').value = state.from; $('dmax').value = state.dmax; $('tmax').value = state.tmax;
  $('hideSub').checked = state.hideSub;
  $('sort').value = state.sort;
  buildMix();
  outputs();
}
function outputs() {
  $('minKmOut').textContent = state.km ? `≥ ${KM_STEPS[state.km]} km` : 'dowolnie';
  $('minRatingOut').textContent = state.rating ? `≥ ${nf1.format(state.rating)}` : 'dowolna';
  $('minBotOut').textContent = state.bot ? `≥ ${nf0.format(state.bot)} m` : 'dowolna';
  $('minTopOut').textContent = state.top ? `≥ ${nf0.format(state.top)} m` : 'dowolna';
  $('minVertOut').textContent = state.vert ? `≥ ${nf0.format(state.vert)} m` : 'dowolne';
  $('minLiftsOut').textContent = state.lifts ? `≥ ${state.lifts}` : 'dowolnie';
  $('minComfyOut').textContent = state.comfy ? `≥ ${state.comfy}` : 'dowolnie';
  $('dmaxOut').textContent = state.dmax ? `≤ ${nf0.format(state.dmax)} km` : 'dowolnie';
  $('tmaxOut').textContent = state.tmax ? `≤ ${state.tmax} h` : 'dowolnie';
  const keys = state.combine ? ['e','r','k'] : ['g','b','r','k'];
  const sum = keys.reduce((a, k) => a + state.mix[k], 0);
  for (const k of keys) {
    const o = $(`mix-${k}-o`); if (o) o.textContent = state.mix[k] ? `≥ ${state.mix[k]}%` : 'dowolnie';
    $(`row-${k}`)?.classList.toggle('warn', sum > 100);
  }
  $('mixHint').textContent = sum > 100
    ? `Suma minimów to ${sum}%, więcej niż 100%. Żaden ośrodek nie spełni tych warunków.`
    : state.combine ? 'Łatwe = zielone + niebieskie liczone razem jako udział w całości tras.'
    : 'Procent liczony od łącznej długości tras ośrodka.';
  $('dir').setAttribute('aria-label', `Kierunek sortowania: ${state.dir < 0 ? 'malejąco' : 'rosnąco'}`);
  $('dir').querySelector('path').setAttribute('d', state.dir < 0 ? 'M12 5v14M6 13l6 6 6-6' : 'M12 19V5M6 11l6-6 6 6');
  $('vGroup').setAttribute('aria-pressed', state.view === 'group');
  $('vFlat').setAttribute('aria-pressed', state.view === 'flat');
  favUi();
}

/* ---------- opis aktywnych filtrów ---------- */
function activeList() {
  const s = state, a = [];
  if (s.km) a.push(`łącznie ≥ ${KM_STEPS[s.km]} km`);
  const keys = s.combine ? ['e','r','k'] : ['g','b','r','k'];
  for (const k of keys) if (s.mix[k]) a.push(`${MIX[k].toLowerCase()} ≥ ${s.mix[k]}%`);
  if (s.rating) a.push(`ocena ≥ ${nf1.format(s.rating)}`);
  if (s.curated) a.push('tylko oceny z opinii');
  if (s.off && OFF) a.push('tylko z ofertami biur');
  if (s.cs.length) a.push(s.cs.map(cname).join(', '));
  if (s.bot) a.push(`dolna stacja ≥ ${s.bot} m`);
  if (s.top) a.push(`górna stacja ≥ ${s.top} m`);
  if (s.vert) a.push(`przewyższenie ≥ ${s.vert} m`);
  if (s.lifts) a.push(`wyciągi ≥ ${s.lifts}`);
  if (s.comfy) a.push(`kanapy i gondole ≥ ${s.comfy}`);
  if (s.dmax) a.push(`dojazd z Białegostoku ≤ ${nf0.format(s.dmax)} km`);
  if (s.tmax) a.push(`czas jazdy ≤ ${s.tmax} h`);
  if (s.hideSub) a.push('bez części większych systemów');
  return a;
}

/* ---------- renderowanie ---------- */
const ICON = {
  tag:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12V4h8l10 10-8 8z"/><path d="M7.5 8.5h.01"/></svg>',
  mt:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 20 9 7l4.5 7.5L16 11l6 9z"/></svg>',
  ticket:'<svg class="tk" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4z"/><path d="M14 6.5v11" stroke-dasharray="2 2"/></svg>',
  chair:'<svg class="lft" viewBox="0 0 24 24" aria-hidden="true"><path d="M1.5 6.4 22.5 2.6M12 4.5V8M5 8h14M5 8v10.6h14.2"/><circle cx="9.8" cy="11.2" r="1.7" class="f"/><circle cx="15" cy="11.2" r="1.7" class="f"/><path class="b" d="M9.8 13.8v4.8M15 13.8v4.8M9.8 18.6v3M15 18.6v3"/></svg>',
  gond:'<svg class="lft" viewBox="0 0 24 24" aria-hidden="true"><path d="M1.5 5.6 22.5 1.8M12 3.7V7.6"/><rect x="5.5" y="7.6" width="13" height="13.6" rx="3.2"/><path d="M5.5 13.4h13M10.3 7.6v5.8M13.7 7.6v5.8"/></svg>',
  drag:'<svg class="lft" viewBox="0 0 24 24" aria-hidden="true"><path d="M22.5 1.8 13.6 12.6"/><circle cx="8.6" cy="4.2" r="2.1" class="f"/><path class="b" d="M8.4 7.6 7.3 13.2l4.3 3.1-.3 4.4M8.3 9.4l5.1 3"/><path d="M4.2 18.4l13.6 3.9"/></svg>',
  up:'<svg class="alt up" viewBox="0 0 24 24" aria-hidden="true"><path class="m" d="M1.5 21 9 9.5l3.2 4.6L15.5 9l7 12z"/><path class="sn" d="M15.5 9l2.4 3.7-1.3-.5-1.1 1.2-1.1-1.2-1.3.5z"/><path class="fl" d="M15.5 9V2.5"/><path class="fg" d="M15.5 2.5l4.2 1.6-4.2 1.6z"/></svg>',
  dn:'<svg class="alt dn" viewBox="0 0 24 24" aria-hidden="true"><path class="m" d="M1.5 17 8 7.5l3 4.2L14.5 6.5 22.5 17z"/><path class="gr" d="M1.5 21h21"/><path class="hut" d="M4.5 21v-3.2l2.5-2 2.5 2V21z"/><path class="ar" d="M17.5 12.5v7M15 17.2l2.5 2.5 2.5-2.5"/></svg>',
  web:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>',
  route:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="19" r="2"/><path d="M18 9.5c0 3-3.5 6.5-3.5 6.5S11 12.5 11 9.5a3.5 3.5 0 0 1 7 0z"/><circle cx="14.5" cy="9.5" r="1"/><path d="M8 19h4.5a3 3 0 0 0 0-6H9"/></svg>',
  car:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 17h14v-5l-2-5H7l-2 5z"/><path d="M5 12h14"/><circle cx="8" cy="17" r="1.6"/><circle cx="16" cy="17" r="1.6"/></svg>',
  plan:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5l5-2 6 2 5-2v16l-5 2-6-2-5 2z"/><path d="M9 3v16M15 5v16"/></svg>',
};
// mapa panoramiczna: bezpośredni obraz (mi), strona ośrodka w skimap.org albo wyszukiwanie grafik
const planUrl = x => x.mi && /^https:\/\//.test(x.mi) ? x.mi
  : x.sm ? `https://skimap.org/skiareas/view/${encodeURIComponent(x.sm)}`
  : `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(x.n + ' piste map')}`;
// link do mapy przez pośrednika bez Referer (patrz map.html)
const viaMap = u => /^https:\/\/(files\.)?skimap\.org\//.test(u) ? `map.html?u=${encodeURIComponent(u)}` : u;
const webUrl = x => x.w && /^https?:\/\//i.test(x.w) ? x.w : null;

function stars(x) {
  const p = Math.max(0, Math.min(100, x.s / 5 * 100));
  const tip = x.sq ? 'Ocena na podstawie opinii narciarzy (szacunek)' : 'Szacunek wyliczony z parametrów ośrodka';
  return `<span class="stars" title="${tip}" aria-label="${tip}: ${nf1.format(x.s)} na 5"><span class="s" style="--p:${p}%" aria-hidden="true"></span><b>${x.sq ? '' : '<span class="est">≈</span>'}${nf1.format(x.s)}</b></span>`;
}
function kmCell(x, k) {
  const v = x[k], p = x['p' + k];
  return `<td class="km ${k}${v ? '' : ' zero'}" data-l="${MIX[k]}">${v ? km1(v) : '–'}<small>${v ? Math.round(p) + '%' : ''}</small></td>`;
}
const LIFTS = [['lk','chair','kanapy','Kanapy (wyciągi krzesełkowe)'],['lg','gond','gondole','Gondole i kolejki kabinowe'],['ld','drag','orczyki','Orczyki, talerzyki i wyrwirączki']];
function liftList(x) {
  const tip = `Razem ${x.l} wyciągów` + (x.lt ? `, w tym ${x.lt} taśm dla dzieci` : '');
  return `<ul class="lf" title="${tip}">${LIFTS.map(([k, ic, lab, full]) => `<li class="${x[k] ? '' : 'z'}" data-l="${lab}" title="${full}: ${x[k] || 0}">${ICON[ic]}<b>${x[k] || 0}</b></li>`).join('')}</ul>`;
}
const HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.6s-7.4-4.5-9.4-9.1C1.1 8.1 3.2 4.4 6.8 4.4c2.1 0 3.6 1.2 5.2 3.1 1.6-1.9 3.1-3.1 5.2-3.1 3.6 0 5.7 3.7 4.2 7.1-2 4.6-9.4 9.1-9.4 9.1z"/></svg>';
const favBtn = x => { const on = FAV.has(x.id); return `<button type="button" class="fav" data-fav="${esc(x.id)}" aria-pressed="${on}" aria-label="${on ? 'Usuń z ulubionych' : 'Dodaj do ulubionych'}: ${esc(x.n)}" title="${on ? 'Usuń z ulubionych' : 'Dodaj do ulubionych'}">${HEART}</button>`; };
function favUi() {
  $('favOnly').setAttribute('aria-pressed', state.fav);
  $('favN').textContent = FAV.size;
}
function row(x) {
  const sub = [x.rg, x.p ? `część: ${x.p}` : ''].filter(Boolean).map(esc).join(' · ');
  const w = webUrl(x), pl = planUrl(x);
  const bar = ['g','b','r','k'].map(k => x['p' + k] ? `<i class="${k}" style="width:${x['p' + k].toFixed(1)}%"></i>` : '').join('');
  const barTip = ['g','b','r','k'].map(k => `${MIX[k]} ${Math.round(x['p' + k])}%`).join(', ');
  const easy = state.combine ? `<small class="u">łatwe ${Math.round(x.pe)}%</small>` : '';
  return `<tr>
    <td class="nm"><div class="nmh"><b translate="no">${esc(x.n)}</b>${favBtn(x)}</div>${sub ? `<small>${sub}</small>` : ''}
      <div class="lk${(x.mx || []).length || offVia[x.id] ? '' : ' one'}">
      <a class="main" href="${esc(viaMap(pl))}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" title="${x.mi ? `Oficjalna mapa panoramiczna tras i wyciągów${x.my ? ` (${x.my})` : ''}` : x.sm ? 'Mapy ośrodka w skimap.org' : 'Brak mapy w zbiorze skimap.org: szukaj grafiki mapy tras'}">${ICON.plan}Mapa tras${x.ml ? `: ${esc(x.ml)}` : ''}</a>
      ${(x.mx || []).filter(m => /^https:\/\//.test(m[1])).map(m => `<a class="main" href="${esc(viaMap(m[1]))}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" title="Mapa tras: ${esc(m[0])}">${ICON.plan}${esc(m[0])}</a>`).join('')}
      ${w ? `<a href="${esc(w)}" target="_blank" rel="noopener">${ICON.web}Strona</a>` : `<a class="off" href="https://www.google.com/search?q=${encodeURIComponent(x.n + ' ski resort')}" target="_blank" rel="noopener" title="Brak strony w danych: szukaj w Google">${ICON.web}Szukaj</a>`}
      ${offLink(x)}
    </div></td>
    <td class="rt">${stars(x)}</td>
    <td class="tot">${km1(x.t)} <span class="u">km</span></td>
    <td class="bar-c"><div class="bar" role="img" aria-label="${barTip}" title="${barTip}">${bar}</div>${easy}</td>
    ${kmCell(x,'g')}${kmCell(x,'b')}${kmCell(x,'r')}${kmCell(x,'k')}
    <td class="lifts">${liftList(x)}</td>
    <td class="lo"><span class="st" title="Dolna stacja">${ICON.dn}${x.lo ? nf0.format(x.lo) : '–'}${x.sl == null ? '' : '<span class="u"> m</span>'}${snowTag(x, x.sl, 'dolnej')}</span><span class="st hi" title="Górna stacja">${ICON.up}${x.hi ? nf0.format(x.hi) : '–'}<span class="u"> m</span>${snowTag(x, x.sh, 'górnej')}</span></td>
    ${priceCell(x)}
    ${distCell(x)}

  </tr>`;
}
const coord = (v, pos, neg) => `${Math.abs(v).toFixed(4)}° ${v >= 0 ? pos : neg}`;
const dirUrl = x => {
  const [la, lo] = x.nv || [x.lat, x.lon];
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(state.from || HOME.name)}&destination=${la},${lo}&travelmode=driving`;
};
function distCell(x) {
  const home = fromHome();
  const km = !home ? '' : x.nr ? 'brak dojazdu drogą' : `${x.dka ? '≈' : ''}${nf0.format(x.dk)} km`;
  const time = home && !x.nr ? `<span class="tm">${x.dta ? '≈' : '<span class="ok">ok. </span>'}${hm(x.dt)}</span>` : '';
  const tip = `Trasa dojazdu samochodem z: ${state.from || HOME.name} (Google Maps)`;
  return `<td class="dist"><div class="dw"><div class="dv">${km ? `<b>${esc(km)}</b>` : ''}${time}</div>`
    + `<a class="route" href="${esc(dirUrl(x))}" target="_blank" rel="noopener" title="${esc(tip)}" aria-label="${esc(tip)}">${ICON.route}</a></div></td>`;
}
function head() {
  const col = (k, label, sw, full) => {
    const on = state.sort === k;
    const aria = on ? ` aria-sort="${state.dir < 0 ? 'descending' : 'ascending'}"` : '';
    return `<th scope="col"${aria}><button type="button" data-sort="${k}"${full ? ` title="${full}" aria-label="${full}"` : ''}>${sw ? `<span class="sw" style="background:var(--${sw})"></span><span class="cl">${label}</span>` : label}<span class="arr" aria-hidden="true">${on ? (state.dir < 0 ? '↓' : '↑') : ''}</span></button></th>`;
  };
  return `<thead><tr>${col('n','Ośrodek')}${col('s','Ocena')}${col('t','Łącznie')}${state.combine ? col('pe','Łatwe %').replace('<th ', '<th class="bc" ') : '<th class="static bc" scope="col">Proporcje</th>'}
    ${col('g','Ziel.','green','Zielone, km')}${col('b','Nieb.','blue','Niebieskie, km')}${col('r','Czerw.','red','Czerwone, km')}${col('k','Czarne','black-bar','Czarne, km')}
    ${col('l','Wyciągi', null, 'Kanapy, gondole i orczyki (sortuj po łącznej liczbie; po każdym typie w polu Sortuj)')}${col('lo', 'Stacje', null, 'Wysokość dolnej i górnej stacji, m n.p.m.; w nawiasie grubość pokrywy śniegu w cm (sortuj po dolnej)')}${col('pd', 'Karnet', null, 'Cena karnetu dziennego w zł: dorosły, sezon wysoki, przeliczona po kursie NBP (sortuj)')}${col('d', 'Dojazd', null, 'Odległość drogowa z Białegostoku (sortuj); czas jazdy sortujesz w polu Sortuj')}</tr></thead>`;
}
function table(rows) {
  return `<div class="scroll"><table>${head()}<tbody>${rows.map(row).join('')}</tbody></table></div>`;
}

/* ---------- wyszukiwanie po nazwie ---------- */
function search(q) {
  const w = fold(q).split(/\s+/).filter(Boolean);
  if (!w.length) return [];
  let r = DATA.filter(x => w.every(t => x._n.includes(t)));
  if (!r.length) r = DATA.filter(x => w.every(t => x._f.includes(t)));
  const whole = fold(q).trim();
  const score = x => x._n.startsWith(whole) ? 0 : x._n.split(/[\s\-\/(),]+/).some(p => p.startsWith(w[0])) ? 1 : 2;
  return r.map(x => [score(x), x]).sort((a, b) => a[0] - b[0] || b[1].t - a[1].t).map(p => p[1]);
}
// podświetla dopasowany fragment nazwy (bez względu na wielkość liter i znaki diakrytyczne)
function hl(name, q) {
  const w = fold(q).trim().split(/\s+/)[0];
  if (!w) return esc(name);
  let f = '', map = [];
  [...name].forEach((ch, i) => { const c = fold(ch); for (let k = 0; k < c.length; k++) map.push(i); f += c; });
  const at = f.indexOf(w);
  if (at < 0) return esc(name);
  const chars = [...name], a = map[at], b = map[at + w.length - 1] + 1;
  return esc(chars.slice(0, a).join('')) + '<mark>' + esc(chars.slice(a, b).join('')) + '</mark>' + esc(chars.slice(b).join(''));
}
let sugg = [], suggAt = -1, typedQ = '';
function showSugg(open) {
  const box = $('sugg'), q = $('q');
  if (!open || state.pick || sugg.length < 2) { box.hidden = true; q.setAttribute('aria-expanded', 'false'); q.removeAttribute('aria-activedescendant'); return; }
  const top = sugg.slice(0, 12);
  box.innerHTML = top.map((x, i) => `<li role="option" id="sg-${i}" data-i="${i}" aria-selected="${i === suggAt}">
      <span class="sg-n">${hl(x.n, state.q)}</span>
      <span class="sg-m"><span class="cc">${x.c}</span> ${esc([cname(x.c), x.rg, x.p ? 'część: ' + x.p : ''].filter(Boolean).join(' · '))} · ${km1(x.t)} km</span></li>`).join('')
    + (sugg.length > top.length ? `<li class="sg-more" aria-hidden="true">i jeszcze ${sugg.length - top.length}: wszystkie są w tabeli pod spodem</li>` : '');
  box.hidden = false; q.setAttribute('aria-expanded', 'true');
  if (suggAt >= 0) { q.setAttribute('aria-activedescendant', 'sg-' + suggAt); $('sg-' + suggAt)?.scrollIntoView({block:'nearest'}); }
  else q.removeAttribute('aria-activedescendant');
}
function pick(x) {
  state.pick = x.id; state.q = x.n; $('q').value = x.n; suggAt = -1;
  showSugg(false); render(); $('q').blur();
  $('main')?.scrollIntoView({block:'start', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth'});
}
function clearSearch(focus) {
  state.q = typedQ = ''; state.pick = null; sugg = []; suggAt = -1; $('q').value = '';
  showSugg(false); render(); if (focus) $('q').focus();
}
function renderSearch() {
  const s = state;
  const rows = s.pick ? DATA.filter(x => x.id === s.pick) : sugg.slice().sort(sorter(s.sort, s.dir));
  lastRows = rows;
  $('kpi').innerHTML = s.pick ? 'Wybrany ośrodek' : `<b>${nf0.format(rows.length)}</b> ${plural(rows.length,'pasujący ośrodek','pasujące ośrodki','pasujących ośrodków')}`;
  $('active').innerHTML = s.pick
    ? `Wybrany ośrodek: <b>${esc(rows[0]?.n || '')}</b>. Filtry nie działają podczas wyszukiwania. <button type="button" class="link-btn" ${s.pick === fromOff ? 'data-act="oback">Wróć do oferty' : 'data-act="qback">Wróć do listy pasujących'}</button> · <button type="button" class="link-btn" data-act="qclear">Wyczyść wyszukiwanie</button>`
    : `Szukasz: „${esc(s.q)}”. Filtry nie działają podczas wyszukiwania${rows.length > 1 ? '; wybierz ośrodek z listy pod polem wyszukiwania albo przejrzyj tabelę' : ''}. <button type="button" class="link-btn" data-act="qclear">Wyczyść wyszukiwanie</button>`;
  $('fCount').hidden = true;
  $('out').innerHTML = rows.length ? table(rows)
    : `<div class="empty"><p>Nie ma ośrodka, którego nazwa zawiera „${esc(s.q)}”. Sprawdź pisownię albo wpisz krótszy fragment.</p><button type="button" class="btn" data-act="qclear">Wyczyść wyszukiwanie</button></div>`;
}

// liczba ośrodków spełniających filtry, obok nagłówka „Filtry”
function hits(n) { $('fHits').textContent = `${nf0.format(n)} ${plural(n,'ośrodek','ośrodki','ośrodków')}`; }

function render() {
  outputs();
  const s = state;
  const searching = !!(s.q || s.pick);
  const favMode = !searching && s.fav;
  $('filters').classList.toggle('muted', searching || favMode); $('fNote').hidden = !(searching || favMode);
  $('fNoteT').textContent = searching ? 'Wyszukiwanie po nazwie pomija filtry. Zmień dowolny filtr, a wyszukiwanie się wyłączy.'
    : 'Ulubione pokazują się wszystkie, bez filtrów. Zmień dowolny filtr, a widok ulubionych się wyłączy.';
  $('fNoteB').textContent = searching ? 'Wyczyść wyszukiwanie' : 'Pokaż wszystkie ośrodki';
  $('fNoteB').dataset.act = searching ? 'qclear' : 'favoff';
  $('qClear').hidden = !searching;
  const nHits = (searching || favMode) ? DATA.filter(x => passes(x, s, true) && (!s.cs.length || s.cs.includes(x.c))).length : 0;
  if (searching) { hits(nHits); renderSearch(); return; }
  const base = favMode ? DATA.filter(x => FAV.has(x.id)) : DATA.filter(x => passes(x, s, true));
  const rows = (favMode ? base : base.filter(x => !s.cs.length || s.cs.includes(x.c))).sort(sorter(s.sort, s.dir));
  lastRows = rows;
  hits(favMode ? nHits : rows.length);

  // liczniki przy państwach (bez filtra państw)
  const cnt = {};
  for (const x of base) cnt[x.c] = (cnt[x.c] || 0) + 1;
  const allC = [...new Set(DATA.map(x => x.c))].sort((a, b) => cname(a).localeCompare(cname(b), 'pl'));
  $('countries').innerHTML = allC.map(c => {
    const on = s.cs.includes(c), n = cnt[c] || 0;
    return `<button type="button" class="chip" data-c="${c}" aria-pressed="${on}"${!n && !on ? ' disabled' : ''}>${esc(cname(c))}<small>${n}</small></button>`;
  }).join('');

  const countries = new Set(rows.map(x => x.c));
  $('kpi').innerHTML = `<b>${nf0.format(rows.length)}</b> ${plural(rows.length,'ośrodek','ośrodki','ośrodków')} · ${countries.size} ${plural(countries.size,'państwo','państwa','państw')}`;
  const act = activeList();
  $('active').textContent = favMode ? `Twoje ulubione ośrodki (${FAV.size}). Filtry nie działają, dopóki włączone są Ulubione.`
    : act.length ? `Filtry: ${act.join(' · ')}` : `Wszystkie ośrodki w Europie z co najmniej 2 km tras (${resorts(DATA.length)}).`;
  $('fCount').hidden = favMode || !act.length; $('fCount').textContent = act.length;
  $('openF').classList.toggle('dim', favMode); $('openF').setAttribute('aria-pressed', !favMode);

  const out = $('out');
  if (!rows.length) {
    if (s.fav && !FAV.size) { out.innerHTML = `<div class="empty"><p>Nie masz jeszcze ulubionych ośrodków. Kliknij serduszko przy nazwie ośrodka, żeby go dodać.</p><button type="button" class="btn" data-act="favoff">Pokaż wszystkie ośrodki</button></div>`; return; }
    out.innerHTML = `<div class="empty"><p>Żaden ośrodek nie spełnia wszystkich warunków naraz. Obniż najbardziej wymagający próg albo zacznij od nowa.</p><button type="button" class="btn" data-act="reset">Wyczyść filtry</button></div>`;
    return;
  }
  if (s.view === 'flat') {
    const shown = rows.slice(0, flatShown);
    out.innerHTML = table(shown) + (rows.length > shown.length
      ? `<button type="button" class="more-rows" data-act="more">Pokaż kolejne ${Math.min(PAGE_FLAT, rows.length - shown.length)} z ${nf0.format(rows.length - shown.length)} pozostałych</button>` : '');
    return;
  }
  const groups = {};
  for (const x of rows) (groups[x.c] ||= []).push(x);
  // przy sortowaniu po ofertach także państwa idą według łącznej liczby ofert
  const byOff = s.sort === 'of' && OFF, offC = {};
  if (byOff) { const ids = new Set(rows.flatMap(x => offVia[x.id] ? [x.id, offVia[x.id]] : [x.id])); for (const o of offLive) if (offSys[o.i].some(i => ids.has(i))) { const c = resById[o.r].c; offC[c] = (offC[c] || 0) + 1; } }
  const order = Object.keys(groups).sort((a, b) => (byOff && -s.dir * ((offC[b] || 0) - (offC[a] || 0))) || groups[b].length - groups[a].length || cname(a).localeCompare(cname(b), 'pl'));
  const nav = order.length > 1 ? `<nav class="cnav" aria-label="Przejdź do państwa">${order.map(c => `<a href="#kraj-${c}">${esc(cname(c))}<small>${groups[c].length}</small></a>`).join('')}</nav>` : '';
  out.innerHTML = nav + order.map(c => {
    const g = groups[c], open = expanded.has(c), shown = open ? g : g.slice(0, PAGE_GROUP);
    const sum = g.reduce((a, x) => a + (x.p ? 0 : x.t), 0);
    const best = g.reduce((a, x) => x.s > a.s ? x : a, g[0]);
    return `<section class="grp" id="kraj-${c}">
      <div class="grp-h"><h2><span class="cc">${c}</span> ${esc(cname(c))}</h2>
        <p>${resorts(g.length)} · ${nf0.format(sum)} km tras · najwyżej oceniany: ${esc(best.n)} (${nf1.format(best.s)})${byOff ? ` · ${offers(offC[c] || 0)}` : ''}</p></div>
      ${table(shown)}
      ${g.length > PAGE_GROUP ? `<button type="button" class="more-rows" data-act="grp" data-c="${c}">${open ? 'Zwiń listę' : `Pokaż wszystkie ${resorts(g.length)} (jeszcze ${g.length - PAGE_GROUP})`}</button>` : ''}
    </section>`;
  }).join('');
}

let raf = 0;
function update() {
  flatShown = PAGE_FLAT;
  save();
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(render);
}

/* ---------- CSV ---------- */
function csv(rows) {
  const h = ['Państwo','Ośrodek','Region','Część systemu','Ocena','Ocena z opinii','Łącznie km','Zielone km','Niebieskie km','Czerwone km','Czarne km','Zielone %','Niebieskie %','Czerwone %','Czarne %','Wyciągi','Dolna stacja m','Górna stacja m','Śnieg na dole cm','Śnieg na górze cm','Dojazd z Białegostoku km','Czas jazdy','Karnet dzienny zł','Karnet krótszy zł','Cena w walucie','Szerokość','Długość','Trasa dojazdu','Mapa tras','Strona'];
  const q = v => { const t = String(v ?? ''); return /[;"\n]/.test(t) ? `"${t.replace(/"/g,'""')}"` : t; };
  const lines = rows.map(x => [cname(x.c), x.n, x.rg, x.p, nf1.format(x.s), x.sq ? 'tak' : 'szacunek', km1(x.t), nf1.format(x.g), nf1.format(x.b), nf1.format(x.r), nf1.format(x.k),
    Math.round(x.pg), Math.round(x.pb), Math.round(x.pr), Math.round(x.pk), x.l, x.lo, x.hi, x.sl ?? '', x.sh ?? '', x.nr ? '' : (x.dka ? '~' : '') + x.dk, x.nr ? '' : (x.dta ? '~' : '') + hm(x.dt), x.pd ?? '', x.ph ? `${x.ph} (${x.phl})` : '', x.pd != null ? money(x.po, x.pc) : '', x.lat, x.lon, dirUrl(x), planUrl(x), webUrl(x)].map(q).join(';'));
  return [h.join(';'), ...lines].join('\n');
}
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2600);
}

/* ---------- zdarzenia ---------- */
function bind() {
  let qt;
  const qIn = $('q');
  qIn.addEventListener('input', () => {
    clearTimeout(qt);
    qt = setTimeout(() => {
      prevQ = null; state.q = typedQ = qIn.value.trim(); state.pick = null; suggAt = -1;
      sugg = state.q ? search(state.q) : [];
      render(); showSugg(true);
    }, 120);
  });
  qIn.addEventListener('keydown', e => {
    const box = $('sugg'), n = Math.min(sugg.length, 12);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!n) return;
      e.preventDefault();
      if (box.hidden) { suggAt = -1; }
      suggAt = e.key === 'ArrowDown' ? (suggAt + 1) % n : (suggAt <= 0 ? n - 1 : suggAt - 1);
      showSugg(true);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (!box.hidden && suggAt >= 0) pick(sugg[suggAt]);
      else if (sugg.length === 1) pick(sugg[0]);
      else { showSugg(false); $('main')?.scrollIntoView({block:'start'}); }
    } else if (e.key === 'Escape') {
      if (!box.hidden) { e.stopPropagation(); showSugg(false); } else if (qIn.value) clearSearch(true);
    }
  });
  // nowe wyszukiwanie zaczyna się od pustego pola; jeśli nic nie wpiszesz, wraca poprzedni tekst
  let prevQ = null;
  const startNew = () => { if (qIn.value && prevQ === null) { prevQ = qIn.value; qIn.value = ''; } };
  qIn.addEventListener('focus', startNew);
  qIn.addEventListener('click', () => { if (state.pick) startNew(); });
  qIn.addEventListener('blur', () => {
    if (prevQ !== null && !qIn.value && (state.q || state.pick)) qIn.value = prevQ;
    prevQ = null;
    setTimeout(() => showSugg(false), 120);
  });
  $('sugg').addEventListener('mousedown', e => e.preventDefault());
  $('sugg').addEventListener('click', e => { const li = e.target.closest('[data-i]'); if (li) pick(sugg[+li.dataset.i]); });
  $('qClear').addEventListener('mousedown', e => e.preventDefault());
  $('qClear').addEventListener('click', () => { prevQ = null; clearSearch(true); });
  // zmiana dowolnego filtra kończy wyszukiwanie po nazwie i od razu stosuje filtry
  const endSearch = e => {
    if (!(state.q || state.pick || state.fav) || e.target.closest('[data-act="qclear"], [data-act="favoff"], .close-f, #from')) return;
    if (e.type === 'click' && !e.target.closest('button')) return;
    if (state.q || state.pick) {
      state.q = typedQ = ''; state.pick = null; sugg = []; suggAt = -1; qIn.value = ''; showSugg(false);
      toast('Wyszukiwanie wyłączone, teraz działają filtry.');
    } else { state.fav = false; toast('Ulubione wyłączone, teraz działają filtry.'); }
  };
  for (const ev of ['input', 'change', 'click']) $('filters').addEventListener(ev, endSearch, true);
  document.addEventListener('click', e => {
    if (e.target.closest('#filters [data-act="favoff"]')) { state.fav = false; update(); return; }
    const a = e.target.closest('[data-act="qclear"],[data-act="qback"],[data-act="oback"]'); if (!a) return;
    if (a.dataset.act === 'oback') { $('tabOff').click(); return; }
    if (a.dataset.act === 'qclear') clearSearch(true);
    else { state.pick = null; state.q = qIn.value = typedQ; sugg = search(typedQ); render(); qIn.focus(); showSugg(true); }
  });
  $('minKm').addEventListener('input', e => { state.km = +e.target.value; update(); });
  $('minRating').addEventListener('input', e => { state.rating = +e.target.value; update(); });
  $('onlyCurated').addEventListener('change', e => { state.curated = e.target.checked; update(); });
  $('onlyOff').addEventListener('change', e => { state.off = e.target.checked; update(); });
  $('minBot').addEventListener('input', e => { state.bot = +e.target.value; update(); });
  $('minTop').addEventListener('input', e => { state.top = +e.target.value; update(); });
  $('minVert').addEventListener('input', e => { state.vert = +e.target.value; update(); });
  $('minLifts').addEventListener('input', e => { state.lifts = +e.target.value; update(); });
  $('minComfy').addEventListener('input', e => { state.comfy = +e.target.value; update(); });
  $('dmax').addEventListener('input', e => { state.dmax = +e.target.value; update(); });
  $('tmax').addEventListener('input', e => { state.tmax = +e.target.value; update(); });
  let ft;
  $('from').addEventListener('input', e => { clearTimeout(ft); ft = setTimeout(() => { state.from = e.target.value.trim() || HOME.name; update(); }, 300); });
  $('hideSub').addEventListener('change', e => { state.hideSub = e.target.checked; update(); });
  $('combine').addEventListener('change', e => {
    state.combine = e.target.checked;
    if (state.combine) { state.mix.e = Math.min(100, state.mix.g + state.mix.b); state.mix.g = state.mix.b = 0; if (/^p?[gb]$/.test(state.sort)) state.sort = 'pe'; }
    else { state.mix.b = state.mix.e; state.mix.e = 0; if (/^p?e$/.test(state.sort)) state.sort = 't'; }
    buildMix(); $('sort').value = state.sort; update();
  });
  $('mix').addEventListener('input', e => { const k = e.target.dataset.k; if (k) { state.mix[k] = +e.target.value; update(); } });
  $('countries').addEventListener('click', e => {
    const b = e.target.closest('[data-c]'); if (!b) return;
    const c = b.dataset.c, i = state.cs.indexOf(c);
    i < 0 ? state.cs.push(c) : state.cs.splice(i, 1);
    update();
  });
  $('clearC').addEventListener('click', () => { state.cs = []; update(); });
  const reset = () => { const v = state.view; state = Object.assign(fresh(), {view: v}); expanded.clear(); syncControls(); update(); };
  $('reset').addEventListener('click', reset);
  $('sort').addEventListener('change', e => { state.sort = e.target.value; state.dir = ASC.has(state.sort) ? 1 : -1; update(); });
  $('dir').addEventListener('click', () => { state.dir *= -1; update(); });
  $('vGroup').addEventListener('click', () => { state.view = 'group'; update(); });
  $('vFlat').addEventListener('click', () => { state.view = 'flat'; update(); });
  $('favOnly').addEventListener('click', () => {
    state.fav = !state.fav;
    if (state.fav && (state.q || state.pick)) { state.q = typedQ = ''; state.pick = null; sugg = []; $('q').value = ''; showSugg(false); }
    update();
  });
  $('out').addEventListener('click', e => {
    const sb = e.target.closest('[data-sort]');
    if (sb) {
      const k = sb.dataset.sort;
      if (state.sort === k) state.dir *= -1; else { state.sort = k; state.dir = ASC.has(k) ? 1 : -1; }
      $('sort').value = state.sort; update(); return;
    }
    const fb = e.target.closest('[data-fav]');
    if (fb) {
      const id = fb.dataset.fav, on = !FAV.has(id);
      on ? FAV.add(id) : FAV.delete(id); saveFav();
      if (state.fav && !on) { render(); return; }
      const x = DATA.find(r => r.id === id);
      document.querySelectorAll(`[data-fav="${CSS.escape(id)}"]`).forEach(b => b.outerHTML = favBtn(x));
      favUi();
      toast(on ? `Dodano do ulubionych: ${x.n}` : `Usunięto z ulubionych: ${x.n}`);
      return;
    }
    const ol = e.target.closest('[data-offers]');
    if (ol) { e.preventDefault(); offersFor(ol.dataset.offers); return; }
    const a = e.target.closest('[data-act]'); if (!a) return;
    if (a.dataset.act === 'favoff') { state.fav = false; update(); }
    if (a.dataset.act === 'reset') reset();
    if (a.dataset.act === 'more') { flatShown += PAGE_FLAT; render(); }
    if (a.dataset.act === 'grp') {
      const c = a.dataset.c; expanded.has(c) ? expanded.delete(c) : expanded.add(c); render();
      if (!expanded.has(c)) document.getElementById('kraj-' + c)?.scrollIntoView({block:'start'});
    }
  });
  $('copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(csv(lastRows)); toast(`Skopiowano ${resorts(lastRows.length)} jako CSV (separator ;). Wklej do arkusza.`); }
    catch (err) { toast('Przeglądarka zablokowała schowek. Spróbuj ponownie.'); }
  });
  // panel filtrów na mniejszych ekranach
  const f = $('filters'), scrim = $('scrim');
  const mq = matchMedia('(max-width:1250px)');
  const syncInert = () => { f.inert = mq.matches && !f.classList.contains('open'); };
  mq.addEventListener?.('change', syncInert); syncInert();
  const openF = () => {
    // „Filtry” i „Ulubione” działają jak dwie zakładki: kliknięcie Filtrów wyłącza widok ulubionych
    if (state.fav) { state.fav = false; update(); }
    if (!mq.matches) { f.scrollIntoView({block:'nearest'}); return; }
    f.classList.add('open'); scrim.hidden = false; syncInert(); $('closeF').focus();
  };
  const closeF = () => { f.classList.remove('open'); scrim.hidden = true; syncInert(); $('openF').focus(); };
  $('openF').addEventListener('click', openF);
  $('closeF').addEventListener('click', closeF);
  scrim.addEventListener('click', closeF);
  addEventListener('keydown', e => { if (e.key === 'Escape' && f.classList.contains('open')) closeF(); });
  // eksport do Markdown z całej przefiltrowanej listy
  addEventListener('claude:export', e => e.detail?.setRows?.('#out', lastRows.map(x => ({
    'Państwo': cname(x.c), 'Ośrodek': x.n, 'Ocena': nf1.format(x.s) + (x.sq ? '' : ' (szac.)'), 'Łącznie km': km1(x.t),
    'Zielone km': nf1.format(x.g), 'Niebieskie km': nf1.format(x.b), 'Czerwone km': nf1.format(x.r), 'Czarne km': nf1.format(x.k),
    'Wyciągi': x.l, 'Dojazd z Białegostoku km': x.nr ? 'brak dojazdu drogą' : (x.dka ? '~' : '') + x.dk, 'Czas jazdy': x.nr ? '' : (x.dta ? '~' : '') + hm(x.dt), 'Współrzędne': `${x.lat}, ${x.lon}`, 'Trasa dojazdu': dirUrl(x), 'Mapa tras': planUrl(x), 'Strona': webUrl(x) || ''}))));
}

/* ---------- start ---------- */
load();
/* ---------- suwaki na ekranie dotykowym ----------
   Przewijanie palcem góra–dół nie może przestawiać suwaków. Na ekranach dotykowych
   suwak nie reaguje na sam dotyk: wartość zmienia się dopiero, gdy palec wyraźnie
   przesuwa się w bok. Ruch w pionie zawsze przewija panel. */
function touchSliders() {
  const coarse = matchMedia('(pointer: coarse)');
  const apply = () => document.documentElement.classList.toggle('touch-r', coarse.matches);
  apply(); coarse.addEventListener?.('change', apply);
  const f = $('filters'); let d = null;
  const hit = (x, y) => [...f.querySelectorAll('input[type=range]')].find(r => {
    const b = r.getBoundingClientRect();
    return !r.disabled && b.width && x >= b.left - 12 && x <= b.right + 12 && y >= b.top - 8 && y <= b.bottom + 8;
  });
  f.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch' || !coarse.matches) return;
    const r = hit(e.clientX, e.clientY);
    d = r ? { r, id: e.pointerId, x: e.clientX, y: e.clientY, v: +r.value, on: false } : null;
  });
  f.addEventListener('pointermove', e => {
    if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.on) {
      if (Math.abs(dx) < 10 || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
      d.on = true; d.x = e.clientX; d.r.classList.add('drag');
      try { f.setPointerCapture(e.pointerId); } catch {}
      return;
    }
    const r = d.r, min = +r.min, max = +r.max, step = +r.step || 1, w = r.getBoundingClientRect().width || 1;
    let v = d.v + (e.clientX - d.x) / w * (max - min);
    v = Math.min(max, Math.max(min, +(Math.round((v - min) / step) * step + min).toFixed(4)));
    if (v !== +r.value) { r.value = v; r.dispatchEvent(new Event('input', { bubbles: true })); }
  });
  const end = e => {
    if (!d || e.pointerId !== d.id) return;
    if (d.on) { d.r.classList.remove('drag'); d.r.dispatchEvent(new Event('change', { bubbles: true })); }
    d = null;
  };
  f.addEventListener('pointerup', end); f.addEventListener('pointercancel', end);
}

buildSort(); syncControls(); bind(); touchSliders();
fetch('resorts.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then(d => { DATA = prep(d); applyPrices(); applySnow(); render(); offReady(); })
  .catch(err => { $('out').innerHTML = `<div class="empty"><p>Nie udało się wczytać danych ośrodków (${esc(err.message)}). Odśwież stronę.</p></div>`; $('kpi').textContent = ''; });
fetch('prices.json').then(r => r.ok ? r.json() : Promise.reject())
  .then(p => { PRICES = p; if (DATA.length) { applyPrices(); render(); } liveRates(); })
  .catch(() => {});
fetch('snow.json', {cache: 'no-cache'}).then(r => r.ok ? r.json() : Promise.reject())
  .then(p => { SNOW = p; if (DATA.length) { applySnow(); render(); } })
  .catch(() => {});

/* ---------- oferty biur ----------
   offers.json buduje codziennie scripts/oferty.py. Oferta: i – identyfikator, b – biuro, n – nazwa, d1/d2 – pierwszy i ostatni dzień,
   loc – miejsce, r – id ośrodka z naszej listy (rn: to tylko najbliższy), p – cena za osobę w zł, po – cena przed obniżką, p2 – cena za 2 osoby, u – adres,
   t – dojazd, tp – dopłaty do dojazdu, ski – skipass w cenie (null = nie wiadomo), sz – wielkości pokoi, st – full/few,
   lm – last minute według biura, mt – biuro ma też inne terminy, rt/rc – ocena i liczba opinii, h – historia cen [data, cena] (w euro, gdy jest pe) */
let OFF = null, offErr = '', offShown = 0, offList = [], offTab = false;
const OFF_PAGE = 40, OFF_STORE = 'trasy-narciarskie:oferty', TRK_STORE = 'trasy-narciarskie:sledzone', LM_DAYS = 30, DAY = 864e5;
const TRANS = {bus:'Autokar', air:'Samolot', own:'Dojazd własny', tr:'Transfer z lotniska'};
const offFresh = () => ({r:'', kind:'', a:'', z:'', min:0, max:0, t:[], ski:'', ppl:0, q:'', ag:[], full:false, trk:false, sort:'d'});
let of = offFresh();
try { of = {...of, ...JSON.parse(localStorage.getItem(OFF_STORE) || '{}'), q:'', r:'', trk:false}; } catch (e) {}
// śledzone: o – wyjazdy z ostatnio widzianą ceną, b – biura z migawką cen wszystkich ofert {id: cena}
let TRK = {o:{}, b:{}};
try { const t = JSON.parse(localStorage.getItem(TRK_STORE)); if (t && t.o && t.b) TRK = t; } catch (e) {}
const saveTrk = () => { try { localStorage.setItem(TRK_STORE, JSON.stringify(TRK)); } catch (e) { toast('Przeglądarka nie pozwoliła zapisać śledzenia'); } };
const saveOff = () => { try { localStorage.setItem(OFF_STORE, JSON.stringify(of)); } catch (e) {} };
const day = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const dFmt = (s, year) => day(s).toLocaleDateString('pl-PL', {day:'numeric', month:'numeric', ...(year ? {year:'numeric'} : {})});
const dSpan = o => `${day(o.d1).toLocaleDateString('pl-PL', {weekday:'short'})} ${dFmt(o.d1)} – ${day(o.d2).toLocaleDateString('pl-PL', {weekday:'short'})} ${dFmt(o.d2, true)}`;
const oDays = o => Math.round((day(o.d2) - day(o.d1)) / DAY) + 1;
const oZl = v => `${nf0.format(v)} zł`;
// cena do porównań w czasie: przy ofertach w euro liczy się euro, żeby wahania kursu nie udawały zmiany ceny
const tv = o => o.pe || o.p, tz = (v, o) => `${nf0.format(v)} ${o.pe ? '€' : 'zł'}`;
const offers = n => `${nf0.format(n)} ${plural(n, 'oferta', 'oferty', 'ofert')}`;
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const isLm = o => !!o.lm || (day(o.d1) - today()) / DAY <= LM_DAYS;
const oUp = o => OFF.b[o.b].upd === OFF.updated;
const ext = u => /^https:\/\//.test(u || '') ? esc(u) : '#';
// cena przy wybranym dojeździe: biura podają dopłatę do samolotu albo zniżkę za dojazd własny
function oPrice(o) {
  if (!of.t.length || !o.tp) return o.p;
  const m = (o.t || []).filter(t => of.t.includes(t));
  return m.length ? o.p + Math.min(...m.map(t => o.tp[t] || 0)) : o.p;
}
function offPass(o, skipPpl) {
  if (day(o.d1) < today()) return false;
  if (of.r && !(offSys[o.i] || []).includes(of.r)) return false;
  if (of.trk && !TRK.o[o.i] && !TRK.b[o.b]) return false;
  if (!of.full && o.st === 'full' && !(of.trk && TRK.o[o.i])) return false;
  if (of.kind && (of.kind === 'lm') !== isLm(o)) return false;
  if (of.a && o.d1 < of.a || of.z && o.d2 > of.z) return false;
  const n = oDays(o);
  if (of.min && n < of.min || of.max && n > of.max) return false;
  if (of.t.length && !(o.t || []).some(t => of.t.includes(t))) return false;
  if (of.ski && o.ski !== (of.ski === '1')) return false;
  if (of.ag.length && !of.ag.includes(o.b)) return false;
  if (of.q && !fold(of.q).split(/\s+/).every(w => o._f.includes(w))) return false;
  return skipPpl || !of.ppl || (o.sz || []).includes(of.ppl);
}
// ocena w skali 0–1 do sortowania: najpierw ocena samego wyjazdu, potem biura
const oScore = o => o.rt ? 1 + o.rt[0] / o.rt[1] : OFF.b[o.b].rating ? OFF.b[o.b].rating[0] / OFF.b[o.b].rating[1] : 0;
const oSort = {d:(a, b) => a.d1.localeCompare(b.d1) || oPrice(a) - oPrice(b), p:(a, b) => oPrice(a) - oPrice(b),
  pd:(a, b) => oPrice(a) / oDays(a) - oPrice(b) / oDays(b), s:(a, b) => oScore(b) - oScore(a) || (b.rc || 0) - (a.rc || 0) || oPrice(a) - oPrice(b)};
const opin = n => `${nf0.format(n)} ${plural(n, 'opinia', 'opinie', 'opinii')}`;
function agRate(b) {
  if (!b.rating) return `<span class="o-none">ocena biura: brak danych</span>${b.gl ? ` <a href="${ext(b.gl)}" target="_blank" rel="noopener">poszukaj w Google</a>` : ''}`;
  return `<span><b class="st1">★</b> ${nf1.format(b.rating[0])}/${b.rating[1]} ocena biura</span> <a href="${ext(b.src)}" target="_blank" rel="noopener">${opin(b.count)}${b.srcn ? ', ' + esc(b.srcn) : ''}${b.date ? ', stan z ' + esc(b.date) : ''}</a>`;
}
const bell = '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-bell"/></svg>';
function offCard(o) {
  const b = OFF.b[o.b], x = o.r && resById[o.r], p = oPrice(o), h = o.h || [], ch = h.length > 1 ? h[h.length - 1][1] - h[h.length - 2][1] : 0, on = !!TRK.o[o.i];
  const tr = (o.t || []).map(t => { const v = o.tp?.[t]; return `<span class="tag">${TRANS[t]}${v ? ` ${v > 0 ? '+' : '−'}${oZl(Math.abs(v))}` : ''}</span>`; }).join('');
  const sz = (o.sz || []).length ? `<span class="tag">${o.sz.length > 2 && o.sz[o.sz.length - 1] - o.sz[0] === o.sz.length - 1 ? `${o.sz[0]}–${o.sz[o.sz.length - 1]}` : o.sz.join(', ')}-os.</span>` : '';
  return `<article class="offer${o.st === 'full' ? ' full' : ''}" data-i="${o.i}">
    <div class="o-main">
      <p class="o-when"><b>${dSpan(o)}</b> · ${oDays(o)} dni${isLm(o) ? ' <span class="badge">last minute</span>' : ''}${o.st === 'full' ? ' <span class="tag bad">brak miejsc</span>' : o.st === 'few' ? ' <span class="tag warn">ostatnie miejsca</span>' : ''}</p>
      <h3><a href="${ext(o.u)}" target="_blank" rel="noopener">${esc(o.n)}</a></h3>
      <p class="o-loc"><span>${esc(o.loc || '')}</span></p>
      <p class="tags">${x ? `<button type="button" class="tag res" data-r="${x.id}" title="${esc(x.n)}. Zobacz ten ośrodek: trasy, ocena, dojazd">${ICON.mt}${o.rn ? 'Ośrodek najbliżej' : 'Ośrodek'}: ${esc(x.n.replace(/ \(.*\)| *,.*/g, ''))}<span aria-hidden="true"> ›</span></button>` : ''}${tr}<span class="tag${o.ski ? ' ok' : ''}">${o.ski ? 'Skipass w cenie' : o.ski === false ? 'Bez skipassu' : 'Skipass: sprawdź w ofercie'}</span>${sz}</p>
      <p class="o-ag1"><b>${esc(b.n)}</b> ${o.rt ? `<span><b class="st1">★</b> ${nf1.format(o.rt[0])}/${o.rt[1]} ocena klientów o tym wyjeździe</span> <a href="${ext(o.u)}" target="_blank" rel="noopener">${opin(o.rc)}</a>` : agRate(b)}</p>
    </div>
    <div class="o-side">
      <p class="o-price">${o.po > o.p ? `<s>${oZl(o.po)}</s> ` : ''}<b>${oZl(p)}</b><small>za osobę${b.per2 ? ' przy 2 osobach w pokoju' : ''}${p !== o.p ? ', z dojazdem według filtra' : ''}</small>${o.p2 ? `<small>${oZl(o.p2)} za 2 osoby</small>` : ''}${o.pe ? `<small>${nf0.format(o.pe)} € według biura</small>` : ''}</p>
      ${ch ? `<p class="o-ch ${ch < 0 ? 'dn' : 'up'}">${ch < 0 ? '▼' : '▲'} ${tz(Math.abs(ch), o)} od ${dFmt(h[h.length - 1][0])}</p>` : ''}
      <button type="button" class="o-trk" data-trk="${o.i}" aria-pressed="${on}">${bell}${on ? 'Śledzisz cenę' : 'Śledź cenę'}</button>
      <a class="btn o-go" href="${ext(o.u)}" target="_blank" rel="noopener">Zobacz ofertę</a>
    </div>
  </article>`;
}
let resById = {}, offById = {}, offSys = {}, offCnt = {}, offVia = {}, offLive = [], resY = 0, fromOff = '';
// aktualne oferty ośrodka; duży region liczy też oferty swoich części (np. Paradiski: La Plagne i Les Arcs)
function offLink(x) {
  if (!OFF) return '';
  const n = offCnt[x.id], via = !n && resById[offVia[x.id]];
  if (via) return `<a class="main of-l" href="#oferty" data-offers="${via.id}" title="Oferty biur podróży na wyjazd do regionu: ${esc(via.n)}">${ICON.tag}Oferty w regionie <small>${nf0.format(offCnt[via.id])}</small></a>`;
  return n ? `<a class="main of-l" href="#oferty" data-offers="${x.id}" title="${offers(n)} biur podróży na wyjazd do tego ośrodka">${ICON.tag}Oferty <small>${nf0.format(n)}</small></a>`
    : `<span class="of-0" title="Biura, które sprawdzamy, nie mają teraz wolnych ofert wyjazdu do tego ośrodka">${ICON.tag}Oferty 0</span>`;
}
function countOffers() {
  const up = {}, own = {}; offSys = {}; offCnt = {}; offVia = {}; offLive = [];
  const byName = Object.fromEntries(DATA.map(x => [x.n, x.id]));
  for (const x of DATA) { const a = [x.id]; for (let p = x.p; p && byName[p] && !a.includes(byName[p]); p = resById[byName[p]].p) a.push(byName[p]); up[x.id] = a; }
  for (const o of OFF.o) { if (!o.r || !up[o.r]) continue; offSys[o.i] = up[o.r]; if (o.st !== 'full' && day(o.d1) >= today()) { own[o.r] = 1; offLive.push(o); for (const i of up[o.r]) offCnt[i] = (offCnt[i] || 0) + 1; } }
  // część regionu bez własnych ofert prowadzi do ofert przypisanych całemu regionowi
  for (const x of DATA) if (!offCnt[x.id] && own[byName[x.p]]) offVia[x.id] = byName[x.p];
  for (const x of DATA) x.of = offCnt[x.id] || offCnt[offVia[x.id]] || 0;  // do sortowania
}
function offersFor(id) {
  resY = scrollY; fromOff = ''; of = {...offFresh(), sort:'p', r:id}; for (const i of ['oFrom', 'oTo', 'oMin', 'oMax', 'oQ']) $(i).value = '';
  offShown = OFF_PAGE; showTab(true, true); scrollTo(0, 0);
}
function changes() {
  const out = []; if (!OFF) return out;
  const cmp = (o, was, by) => { if (o && was && tv(o) !== was && !out.some(c => c.o === o)) out.push({o, was, by}); };
  for (const [i, t] of Object.entries(TRK.o)) {
    const o = offById[i];
    if (o) cmp(o, t.p, '');
    else if (day(t.d1) >= today() && OFF.b[t.b]?.upd === OFF.updated) out.push({gone:t, i});
  }
  for (const [k, t] of Object.entries(TRK.b)) {
    let fresh = 0;
    if (!OFF.b[k]) continue;
    for (const o of OFF.o) if (o.b === k) { if (t.s[o.i]) cmp(o, t.s[o.i], k); else fresh++; }
    if (fresh) out.push({fresh, k});
  }
  return out;
}
const snap = k => Object.fromEntries(OFF.o.filter(o => o.b === k).map(o => [o.i, tv(o)]));
const trkOf = o => ({p:tv(o), n:o.n, b:o.b, d1:o.d1, d2:o.d2, u:o.u});
function seen() {
  for (const i of Object.keys(TRK.o)) { const o = offById[i]; if (o) TRK.o[i] = trkOf(o); else if (day(TRK.o[i].d1) < today() || OFF.b[TRK.o[i].b]?.upd === OFF.updated) delete TRK.o[i]; }
  for (const k of Object.keys(TRK.b)) if (OFF.b[k]) TRK.b[k] = {s:snap(k)};
  saveTrk();
}
function renderChanges() {
  const c = changes(), bar = $('chgBar'), n = c.length;
  $('chgN').hidden = !n; $('chgN').textContent = n;
  $('oTrkN').textContent = Object.keys(TRK.o).length + Object.keys(TRK.b).length;
  if (!n) { bar.innerHTML = ''; return; }
  c.sort((a, b) => (a.o ? tv(a.o) - a.was : 0) - (b.o ? tv(b.o) - b.was : 0));
  const li = x => x.o ? `<li><a href="${ext(x.o.u)}" target="_blank" rel="noopener">${esc(x.o.n)}</a>, ${dFmt(x.o.d1)}–${dFmt(x.o.d2)} (${esc(OFF.b[x.o.b].n)}): <b class="${tv(x.o) < x.was ? 'dn' : 'up'}">${tv(x.o) < x.was ? 'taniej' : 'drożej'} o ${tz(Math.abs(tv(x.o) - x.was), x.o)}</b>, było ${tz(x.was, x.o)}, jest ${tz(tv(x.o), x.o)}</li>`
    : x.gone ? `<li><a href="${ext(x.gone.u)}" target="_blank" rel="noopener">${esc(x.gone.n)}</a>, ${dFmt(x.gone.d1)}–${dFmt(x.gone.d2)} (${esc(OFF.b[x.gone.b].n)}): nie widzę już tej oferty na liście biura, sprawdź na jego stronie</li>`
    : `<li>${esc(OFF.b[x.k].n)}: ${x.fresh} ${plural(x.fresh, 'nowa oferta', 'nowe oferty', 'nowych ofert')}</li>`;
  bar.innerHTML = `<section class="chg" aria-label="Zmiany w śledzonych ofertach"><h2>${bell}Zmiany w śledzonych: ${n}</h2><ul>${c.slice(0, 5).map(li).join('')}</ul>${n > 5 ? `<details><summary>Pokaż pozostałe (${n - 5})</summary><ul>${c.slice(5, 105).map(li).join('')}</ul></details>` : ''}<button type="button" class="btn" id="chgOk">OK, przeczytane</button></section>`;
}
function renderOffers() {
  if (!OFF) { $('oOut').innerHTML = `<p class="empty">${offErr ? 'Nie udało się wczytać ofert. Odśwież stronę.' : 'Wczytuję oferty…'}</p>`; return; }
  const press = (id, f) => $(id).querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', f(c.dataset.v)));
  press('oKind', v => v === of.kind); press('oSki', v => v === of.ski); press('oTrans', v => of.t.includes(v));
  const val = (id, v) => { if (document.activeElement !== $(id)) $(id).value = v; };
  val('oFrom', of.a); val('oTo', of.z); val('oMin', of.min || ''); val('oMax', of.max || ''); val('oQ', of.q);
  $('oPpl').value = of.ppl; $('oFull').checked = of.full; $('oSort').value = of.sort; $('oTrk').setAttribute('aria-pressed', of.trk);
  const all = OFF.o.filter(o => offPass(o, true)), no = of.ppl ? all.filter(o => !o.sz).length : 0;
  offList = all.filter(o => offPass(o)).sort(oSort[of.sort] || oSort.d);
  $('oPplHint').textContent = no ? `${offers(no)} bez podanej wielkości pokoju ${plural(no, 'jest ukryta', 'są ukryte', 'jest ukrytych')}.` : 'Przy hotelach biura często nie podają wielkości pokoju.';
  const keep = of.ag, cnt = {}; of.ag = []; for (const o of OFF.o) if (offPass(o)) cnt[o.b] = (cnt[o.b] || 0) + 1; of.ag = keep;
  $('oAg').innerHTML = Object.entries(OFF.b).map(([k, b]) => `<div class="ag-r"><label class="switch"><input type="checkbox" data-ag="${k}"${of.ag.includes(k) ? ' checked' : ''}><span>${esc(b.n)} <small>${cnt[k] || 0}</small></span></label>
    <button type="button" class="o-trk" data-trb="${k}" aria-pressed="${!!TRK.b[k]}" aria-label="${TRK.b[k] ? 'Przestań śledzić biuro' : 'Śledź ceny biura'} ${esc(b.n)}">${bell}${TRK.b[k] ? 'Śledzisz' : 'Śledź'}</button></div>`).join('');
  const n = offList.length; $('oHits').textContent = offers(n);
  const act = [of.kind, of.a || of.z, of.min || of.max, of.t.length, of.ski, of.ppl, of.q, of.ag.length].filter(Boolean).length;
  $('oCount').hidden = !act; $('oCount').textContent = act;
  const rx = of.r && resById[of.r];
  $('oFor').hidden = !rx;
  if (rx) $('oFor').innerHTML = `<span>Oferty dla ośrodka</span><b>${esc(rx.n)}</b><button type="button" class="link-btn" id="oBack">Wróć do ośrodka</button><button type="button" class="link-btn" id="oAll">Pokaż wszystkie oferty</button>`;
  $('oActive').textContent = `${offers(n)}${of.trk ? ' wśród śledzonych wyjazdów i biur' : ''}. Ceny za osobę, odczytane ${dFmt(OFF.updated, true)}; przed rezerwacją sprawdź je na stronie biura.`;
  $('oOut').innerHTML = n ? offList.slice(0, offShown).map(offCard).join('') + (n > offShown ? `<button type="button" class="more-rows" id="oMore">Pokaż kolejne ${Math.min(OFF_PAGE, n - offShown)} z ${nf0.format(n - offShown)} pozostałych</button>` : '')
    : `<div class="empty"><p>${of.trk && !Object.keys(TRK.o).length && !Object.keys(TRK.b).length ? 'Nic jeszcze nie śledzisz. Kliknij „Śledź cenę” przy wyjeździe albo „Śledź” przy biurze w filtrach.' : 'Żadna oferta nie spełnia tych warunków. Poszerz termin albo odznacz część filtrów.'}</p><button type="button" class="btn" data-oreset>Wyczyść filtry</button></div>`;
  const old = Object.values(OFF.b).filter(b => b.upd !== OFF.updated);
  $('oCredit').innerHTML = `Oferty: ${Object.values(OFF.b).map(b => `<a href="${ext(b.url)}" target="_blank" rel="noopener">${esc(b.n)}</a>`).join(', ')}. Ceny w euro przeliczone na złote kursem ze strony biura.${old.length ? ` Dziś nie udało się odświeżyć: ${old.map(b => `${esc(b.n)}${b.upd ? ` (oferty z ${dFmt(b.upd)})` : ''}`).join(', ')}.` : ''}`;
  $('oAlso').innerHTML = `<h2>Szukaj też w tych biurach</h2><p class="hint">Ich ofert nie pokazuję powyżej, bo regulamin na to nie pozwala albo strona nie podaje cen w sposób, który da się odczytać.</p><ul>${OFF.link.map(l => `<li><a href="${ext(l.url)}" target="_blank" rel="noopener">${esc(l.n)}</a>${l.lm ? ` · <a href="${ext(l.lm)}" target="_blank" rel="noopener">last minute</a>` : ''}<small>${esc(l.d)}</small></li>`).join('')}</ul>`;
}
function offUpdate() { offShown = OFF_PAGE; saveOff(); renderOffers(); }
function showTab(off, push) {
  offTab = off; document.body.classList.toggle('tab-off', off);
  $('viewOff').hidden = !off; $('viewRes').hidden = off;
  $('tabOff').setAttribute('aria-pressed', off); $('tabRes').setAttribute('aria-pressed', !off);
  if (push) history.pushState(null, '', off ? '#oferty' : location.pathname + location.search);
  if (off) renderOffers();
}
function bindOffers() {
  let back = 0;
  $('oPpl').insertAdjacentHTML('beforeend', [1,2,3,4,5,6,7,8,9,10,12].map(n => `<option value="${n}">${n} ${plural(n, 'osoby', 'osób', 'osób')}</option>`).join(''));
  $('tabOff').addEventListener('click', () => { if (!offTab) { showTab(true, true); if (back) scrollTo(0, back); } });
  $('tabRes').addEventListener('click', () => { if (offTab) { back = 0; fromOff = ''; showTab(false, true); } });
  addEventListener('popstate', () => showTab(location.hash === '#oferty'));
  const chip = (id, f) => $(id).addEventListener('click', e => { const c = e.target.closest('.chip'); if (c) { f(c.dataset.v); offUpdate(); } });
  chip('oKind', v => of.kind = v); chip('oSki', v => of.ski = v);
  chip('oTrans', v => of.t = of.t.includes(v) ? of.t.filter(t => t !== v) : [...of.t, v]);
  const on = (id, ev, f) => $(id).addEventListener(ev, e => { f(e.target); offUpdate(); });
  on('oFrom', 'change', t => of.a = t.value); on('oTo', 'change', t => of.z = t.value);
  on('oMin', 'input', t => of.min = +t.value || 0); on('oMax', 'input', t => of.max = +t.value || 0);
  on('oPpl', 'change', t => of.ppl = +t.value); on('oSort', 'change', t => of.sort = t.value); on('oFull', 'change', t => of.full = t.checked);
  let qt; $('oQ').addEventListener('input', e => { clearTimeout(qt); qt = setTimeout(() => { of.q = e.target.value.trim(); offUpdate(); }, 150); });
  $('oTrk').addEventListener('click', () => { of.trk = !of.trk; offUpdate(); });
  const reset = () => { of = {...offFresh(), sort:of.sort}; for (const i of ['oFrom', 'oTo', 'oMin', 'oMax', 'oQ']) $(i).value = ''; offUpdate(); };
  $('oReset').addEventListener('click', reset);
  $('chgBar').addEventListener('click', e => { if (e.target.closest('#chgOk')) { seen(); renderChanges(); renderOffers(); } });
  const track = (key, id, make, name) => {
    const add = !TRK[key][id]; if (add) TRK[key][id] = make(); else delete TRK[key][id];
    saveTrk(); renderChanges(); renderOffers();
    toast(add ? `Śledzisz: ${name}. O zmianie ceny dowiesz się po otwarciu strony.` : `Nie śledzisz już: ${name}`);
  };
  $('oAg').addEventListener('change', e => { const k = e.target.dataset.ag; if (k) { of.ag = e.target.checked ? [...of.ag, k] : of.ag.filter(a => a !== k); offUpdate(); $('oAg').querySelector(`[data-ag="${k}"]`)?.focus(); } });
  $('oAg').addEventListener('click', e => { const b = e.target.closest('[data-trb]'); if (b) { const k = b.dataset.trb; track('b', k, () => ({s:snap(k)}), 'biuro ' + OFF.b[k].n); $('oAg').querySelector(`[data-trb="${k}"]`)?.focus(); } });
  $('oOut').addEventListener('click', e => {
    if (e.target.closest('#oMore')) { offShown += OFF_PAGE; renderOffers(); return; }
    if (e.target.closest('[data-oreset]')) { reset(); return; }
    const t = e.target.closest('[data-trk]'), r = e.target.closest('[data-r]');
    if (t) { const o = offById[t.dataset.trk]; track('o', o.i, () => trkOf(o), o.n); $('oOut').querySelector(`[data-trk="${o.i}"]`)?.focus({preventScroll:true}); }
    if (r && resById[r.dataset.r]) { back = scrollY; fromOff = r.dataset.r; showTab(false, true); pick(resById[r.dataset.r]); }
  });
  $('oFor').addEventListener('click', e => {
    if (e.target.id === 'oBack') { const y = resY; showTab(false, true); scrollTo(0, y); }
    if (e.target.id === 'oAll') { of.r = ''; offUpdate(); }
  });
  // panel filtrów na węższych ekranach
  const f = $('oFilters'), narrow = matchMedia('(max-width:1250px)');
  const inert = () => { f.inert = narrow.matches && !f.classList.contains('open'); };
  const close = () => { if (!f.classList.contains('open')) return; f.classList.remove('open'); $('scrim').hidden = true; inert(); $('oOpen').focus(); };
  $('oOpen').addEventListener('click', () => { f.classList.add('open'); $('scrim').hidden = false; inert(); $('oClose').focus(); });
  $('oClose').addEventListener('click', close); $('scrim').addEventListener('click', close);
  addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  narrow.addEventListener?.('change', () => { close(); inert(); }); inert();
}
function offReady() {
  if (!OFF) return;
  resById = Object.fromEntries(DATA.map(x => [x.id, x])); offById = Object.fromEntries(OFF.o.map(o => [o.i, o]));
  for (const o of OFF.o) o._f = fold(`${o.n} ${o.loc || ''} ${resById[o.r]?.n || ''} ${OFF.b[o.b].n}`);
  countOffers(); $('offSec').hidden = false; render(); renderChanges(); if (offTab) renderOffers();
}
offShown = OFF_PAGE; bindOffers(); showTab(location.hash === '#oferty');
fetch('offers.json', {cache:'no-cache'}).then(r => r.ok ? r.json() : Promise.reject(new Error(r.status)))
  .then(d => { OFF = d; offReady(); })
  .catch(err => { offErr = err.message; if (offTab) renderOffers(); });
}
