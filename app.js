'use strict';
{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const css = n => { const e = document.createElement('i'); e.style.color = `var(--${n})`; document.body.append(e); const c = getComputedStyle(e).color; e.remove(); return c; };
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { say("Couldn't save. This browser's storage is full or turned off."); return false; } };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toJSON().slice(0, 10); };
const hm = min => { min = Math.round(min / 5) * 5; const h = Math.floor(min / 60), m = min % 60; return h ? (m ? `${h} hr ${m} min` : `${h} hr`) : `${m} min`; };
const mi = m => m < 10 ? (Math.round(m * 10) / 10).toString() : Math.round(m).toLocaleString('en-US');
const dist = (a, b) => { const k = Math.cos((a.la + b.la) * Math.PI / 360); return Math.hypot((a.la - b.la) * 69.05, (a.lo - b.lo) * 69.17 * k); };
const niceDate = d => { const [y, m, a] = d.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, a).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); };
let sayT;
function say(t) { $('say').textContent = t; $('say').hidden = false; clearTimeout(sayT); sayT = setTimeout(() => $('say').hidden = true, 5000); }

const CATS = { stamp: 'Park stamps', museum: 'Museums', landmark: 'Landmarks', roadside: 'Roadside fun', scenic: 'Scenic' };
const KINDS = ['History', 'Art', 'Science and nature', 'Planes, trains and cars', 'Zoos and gardens', 'Kids'];
const STAY = { stamp: 120, museum: 90, landmark: 45, roadside: 30, scenic: 45, place: 60 };
const EXAMPLES = [
  ['Pittsburgh to Yellowstone', [40.4406, -79.9959, 'Pittsburgh, PA'], [44.4582, -110.8292, 'Yellowstone National Park']],
  ['Chicago to Santa Monica', [41.8781, -87.6298, 'Chicago, IL'], [34.0094, -118.4973, 'Santa Monica, CA'], [38.627, -90.1994, 'St. Louis, MO'], [35.4676, -97.5164, 'Oklahoma City, OK'], [35.0844, -106.6504, 'Albuquerque, NM']],
  ['Columbus to Acadia', [39.9612, -82.9988, 'Columbus, OH'], [44.409, -68.2475, 'Acadia National Park']]];

// ---- What's saved ----
let trips = read('road.trips', []), cur = read('road.cur', ''), stamps = read('road.stamps', {}), prefs = Object.assign({ width: 10, cats: ['stamp', 'museum', 'landmark', 'roadside', 'scenic'], famous: true, hideGot: false, kind: '', range: 400, brk: 2, map: 'half', mapPct: 33 }, read('road.prefs', {}));
const fresh = () => ({ id: uid(), name: '', pts: [], round: false, hours: 6, date: '', route: null, log: {} });
let trip = trips.find(t => t.id === cur) || fresh();
function save() {
  if (trip.pts.some(Boolean) || Object.keys(trip.log || {}).length) { const i = trips.findIndex(t => t.id === trip.id); i < 0 ? trips.unshift(trip) : trips[i] = trip; }
  write('road.trips', trips); write('road.cur', trip.id);
}
const setPref = (k, v) => { prefs[k] = v; write('road.prefs', prefs); };
const brief = n => n.split(',')[0].replace(/(.) National (Park|Monument|Historic|Memorial|Recreation|Sea|Lake|Battle|Military|Preserve|River|Scenic).*/, '$1');
const nameOf = t => t.name || (t.pts.length > 1 ? `${brief(t.pts[0].n)} to ${brief(t.pts.find(p => p.dest)?.n || '')}` : 'New trip');

// ---- Photos and fetched data live in IndexedDB ----
const idb = new Promise((ok, no) => { const q = indexedDB.open('road-trip', 1); q.onupgradeneeded = () => { q.result.createObjectStore('photos'); q.result.createObjectStore('data'); }; q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
idb.catch(() => {});
const box = async (store, how, ...a) => { const t = (await idb).transaction(store, how === 'get' ? 'readonly' : 'readwrite'), q = t.objectStore(store)[how](...a); return new Promise((ok, no) => { t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }); };

// ---- Places ----
let P = [], byId = {}, towns = [], parks = [], found = [], extraPlaces = [], shown = 40, open = '';
const nps = c => `https://www.nps.gov/${c}/`;
const LIVE = 'https://raw.githubusercontent.com/zmkraus32/road-trip/live/';
let base = [], live = { parks: {}, stamps: [], alerts: {}, date: '' }, musDate = '';
async function loadPlaces() {
  const get = async n => (await fetch(`data/${n}.json`)).json();
  const [pk, ic] = await Promise.all([get('parks'), get('icons')]);
  const kind = { Roadside: 'roadside', Town: 'roadside', Scenic: 'scenic', Museum: 'museum', Landmark: 'landmark' };
  base = pk.map(p => ({ id: 'p' + p[0], cat: 'stamp', code: p[0], nps: p[7], n: p[1], s: p[2], la: p[3], lo: p[4], region: p[5], d: p[6], url: nps(p[7]), fam: 1 }));
  const icons = ic.map(p => ({ id: 'i' + p[0], cat: kind[p[4]], n: p[0], s: p[1], la: p[2], lo: p[3], d: p[5], fam: 1 }));
  parks = base; P = parks.concat(icons); index(); draw();
  const saved = n => box('data', 'get', n).catch(() => null), newer = (a, b) => a && a.date > b.date ? a : b;
  const [mu, lp, lm, tw, smu, slp] = await Promise.all([get('museums'), get('live-parks'), get('landmarks'), get('towns'), saved('museums'), saved('parks')]);
  towns = tw.map(t => ({ n: `${t[0]}, ${t[1]}`, la: t[2], lo: t[3], pop: t[4] }));
  const marks = lm.map(l => ({ id: 'l' + l[0] + l[1], cat: 'landmark', n: l[0], s: l[1], la: l[2], lo: l[3], fam: 0, d: 'National Historic Landmark. Some are private and can only be seen from outside.', url: l[4] && 'https://en.wikipedia.org/wiki/' + l[4] }));
  let m = newer(smu, mu), l = newer(slp, lp);
  const build = () => { useLive(l); P = parks.concat(icons, museums(m, icons), marks); index(); draw(); };
  build(); ready = true; suggest();
  const age = d => (Date.now() - new Date(d)) / 864e5; let fresh = false;
  for (const [n, d, days] of [['parks', l, .5], ['museums', m, 20]]) if (age(d.date) > days) {
    try { const j = await call(LIVE + n + '.json', 60000); if (j.date > d.date && (n === 'parks' ? j.stamps.length > 700 : j.list.length > 5000)) { n === 'parks' ? l = j : m = j; fresh = true; await box('data', 'put', j, n).catch(() => {}); } } catch { /* the saved copy still works */ }
  }
  if (fresh) build();
}
const words = n => new Set(n.toLowerCase().match(/[a-z]{4,}/g)?.filter(w => !/^(museum|national|center|historic|site|park|state|history|the|visitor)$/.test(w)));
function museums(m, icons) {
  musDate = m.date; const near = icons.concat(parks).map(p => ({ p, w: words(p.n) }));
  return m.list.filter(x => !near.some(({ p, w }) => Math.abs(p.la - x[3]) < .02 && Math.abs(p.lo - x[4]) < .025 && [...words(x[0])].some(a => w.has(a))))
    .map(x => ({ id: 'm' + x[0] + x[1] + x[2], cat: 'museum', n: x[0], s: x[1], c: x[2], la: x[3], lo: x[4], k: x[5], fam: x[6] >= 3, star: x[6], url: x[7], hrs: x[8], osm: 1 }));
}
/** Adds stamp spots to the parks, and lists trail and related sites that aren't park units. */
function useLive(l) {
  live = l; const by = {}; for (const p of base) { by[p.code.toLowerCase()] = [p]; by[p.nps] = [p]; p.spots = []; p.best = null; }
  by.seki = [...(by.sequ || []), ...(by.kica || [])];
  const extra = {}, solo = [];
  for (const [id, n, codes, at, dir, hours] of l.stamps) {
    const spot = { id, n, la: at?.[0], lo: at?.[1], dir, hours, codes }, mine = codes.flatMap(c => by[c] || []);
    for (const p of new Set(mine)) p.spots.push(spot);
    for (const c of codes) if (!by[c]) { const [name, st] = l.parks[c]; (extra[c] ||= { id: 'p' + c.toUpperCase(), cat: 'stamp', code: c.toUpperCase(), nps: c, n: name.trim(), s: st.split(',').length > 3 ? 'Several states' : st, region: 'Trails and related sites', url: nps(c), fam: 1, spots: [], listOnly: true }).spots.push(spot); }
    if (!mine.length && at) { const c = codes[0]; solo.push({ id: 's' + id, cat: 'stamp', code: c.toUpperCase(), nps: c, n, s: l.parks[c][1].length < 3 ? l.parks[c][1] : '', la: at[0], lo: at[1], d: `Has the ${l.parks[c][0].trim()} stamp.`, url: nps(c), fam: 1, spots: [spot], best: spot }); }
  }
  parks = base.concat(solo); book = base.concat(Object.values(extra));
}
let book = [];
const alertsFor = p => (live.alerts[p.nps] || []).concat(p.code === 'SEQU' || p.code === 'KICA' ? live.alerts.seki || [] : []);
const LEVEL = ['Closure notice', 'Danger', 'Caution'];
/** What a visitor center says about its hours on a date: today's hours, an exception, or closed. */
function hoursOn(spot, d) {
  if (!spot?.hours) return ''; const [week, ex] = spot.hours, iso = new Date(d - d.getTimezoneOffset() * 6e4).toJSON().slice(0, 10), e = ex.find(x => x[0] <= iso && iso <= x[1]);
  return (e ? e[3] : week)[d.getDay()] || '';
}
const index = () => { byId = Object.fromEntries(P.concat(book.filter(p => p.listOnly), extraPlaces).map(p => [p.id, p])); };

// ---- Map ----
const map = L.map('map', { zoomControl: false, preferCanvas: true, worldCopyJump: false }).setView([38, -96], 4);
L.control.zoom({ position: 'bottomright' }).addTo(map);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { crossOrigin: 'anonymous', maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
const gLine = L.layerGroup().addTo(map), gDots = L.layerGroup().addTo(map), gPins = L.layerGroup().addTo(map);
let paint = {};
const repaint = () => { for (const c of [...Object.keys(CATS), 'place', 'bg', 'act']) paint[c] = css(c); };
repaint();
matchMedia('(prefers-color-scheme:dark)').addEventListener('change', () => { repaint(); draw(); });
// The map can be hidden. Anything it was asked to frame meanwhile waits until it has room.
let waiting = false; const roomy = () => $('map').clientHeight > 60 && $('map').clientWidth > 60;
const frameUS = () => roomy() ? map.fitBounds([[25, -124], [49, -67]]) : waiting = true;
new ResizeObserver(() => { map.invalidateSize({ animate: false }); if (waiting && roomy()) { waiting = false; shape() ? fit() : frameUS(); } }).observe($('map'));
const inTrip = p => trip.pts.some(q => q.id === p.id);
const alarm = p => { const a = p.cat === 'stamp' && alertsFor(p).find(x => x[0] < 2); return a ? LEVEL[a[0]] : ''; };
function popup(p) {
  const d = document.createElement('div');
  d.innerHTML = `<b>${esc(p.n)}</b><p>${esc([p.c, p.s].filter(Boolean).join(', '))}</p>${more(byId[p.id] || p)}${links(p)}${trip.route && !trip.pts.some(q => q.id === p.id && (q.dest || q.id === 'start')) ? `<button type="button" class="go">${inTrip(p) ? 'Remove from trip' : 'Add to trip'}</button>` : ''}`;
  d.querySelector('button')?.addEventListener('click', () => { map.closePopup(); inTrip(p) ? removeStop(p.id) : addStop(p); });
  return d;
}
function more(p) {
  let h = p.d ? `<p>${esc(p.d)}</p>` : '';
  if (p.cat === 'stamp' && live.date) {
    const al = alertsFor(p), at = (p.spots || []), best = p.spot || p.best?.n, list = at.slice().sort((a, b) => (b.n === best) - (a.n === best)).slice(0, 12);
    for (const a of al.slice(0, 5)) h += `<details class="alert a${a[0]}"><summary>${LEVEL[a[0]]}: ${esc(a[1])}</summary><p>${esc(a[2])}</p>${a[3] ? `<a href="${esc(a[3])}" target="_blank" rel="noopener">More about this</a>` : ''}</details>`;
    if (al.length > 5) h += `<p class="small">${al.length - 5} more notices on nps.gov.</p>`;
    if (list.length) h += `<p><b>Where the stamp is</b></p><ul class="spots">${list.map(s => { const other = s.codes.filter(c => c !== p.nps && c !== 'seki' && live.parks[c]).map(c => live.parks[c][0].trim()); return `<li>${esc(s.n)}${s.la ? ` <a href="https://www.google.com/maps/search/?api=1&query=${s.la},${s.lo}" target="_blank" rel="noopener">Map</a>` : ''}${other.length ? `<small>Also: ${esc(other.join(', '))}</small>` : ''}</li>`; }).join('')}</ul>${at.length > 12 ? `<p class="small">and ${at.length - 12} more.</p>` : ''}`;
    else h += '<p class="small">The Park Service doesn\'t list a stamp spot here. Call the park before you go.</p>';
  }
  if (p.osm && p.hrs) h += `<p>Hours: ${esc(p.hrs.replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su)\b/g, d => ({ Mo: 'Mon', Tu: 'Tue', We: 'Wed', Th: 'Thu', Fr: 'Fri', Sa: 'Sat', Su: 'Sun' }[d])))}</p>`;
  return h;
}
const links = p => `<div class="links">${p.url && /^https?:\/\//.test(p.url) ? `<a href="${esc(p.url)}" target="_blank" rel="noopener">${p.cat === 'stamp' ? 'Hours and alerts on nps.gov' : p.url.includes('wikipedia') ? 'About it on Wikipedia' : 'Website'}</a> ` : ''}<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.n + ' ' + [p.c, p.s].filter(Boolean).join(' '))}" target="_blank" rel="noopener">Open in Google Maps</a></div>`;
function dot(p) {
  const small = map.getZoom() < 5 ? 3 : 0;
  const got = p.cat === 'stamp' && stamps[p.code];
  const q = view !== 'book' && trip.route && p.best || p;
  return L.circleMarker([q.la, q.lo], { radius: (p.cat === 'stamp' ? 8 : 6) - small, color: p.cat === 'stamp' ? paint.stamp : paint.bg, weight: p.cat === 'stamp' ? 3 - small / 2 : 1.5, fillColor: p.cat === 'stamp' && !got ? paint.bg : paint[p.cat], fillOpacity: 1 }).bindPopup(() => popup(p), { maxWidth: 260 });
}
function drawMap() {
  gLine.clearLayers(); gDots.clearLayers(); gPins.clearLayers();
  const line = shape();
  if (line) { const ll = line.map(p => [p.la, p.lo]); L.polyline(ll, { color: '#fff', weight: 9, interactive: false }).addTo(gLine); L.polyline(ll, { color: '#4a2a78', weight: 5, interactive: false }).addTo(gLine); }
  const list = view === 'book' || !line ? parks.filter(p => p.la) : found.filter(p => !inTrip(p));
  for (const p of list.slice().reverse()) gDots.addLayer(dot(p));
  for (const p of extraPlaces) if (!inTrip(p)) gDots.addLayer(dot(p));
  trip.pts.forEach((p, i) => p && gPins.addLayer(L.marker([p.la, p.lo], { title: p.n, icon: L.divIcon({ className: 'pin', html: i ? (p.dest ? '★' : i) : 'A', iconSize: [30, 30] }) }).bindPopup(() => popup(p))));
}
const fit = () => { const l = shape(); if (l && !roomy()) { waiting = true; return; } if (l) map.fitBounds(L.latLngBounds(l.map(p => [p.la, p.lo])), { padding: [24, 24] }); };

// ---- Routing: OSRM's public server, then Valhalla's ----
function decode(str, f = 1e5) {
  const out = []; let i = 0, la = 0, lo = 0;
  const n = () => { let b, s = 0, r = 0; do { b = str.charCodeAt(i++) - 63; r |= (b & 31) << s; s += 5; } while (b >= 32); return r & 1 ? ~(r >> 1) : r >> 1; };
  while (i < str.length) { la += n(); lo += n(); out.push({ la: la / f, lo: lo / f }); }
  return out;
}
function encode(pts) {
  let s = '', a = 0, b = 0;
  const w = v => { v = v < 0 ? ~(v << 1) : v << 1; while (v >= 32) { s += String.fromCharCode((32 | v & 31) + 63); v >>= 5; } s += String.fromCharCode(v + 63); };
  for (const p of pts) { const la = Math.round(p.la * 1e5), lo = Math.round(p.lo * 1e5); w(la - a); w(lo - b); a = la; b = lo; }
  return s;
}
const thin = (pts, gap) => pts.filter((p, i) => { if (!i || i === pts.length - 1 || dist(p, thin.last) >= gap) { thin.last = p; return true; } return false; });
const call = async (url, ms = 25000) => { const r = await fetch(url, { signal: AbortSignal.timeout(ms) }); if (!r.ok && r.status !== 400) throw Error(r.status); return r.json(); };
async function osrm(p) {
  const j = await call(`https://router.project-osrm.org/route/v1/driving/${p.map(q => q.lo.toFixed(5) + ',' + q.la.toFixed(5)).join(';')}?overview=full&geometries=polyline`);
  if (j.code === 'NoRoute') throw Object.assign(Error('none'), { none: 1 });
  if (j.code !== 'Ok') throw Error(j.code);
  const r = j.routes[0];
  return { pts: decode(r.geometry), legs: r.legs.map(l => ({ m: l.distance / 1609.344, t: l.duration / 60 })) };
}
async function valhalla(p) {
  const j = await call('https://valhalla1.openstreetmap.de/route?json=' + encodeURIComponent(JSON.stringify({ locations: p.map(q => ({ lat: q.la, lon: q.lo })), costing: 'auto', units: 'miles', directions_type: 'none' })));
  if (!j.trip) throw Error('valhalla');
  return { pts: j.trip.legs.flatMap(l => decode(l.shape, 1e6)), legs: j.trip.legs.map(l => ({ m: l.summary.length, t: l.summary.time / 60 })) };
}
let geo = null, geoFor = '', job = 0;
function shape() { if (!trip.route) return null; if (geoFor !== trip.route.g) { geoFor = trip.route.g; geo = decode(geoFor); } return geo; }
const seq = () => trip.round && trip.pts.length > 1 ? [...trip.pts, trip.pts[0]] : trip.pts;
const direct = () => { const d = trip.pts.find(p => p.dest); return d && trip.pts.length > 1 ? trip.round ? [trip.pts[0], d, trip.pts[0]] : [trip.pts[0], d] : []; };
const keyOf = l => JSON.stringify(l.map(p => [p.la, p.lo]));
const sums = legs => ({ m: legs.reduce((a, l) => a + l.m, 0), t: legs.reduce((a, l) => a + l.t, 0) });
const baseOk = () => trip.base?.key === keyOf(direct());
/** The same trip with no stops, to compare against. */
async function compare() {
  const t = trip, d = direct(), key = keyOf(d); if (d.length < 2 || baseOk()) return;
  for (const f of [osrm, valhalla]) { try { const r = await f(d); if (t === trip && key === keyOf(direct())) { t.base = { ...sums(r.legs), key }; save(); redraw(); } return; } catch { /* the comparison waits for the next change */ } }
}
async function reroute(refit) {
  const me = ++job;
  if (trip.pts.length < 2) { trip.route = null; save(); draw(); return; }
  const t = trip, key = keyOf(seq());
  $('sum').textContent = 'Working out the drive…';
  let r, err;
  for (const f of [osrm, valhalla]) { try { r = await f(seq()); break; } catch (e) { err = e; if (e.none) break; } }
  if (me !== job || t !== trip) return;
  if (r) {
    const m = r.legs.reduce((s, l) => s + l.m, 0);
    t.route = { g: encode(thin(r.pts, m > 1500 ? .15 : .06)), legs: r.legs, key };
    if (key === keyOf(direct())) t.base = { ...sums(r.legs), key };
  } else {
    if (t.route && t.route.key !== key) t.route = null;
    say(err?.none ? "There's no road route between those places. Remove the last one you added." : navigator.onLine === false ? "You're offline, so the route can't be updated yet." : "The route service isn't answering. Tap Route to try again in a minute.");
  }
  save(); draw(); if (refit && r) fit();
  if (r && !suggest()) compare();
}

// ---- What's along the way ----
function along() {
  const line = shape(); if (!line) { found = []; return; }
  const W = prefs.width, a = [], cum = [0];
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + dist(line[i - 1], line[i]));
  const real = trip.route.legs.reduce((s, l) => s + l.m, 0), k = real / (cum.at(-1) || 1);
  let last = -9; line.forEach((p, i) => { if (cum[i] - last >= Math.max(.4, W / 12) || i === line.length - 1) { a.push([p.la, p.lo, cum[i] * k, Math.cos(p.la * Math.PI / 180)]); last = cum[i]; } });
  const cells = new Map(), R = Math.max(.25, W / 45);
  for (const q of a) { const c = Math.floor(q[0] / R) + ',' + Math.floor(q[1] / R); (cells.get(c) || cells.set(c, []).get(c)).push(q); }
  const res = [];
  for (const p of P) {
    let b = 1e9, at = 0, best = null; const spots = p.spots?.filter(s => s.la);
    for (const c of spots?.length ? spots : [p]) {
      const y = Math.floor(c.la / R), x = Math.floor(c.lo / R);
      for (let i = -1; i < 2; i++) for (let j = -2; j < 3; j++) for (const q of cells.get((y + i) + ',' + (x + j)) || []) {
        const dy = (c.la - q[0]) * 69.05, dx = (c.lo - q[1]) * 69.17 * q[3], d = dy * dy + dx * dx; if (d < b) { b = d; at = q[2]; best = c; }
      }
    }
    b = Math.sqrt(b);
    if (b <= W) res.push(Object.assign(p, { off: b, at, best: best === p ? null : best }));
  }
  near = res;
}
let near = [];
function filter() {
  const ok = p => (p.cat !== 'museum' && p.cat !== 'landmark' || !prefs.famous || p.fam) && !(p.cat === 'museum' && prefs.kind !== '' && p.k !== +prefs.kind) && !(p.cat === 'stamp' && prefs.hideGot && stamps[p.code]);
  const ends = trip.pts.filter(p => p.dest || p.id === 'start'), all = trip.route ? near.filter(p => ok(p) && !ends.some(e => e.id === p.id || e.n === p.n)) : [];
  counts = {}; for (const p of all) counts[p.cat] = (counts[p.cat] || 0) + 1;
  found = all.filter(p => prefs.cats.includes(p.cat)).sort((a, b) => a.at - b.at);
}
let counts = {};

// ---- Changing the trip ----
let before = [];
const remember = () => { before.push(JSON.stringify({ pts: trip.pts, round: trip.round, no: trip.no || [] })); before = before.slice(-20); };
const slim = p => ({ id: p.id, n: p.n, s: p.s, c: p.c, la: p.best?.la ?? p.la, lo: p.best?.lo ?? p.lo, spot: p.best?.n, spotId: p.best?.id, cat: p.cat || 'place', code: p.code, url: p.url, d: p.d, stay: p.stay ?? STAY[p.cat || 'place'] });
function addStop(p) {
  remember(); const s = seq(); let best = 1e9, at = 1;
  for (let i = 0; i < s.length - 1; i++) { const c = dist(s[i], p) + dist(p, s[i + 1]) - dist(s[i], s[i + 1]); if (c < best) { best = c; at = i + 1; } }
  trip.pts.splice(at, 0, slim(p)); say(`Added ${p.n}.`); changed();
}
let ready = false;
/** Once a new route is in, adds the best stop from each stretch of it. */
function suggest() {
  if (!ready || !trip.want || !trip.route || trip.route.key !== keyOf(seq())) return false;
  delete trip.want;
  const ends = direct(), out = trip.round ? trip.route.legs[0].m : sums(trip.route.legs).m, edge = Math.min(15, out / 10), gap = Math.min(25, out / 12), no = new Set(trip.no || []);
  const n = out < 30 ? 1 : Math.max(2, Math.min(8, Math.round(out / 150))), picks = [];
  const spare = near.filter(p => p.fam && !no.has(p.id) && !(p.cat === 'stamp' && stamps[p.code]) && !/closed/i.test(p.best?.n || '') && p.at > edge && p.at < out - edge && !ends.some(e => e.n === p.n || dist(e, p.best || p) < edge));
  const worth = p => (p.cat === 'stamp' ? 10 + (/National Park( |$)/.test(p.n) ? 5 : 0) : p.cat === 'museum' ? 4 + Math.min(4, Math.log2(1 + (p.star ?? 15))) : p.cat === 'roadside' ? 7 : 7.5) - p.off * .4 - picks.filter(q => q.cat === p.cat).length * 1.5;
  for (let i = 0; i < n; i++) {
    const here = spare.filter(p => p.at >= out * i / n && p.at < out * (i + 1) / n && !picks.some(q => Math.abs(q.at - p.at) < gap)); if (!here.length) continue;
    picks.push(here.reduce((a, b) => worth(b) > worth(a) ? b : a));
  }
  if (!picks.length) { save(); say('No well-known stops close to this route. Look on Find, or go farther off the route.'); return false; }
  const [a, ...rest] = trip.pts; trip.pts = [a, ...picks.map(p => ({ ...slim(p), auto: true })), ...rest];
  say(`Added ${picks.length} suggested stop${picks.length > 1 ? 's' : ''}. Remove any you don't want.`); changed(true); return true;
}
const mids = () => trip.pts.filter((p, i) => i && !p.dest);
const clearMids = () => { trip.pts = trip.pts.filter((p, i) => !i || p.dest); };
function removeStop(id) { if (trip.pts.find(p => p.id === id)?.auto) trip.no = [...(trip.no || []), id].slice(-60); remember(); trip.pts = trip.pts.filter(p => p.id !== id || p.dest); changed(); }
function changed(refit) { save(); draw(); reroute(refit); }
function setEnd(which, p) {
  remember(); const q = slim(p), mid = trip.pts.filter((x, i) => i && !x.dest), dest = trip.pts.find(x => x.dest);
  if (which === 'from') trip.pts = [{ ...q, id: 'start', here: p.id === 'here' }, ...trip.pts.slice(trip.pts.length && !trip.pts[0].dest ? 1 : 0)];
  else { const n = { ...q, dest: true }; if (dest) trip.pts[trip.pts.indexOf(dest)] = n; else trip.pts.push(n); }
  if (which === 'from' && !dest && !mid.length) trip.pts = trip.pts.slice(0, 1);
  if (direct().length && mid.every(p => p.auto)) { clearMids(); trip.want = true; }
  changed(true);
}
function shortest() {
  remember(); const s = seq().slice(), len = a => a.reduce((t, p, i) => i ? t + dist(a[i - 1], p) : 0, 0);
  const lock = trip.round ? s.length - 1 : s.length - 1; let better = true;
  while (better) { better = false; for (let i = 1; i < lock - 1; i++) for (let j = i + 1; j < lock; j++) { const t = [...s.slice(0, i), ...s.slice(i, j + 1).reverse(), ...s.slice(j + 1)]; if (len(t) < len(s) - .5) { s.splice(0, s.length, ...t); better = true; } } }
  trip.pts = trip.round ? s.slice(0, -1) : s; changed();
}

// ---- Days ----
function plan() {
  const line = shape(), legs = trip.route?.legs, s = seq(); if (!legs || legs.length !== s.length - 1) return [];
  const max = trip.hours * 60, out = (trip.hours + 4) * 60, cum = [0]; for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + dist(line[i - 1], line[i]));
  const k = cum.at(-1) / (legs.reduce((a, l) => a + l.m, 0) || 1);
  const posAt = m => { const x = m * k; let lo = 0, hi = cum.length - 1; while (lo < hi) { const c = lo + hi >> 1; cum[c] < x ? lo = c + 1 : hi = c; } return line[lo]; };
  const town = p => { let b = null, bs = -1e9; for (const t of towns) { if (t.pop < 6000 || Math.abs(t.la - p.la) > .5 || Math.abs(t.lo - p.lo) > .6) continue; const v = Math.log(t.pop) * 2.2 - dist(t, p); if (v > bs) { bs = v; b = t; } } return b ? { ...b, near: true } : { n: 'a spot along the road', la: p.la, lo: p.lo }; };
  const days = []; let day, gone = 0;
  const start = from => day = { from, drive: 0, visit: 0, m: 0, list: [], m0: gone, stops: [], at: [] };
  const end = to => { day.to = to; day.m1 = gone; days.push(day); };
  start(s[0]);
  for (let i = 0; i < legs.length; i++) {
    let left = legs[i].t, lm = legs[i].m;
    while (left > 0) {
      const room = Math.min(max - day.drive, out - day.drive - day.visit);
      // finish the leg if it nearly fits, so nobody stops 20 minutes short
      if (left <= room + 25) { day.drive += left; day.m += lm; gone += lm; left = 0; }
      else if (room < 30 && day.drive + day.visit > 0) { const t = town(posAt(gone)); end(t); start(t); }
      else { const f = room / left; day.drive += room; day.m += lm * f; gone += lm * f; left -= room; lm *= 1 - f; const t = town(posAt(gone)); end(t); start(t); }
    }
    const p = s[i + 1], final = i === legs.length - 1;
    if (!final) {
      const stay = p.stay ?? 60;
      if (day.drive + day.visit + stay > out + 45 && day.drive + day.visit > 0) { const t = town(p); end(t); start(t); }
      day.list.push(p); day.at.push(gone); day.visit += stay;
    }
  }
  end(s.at(-1));
  // Gas when a quarter of the tank is left, and a break after every couple of hours. A stop or a night counts as a break.
  const small = p => { let b = null, bs = -1e9; for (const t of towns) { if (Math.abs(t.la - p.la) > .3 || Math.abs(t.lo - p.lo) > .4) continue; const v = Math.log(t.pop) * 1.4 - dist(t, p) * 1.2; if (v > bs) { bs = v; b = t; } } return b && dist(b, p) < 9 ? b : null; };
  // Look back along the road for the last town, so a gas stop never lands in empty country.
  const lastTown = (m, from) => { for (let x = m; x >= from; x -= 5) { const t = small(posAt(x)); if (t) return { ...t, m: x }; } return { ...posAt(m), n: '', m }; };
  const ends = []; legs.reduce((a, l) => { ends.push(a + l.m); return a + l.m; }, 0);
  let gas = 0; const step = 5;
  for (const d of days) {
    let since = 0; d.pauses = [];
    for (let m = d.m0; m < d.m1; m += step) {
      const l = legs[Math.max(0, ends.findIndex(e => e > m))] || legs.at(-1), per = l.t / Math.max(l.m, .1), next = d.at.find(a => a > m) ?? d.m1, left = (next - m) * per;
      if (d.at.some(a => a > m - step && a <= m)) since = 0;
      const dry = prefs.range && gas >= prefs.range * .75, tired = prefs.brk && since >= prefs.brk * 60 && left > 30;
      if (dry || tired) { const fill = dry || prefs.range && gas >= prefs.range * .5; d.pauses.push({ fill, rest: tired || since > 60, ...lastTown(m, Math.max(d.m0, d.pauses.at(-1)?.m + 5 || 0, m - (fill ? 60 : 30))) }); if (fill) gas = 0; since = 0; }
      gas += step; since += step * per;
    }
  }
  return days;
}
const gmaps = d => `https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=${d.from.la},${d.from.lo}&destination=${d.to.la},${d.to.lo}${d.list.length ? '&waypoints=' + encodeURIComponent(d.list.slice(0, 9).map(p => p.la + ',' + p.lo).join('|')) : ''}`;

/** Google Maps links take nine stops each, so a longer trip comes in parts. */
function wholeTrip() {
  const s = seq(), out = []; for (let i = 0; i < s.length - 1; i += 10) { const c = s.slice(i, i + 11); out.push(gmaps({ from: c[0], list: c.slice(1, -1), to: c.at(-1) })); }
  // Starting from where you are lets Google Maps begin turn-by-turn right away.
  if (trip.pts[0]?.id === 'start' && trip.pts[0].here) out[0] = out[0].replace(/&origin=[^&]*/, '');
  return out;
}

// ---- Drawing ----
let view = 'plan';
const v = c => `style="--c:var(--${c})"`;
function drawHead() {
  $('tripName').textContent = nameOf(trip);
  const l = trip.route?.legs;
  if (l) { const st = trip.pts.filter((p, i) => i).filter(p => p.cat === 'stamp').length, n = trip.pts.length - 2; const fig = (x, t) => `<span><b>${x}</b> ${t}</span>`; $('sum').innerHTML = fig(mi(sums(l).m), 'miles') + fig(hm(sums(l).t), 'driving') + (n > 0 ? fig(n, n > 1 ? 'stops' : 'stop') : '') + (st ? fig(st, st > 1 ? 'stamps' : 'stamp') : ''); }
  else $('sum').textContent = trip.pts.length < 2 ? 'Where are you headed?' : 'Tap Route to work out the drive.';
}
function drawPlan() {
  const dest = trip.pts.find(p => p.dest);
  if (document.activeElement !== $('from')) $('from').value = trip.pts[0] && !trip.pts[0].dest ? trip.pts[0].n : '';
  if (document.activeElement !== $('to')) $('to').value = dest?.n || '';
  $('round').checked = trip.round; $('try').hidden = trip.pts.length > 0; $('stopsBox').hidden = trip.pts.length < 2 || !dest; $('undo').hidden = !before.length; $('tidy').hidden = trip.pts.length < 4;
  const rows = trip.pts.map((p, i) => [p, i]).filter(([p, i]) => i && (!p.dest || trip.pts.length > 2 && trip.round)), extra = mids().length;
  $('stops').innerHTML = rows.length ? rows.map(([p, i]) => `<li data-i="${i}"><span class="num" ${v(p.cat)}>${p.dest ? '★' : i}</span><div><b>${esc(p.n)}</b><small>${esc([p.auto && 'Suggested', p.cat === 'stamp' && 'Park stamp', [p.c, p.s].filter(Boolean).join(', ')].filter(Boolean).join(', '))}</small></div>${p.dest ? '<span></span>' : `<button type="button" data-a="del" aria-label="Remove ${esc(p.n)}">Remove</button>`}<div class="stay"><label>Time there <select data-a="stay" aria-label="Time at ${esc(p.n)}">${[15, 30, 45, 60, 90, 120, 180, 240, 360, 480].map(m => `<option value="${m}" ${m === p.stay ? 'selected' : ''}>${hm(m)}</option>`).join('')}</select></label>${i > 1 ? `<button type="button" data-a="up" aria-label="Move ${esc(p.n)} earlier">Move up</button>` : ''}</div></li>`).join('') : `<li style="display:block">${trip.want ? 'Looking for good stops…' : 'No stops. Tap Suggest stops, or pick your own on Find.'}</li>`;
  $('again').textContent = extra ? 'Suggest different stops' : 'Suggest stops'; $('clear').hidden = !extra;
  drawDetails();
}
function drawDetails() {
  const ok = trip.route?.legs && trip.route.legs.length === seq().length - 1, box = $('details'); box.hidden = $('go').hidden = !ok; if (!ok) return;
  const w = sums(trip.route.legs), b = baseOk() ? trip.base : null, stay = trip.pts.slice(1).filter(p => !p.dest || trip.round).reduce((a, p) => a + (p.stay ?? 60), 0), turn = trip.round ? trip.pts.find(p => p.dest).stay ?? 60 : 0, n = mids().length;
  const cell = (x, f) => x === undefined ? '…' : f(x), miles = x => mi(x) + ' mi';
  const rows = [['Distance', w.m, b?.m, miles], ['Driving', w.t, b?.t, hm], ['Time at stops', stay, turn, x => x ? hm(x) : 'None'], ['Total', w.t + stay, b ? b.t + turn : undefined, hm]];
  box.innerHTML = `<h2>Trip details</h2><table><thead><tr><th></th>${n ? '<th>With stops</th>' : ''}<th>${n ? 'Without stops' : 'Drive only'}</th></tr></thead><tbody>${rows.map(([t, x, y, f]) => `<tr><th>${t}</th>${n ? `<td>${f(x)}</td>` : ''}<td>${cell(n ? y : x, f)}</td></tr>`).join('')}</tbody></table>${n && b ? `<p>${n} stop${n > 1 ? 's' : ''} add${n > 1 ? '' : 's'} ${miles(Math.max(0, w.m - b.m))} and ${hm(Math.max(0, w.t - b.t))} of driving, plus ${hm(stay - turn)} to look around.</p>` : ''}<p class="small">At up to ${trip.hours} hours of driving a day, that's ${plan().length || 1} day${plan().length > 1 ? 's' : ''} on the road. Traffic isn't included.</p>`;
  const l = wholeTrip(); $('go').innerHTML = l.map((u, i) => `<a href="${esc(u)}" target="_blank" rel="noopener">${l.length > 1 ? `Google Maps, part ${i + 1} of ${l.length}` : 'Start in Google Maps'}</a>`).join('');
}
function row(p) {
  const i = inTrip(p), o = open === p.id;
  return `<li data-id="${esc(p.id)}"><div class="item"><span class="dot" ${v(p.cat)}></span><button type="button" class="name" data-a="open" aria-expanded="${o}">${esc(p.n)}<small>${esc([p.c, p.s].filter(Boolean).join(', '))} at mile ${mi(p.at)}, ${p.off < 1.5 ? 'right on the way' : `about ${mi(p.off)} miles off`}${p.cat === 'stamp' && stamps[p.code] ? ', stamped' : ''}${p.best && p.best.n !== p.n ? `<span>Stamp at ${esc(p.best.n)}</span>` : ''}${alarm(p) ? `<b class="warn">${alarm(p)}</b>` : ''}</small></button><button type="button" data-a="add" class="${i ? '' : 'go'}" aria-label="${i ? 'Remove' : 'Add'} ${esc(p.n)}">${i ? 'Remove' : 'Add'}</button></div>${o ? `<div class="detail">${more(p)}${links(p)}</div>` : ''}</li>`;
}
function drawFind() {
  $('cats').innerHTML = Object.entries(CATS).map(([c, n]) => `<button type="button" data-c="${c}" ${v(c)} aria-pressed="${prefs.cats.includes(c)}">${n}${trip.route ? ' ' + (counts[c] || 0) : ''}</button>`).join('');
  $('width').value = prefs.width; $('widthOut').textContent = prefs.width; $('famous').checked = prefs.famous; $('hideGot').checked = prefs.hideGot; $('mkind').value = prefs.kind;
  $('findNote').textContent = !trip.route ? 'Set a start and destination on the Route tab first.' : found.length ? `${found.length} places in driving order. Distances off the route are straight-line.${musDate ? ` Museums are from OpenStreetMap, ${niceDate(musDate)}.` : ''}` : 'Nothing matches. Try going farther off the route or showing more kinds.';
  $('found').innerHTML = found.slice(0, shown).map(row).join('');
  $('more').hidden = found.length <= shown;
}
function dayDate(i) { if (!trip.date) return null; const [y, m, a] = trip.date.split('-').map(Number); return new Date(y, m - 1, a + i); }
const near2 = (q, p) => `https://www.google.com/maps/search/${encodeURIComponent(q)}/@${p.la},${p.lo},13z`;
function parkNotes(p, d) {
  const full = byId[p.id]; if (p.cat !== 'stamp' || !full) return '';
  let h = p.spot && p.spot !== p.n ? `<small>Stamp at ${esc(p.spot)}</small>` : '';
  if (d) { const spot = full.spots?.find(s => s.id === p.spotId), t = hoursOn(spot, d), day = d.toLocaleDateString('en-US', { weekday: 'long' }); if (t) h += /closed/i.test(t) ? `<b class="warn">Listed as closed on this ${day}</b>` : `<small>${day} hours: ${esc(t)}</small>`; }
  const al = alertsFor(full).filter(a => a[0] < 2);
  return h + al.slice(0, 2).map(a => `<details class="alert a${a[0]}"><summary>${LEVEL[a[0]]}: ${esc(a[1])}</summary><p>${esc(a[2])}</p></details>`).join('') + (al.length > 2 ? `<small>${al.length - 2} more on nps.gov</small>` : '');
}
function drawDays() {
  $('hours').value = trip.hours; $('date').value = trip.date; $('range').value = prefs.range; $('brk').value = prefs.brk;
  const ds = plan(), top = Math.max(...ds.map(d => d.drive + d.visit), 1);
  $('days').innerHTML = !ds.length ? '<p>Set a start and destination on the Route tab first.</p>' : ds.map((d, i) => {
    const on = dayDate(i), when = on ? on.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : '';
    const items = d.list.map((p, k) => ({ m: d.at[k], h: `<li><span class="dot" ${v(p.cat)}></span><b>${esc(p.n)}</b><small>${hm(p.stay ?? 60)} there</small>${parkNotes(p, on)}</li>` }))
      .concat(d.pauses.map(p => ({ m: p.m - .01, h: `<li class="pause"><span class="dot" ${v('soft')}></span>${p.fill && p.m - d.m0 < 15 ? 'Fill up before you leave' : (p.fill ? p.rest ? 'Gas and a break' : 'Gas' : 'Break') + (p.n ? ' near ' + esc(p.n) : ' about here')}<small>${p.m - d.m0 < 15 ? '' : mi(p.m - d.m0) + ' miles into the day'}${p.n ? '' : '. No town close by, so fill up and eat before this stretch'}</small><span class="links">${p.fill ? `<a href="${near2('gas stations', p)}" target="_blank" rel="noopener">Gas</a>` : ''}<a href="${near2('family restaurants', p)}" target="_blank" rel="noopener">Food</a><a href="${near2('playgrounds', p)}" target="_blank" rel="noopener">Playgrounds</a><a href="${near2('rest areas', p)}" target="_blank" rel="noopener">Restrooms</a></span></li>` }))).sort((a, b) => a.m - b.m);
    return `<section class="day"><header><h3>Day ${i + 1}${when ? ', ' + when : ''}</h3><span>${mi(d.m)} miles</span></header><div class="bar" aria-hidden="true"><i style="width:${d.drive / top * 100}%"></i><i class="v" style="width:${d.visit / top * 100}%"></i></div><p>${hm(d.drive)} driving${d.visit ? `, ${hm(d.visit)} at stops` : ''}</p><ul><li><span class="dot" ${v('place')}></span>Leave ${esc(d.from.n)}</li>${items.map(x => x.h).join('')}<li><span class="dot" ${v('place')}></span>${i < ds.length - 1 ? 'Overnight near' : 'Arrive at'} ${esc(d.to.n)}${i === ds.length - 1 ? parkNotes(d.to, on) : ''}</li></ul><a class="nav" href="${esc(gmaps(d))}" target="_blank" rel="noopener">Directions for day ${i + 1} in Google Maps</a>${i < ds.length - 1 ? ` &nbsp; <a class="nav" href="${near2('hotels', d.to)}" target="_blank" rel="noopener">Hotels nearby</a>` : ''}</section>`;
  }).join('') + `<p class="small">Drive times don't include traffic. Gas stops assume you leave with a full tank and refill with a quarter left.${live.date ? ` Park notices and hours are from the National Park Service, ${niceDate(live.date)}. They change often, so look again the day before.` : ''}</p>`;
}

// ---- Journal ----
const urls = new Map();
const photoUrl = async id => { if (!urls.has(id)) { const b = await box('photos', 'get', id); if (b) urls.set(id, URL.createObjectURL(b)); } return urls.get(id); };
const entry = (id, n) => { trip.log ||= {}; return trip.log[id] ||= { n, note: '', date: '', photos: [] }; };
const filled = e => e && (e.note || e.photos.length || e.date);
function drawJournal() {
  const log = trip.log || {}, stops = trip.pts.filter((p, i) => i || p.dest), ids = new Set(stops.map(p => p.id));
  const all = stops.map(p => ({ id: p.id, n: p.n, cat: p.cat, code: p.code })).concat(Object.entries(log).filter(([id, e]) => !ids.has(id) && (id[0] === 'j' || filled(e))).map(([id, e]) => ({ id, n: e.n, cat: 'place', own: id[0] === 'j' })));
  $('entries').innerHTML = all.length ? all.map(p => { const e = log[p.id] || { note: '', date: '', photos: [] }; return `<article class="entry" data-id="${esc(p.id)}" data-n="${esc(p.n)}"><h3><span class="dot" ${v(p.cat)}></span>${esc(p.n)}</h3><div class="shots">${e.photos.map(f => `<button type="button" class="shot" data-photo="${esc(f)}" aria-label="Open photo from ${esc(p.n)}"><img alt=""></button>`).join('')}</div><div class="field"><label>Notes<textarea rows="3" data-f="note" placeholder="What did you see?">${esc(e.note)}</textarea></label></div><div class="row"><label class="date">Date <input type="date" data-f="date" value="${esc(e.date)}"></label><label class="btn">Add photos<input type="file" accept="image/*" multiple data-f="add"></label>${p.own ? '<button type="button" data-a="drop">Delete entry</button>' : ''}</div>${p.code ? `<label class="check"><input type="checkbox" data-code="${esc(p.code)}" ${stamps[p.code] ? 'checked' : ''}> I got the stamp</label>` : ''}</article>`; }).join('') : '<p>Your stops show up here once you plan a trip. You can also add an entry of your own.</p>';
  for (const b of $('entries').querySelectorAll('[data-photo]')) photoUrl(b.dataset.photo).then(u => { if (u) b.firstChild.src = u; else b.remove(); }).catch(() => b.remove());
}
async function shrink(f) {
  const b = await createImageBitmap(f, { imageOrientation: 'from-image' }), k = Math.min(1, 1600 / Math.max(b.width, b.height)), c = document.createElement('canvas');
  c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); b.close();
  return new Promise((ok, no) => c.toBlob(x => x ? ok(x) : no(), 'image/jpeg', .82));
}
const dropPhotos = ids => ids.forEach(id => { box('photos', 'delete', id).catch(() => {}); if (urls.has(id)) { URL.revokeObjectURL(urls.get(id)); urls.delete(id); } });
const opened = new Set();
function drawBook() {
  const list0 = book.length ? book : base;
  const got = list0.filter(p => stamps[p.code]).length, q = $('bookQ').value.trim().toLowerCase();
  $('bookSum').textContent = `${got} of ${list0.length} park sites and trails stamped.`;
  const regs = [...new Set(list0.map(p => p.region))].sort((a, b) => (a[0] === 'T') - (b[0] === 'T') || a.localeCompare(b));
  $('book').innerHTML = regs.map(r => {
    const all = list0.filter(p => p.region === r), g = all.filter(p => stamps[p.code]).length, list = q ? all.filter(p => q.length === 2 ? p.s.toLowerCase() === q || p.n.toLowerCase().includes(q) && !list0.some(x => x.s.toLowerCase() === q) : p.n.toLowerCase().includes(q)) : all;
    return q && !list.length ? '' : `<details class="reg" data-r="${esc(r)}" ${q || opened.has(r) ? 'open' : ''}><summary>${esc(r)}<progress max="${all.length}" value="${g}"></progress><span>${g} of ${all.length}</span></summary>${list.map(p => `<label><input type="checkbox" data-code="${p.code}" ${stamps[p.code] ? 'checked' : ''}><span>${esc(p.n)}<small>${p.spots?.length ? `${esc(p.spots[0].n)}${p.spots.length > 1 ? ` and ${p.spots.length - 1} more` : ''}, ` : ''}${esc(p.s)}${stamps[p.code] ? ', stamped ' + esc(stamps[p.code]) : ''}</small></span></label>`).join('')}</details>`;
  }).join('') || '<p>No park matches that.</p>';
}
function drawMenu() { $('tripList').innerHTML = trips.map(t => `<li data-id="${esc(t.id)}"><button type="button" data-a="load" ${t.id === trip.id ? 'class="go"' : ''}>${esc(nameOf(t))}</button><button type="button" data-a="kill" aria-label="Delete ${esc(nameOf(t))}">Delete</button></li>`).join('') || '<li>No saved trips yet.</li>'; }
function draw() { along(); redraw(); }
function redraw() { filter(); drawHead(); ({ plan: drawPlan, find: drawFind, days: drawDays, log: drawJournal, book: drawBook })[view](); drawMap(); if (!$('menu').hidden) drawMenu(); }
function show(n) {
  view = n; for (const b of $('tabs').children) b.dataset.v === n ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current');
  for (const s of document.querySelectorAll('.view')) s.hidden = s.id !== 'v-' + n;
  $('panel').scrollTop = 0; redraw(); if (n === 'plan' && trip.pts.length > 1 && !trip.route) reroute(true);
}

// ---- Search ----
let field = null, opts = [], pick = -1, look, lookId = 0;
function local(q) {
  q = q.toLowerCase(); const out = [], add = (l, n) => { for (const p of l) { if (out.length >= n) break; if (p.n.toLowerCase().startsWith(q)) out.push(p); } };
  add(towns, 3); add(parks.filter(p => p.region), 5); for (const p of P) { if (out.length >= 6) break; if (q.length > 3 && p.fam && p.n.toLowerCase().includes(q) && !out.includes(p)) out.push(p); }
  return out;
}
function drawSugg() {
  $('sugg').innerHTML = opts.map((p, i) => `<li role="option" id="o${i}" data-i="${i}" aria-selected="${i === pick}">${esc(p.n)}<small>${esc(p.sub ?? (p.cat ? [CATS[p.cat].replace(/s$/, ''), p.s].join(', ') : 'Town'))}</small></li>`).join('');
  $('sugg').hidden = !opts.length; field?.setAttribute('aria-expanded', !!opts.length); pick >= 0 ? field?.setAttribute('aria-activedescendant', 'o' + pick) : field?.removeAttribute('aria-activedescendant');
}
const US = Object.fromEntries('Alabama AL,Alaska AK,Arizona AZ,Arkansas AR,California CA,Colorado CO,Connecticut CT,Delaware DE,District of Columbia DC,Florida FL,Georgia GA,Hawaii HI,Idaho ID,Illinois IL,Indiana IN,Iowa IA,Kansas KS,Kentucky KY,Louisiana LA,Maine ME,Maryland MD,Massachusetts MA,Michigan MI,Minnesota MN,Mississippi MS,Missouri MO,Montana MT,Nebraska NE,Nevada NV,New Hampshire NH,New Jersey NJ,New Mexico NM,New York NY,North Carolina NC,North Dakota ND,Ohio OH,Oklahoma OK,Oregon OR,Pennsylvania PA,Rhode Island RI,South Carolina SC,South Dakota SD,Tennessee TN,Texas TX,Utah UT,Vermont VT,Virginia VA,Washington WA,West Virginia WV,Wisconsin WI,Wyoming WY'.split(',').map(s => [s.slice(0, -3), s.slice(-2)]));
async function online(q) {
  const j = await call(`https://photon.komoot.io/api/?limit=6&lang=en&bbox=-170,17,-52,72&q=${encodeURIComponent(q)}`, 9000);
  return j.features.filter(f => ['US', 'CA', 'MX', 'PR'].includes(f.properties.countrycode)).map(f => { const p = f.properties, st = US[p.state] || p.state || '', street = [p.housenumber, p.street].filter(Boolean).join(' '), n = p.name || street; return { id: 'x' + p.osm_type + p.osm_id, n: [n, p.city !== n && p.city, st].filter(Boolean).join(', '), sub: [p.name && street, p.county, p.country !== 'United States' && p.country].filter(Boolean).join(', ') || (p.osm_value || 'place').replace(/_/g, ' '), la: f.geometry.coordinates[1], lo: f.geometry.coordinates[0] }; });
}
function onType(e) {
  field = e.target; const q = field.value.trim(), id = ++lookId; pick = -1; clearTimeout(look);
  field.closest('.field').after($('sugg'));
  if (q.length < 2) { opts = []; drawSugg(); return; }
  opts = local(q); drawSugg();
  if (q.length > 2) look = setTimeout(async () => { try { const more = await online(q); if (id !== lookId) return; opts = opts.concat(more.filter(m => !opts.some(o => dist(o, m) < 3 && o.n.split(',')[0].toLowerCase() === m.n.split(',')[0].toLowerCase()))).slice(0, 8); drawSugg(); } catch { /* the built-in towns and parks still show */ } }, 350);
}
function choose(i) {
  const p = opts[i], f = field; if (!p) return; lookId++; clearTimeout(look); opts = []; drawSugg(); f.blur();
  const q = { ...p, id: p.id || 't' + p.n }; if (f.id === 'extra') { f.value = ''; if (!inTrip(q)) addStop(q); } else setEnd(f.id, q);
}
for (const id of ['from', 'to', 'extra']) {
  $(id).addEventListener('input', onType); $(id).addEventListener('focus', e => e.target.select());
  $(id).addEventListener('keydown', e => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); pick = (pick + (e.key === 'ArrowDown' ? 1 : -1) + opts.length) % (opts.length || 1); drawSugg(); } else if (e.key === 'Enter') { e.preventDefault(); choose(Math.max(pick, 0)); } else if (e.key === 'Escape') { opts = []; drawSugg(); } });
  $(id).addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== field) { lookId++; opts = []; drawSugg(); if (id !== 'extra') drawPlan(); } }, 150));
}
$('sugg').addEventListener('pointerdown', e => e.preventDefault());
$('sugg').addEventListener('click', e => { const l = e.target.closest('li'); if (l) choose(+l.dataset.i); });
$('ends').addEventListener('submit', e => e.preventDefault());

// ---- Campgrounds and viewpoints from OpenStreetMap, for the part of the map in view ----
let wide = map.getZoom() < 5;
map.on('zoomend', () => { if (wide !== map.getZoom() < 5) { wide = !wide; drawMap(); } });
map.on('zoomend moveend', () => $('area').hidden = map.getZoom() < 9);
$('area').addEventListener('click', async () => {
  const b = map.getBounds(), box = [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()].map(x => x.toFixed(4)).join(','); $('area').disabled = true; $('area').textContent = 'Looking…';
  try {
    const q = `[out:json][timeout:20];(nwr[tourism~"^(camp_site|viewpoint|attraction)$"][name](${box}););out center 150;`, j = await call('https://overpass-api.de/api/interpreter?data=' + encodeURIComponent(q));
    const T = { camp_site: ['place', 'Campground'], viewpoint: ['scenic', 'Viewpoint'], attraction: ['roadside', 'Attraction'] };
    const hit = j.elements.map(e => { const t = T[e.tags.tourism], c = e.center || e; return { id: 'o' + e.type + e.id, n: e.tags.name, la: c.lat, lo: c.lon, cat: t[0], d: t[1] + ' from OpenStreetMap', url: e.tags.website, s: e.tags['addr:state'] || '' }; }).filter(p => !P.some(q => q.n === p.n && dist(p, q) < 5));
    extraPlaces = extraPlaces.filter(p => !hit.some(h => h.id === p.id)).concat(hit); index(); drawMap(); say(hit.length ? `Added ${hit.length} places to the map. Tap one to add it to your trip.` : 'Nothing listed in this area.');
  } catch { say("The map service is busy. Zoom in a little and try again."); }
  $('area').disabled = false; $('area').textContent = 'Find campgrounds and views here';
});

// ---- Buttons ----
$('tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (prefs.map === 'full') layout('half'); show(b.dataset.v); });
// ---- Sharing the screen between the map and the info ----
function layout(m, pct) {
  if (m) setPref('map', m); if (pct) setPref('mapPct', pct);
  const now = prefs.map; document.body.dataset.map = now; document.body.style.setProperty('--maph', prefs.mapPct + '%');
  $('less').hidden = now === 'none'; $('less').textContent = now === 'full' ? 'Show info' : 'Hide map';
  $('moreMap').hidden = now === 'full'; $('moreMap').textContent = now === 'none' ? 'Show map' : 'Full map';
}
$('less').addEventListener('click', () => { layout(prefs.map === 'full' ? 'half' : 'none'); ($('less').hidden ? $('moreMap') : $('less')).focus({ preventScroll: true }); });
$('moreMap').addEventListener('click', () => { layout(prefs.map === 'none' ? 'half' : 'full'); ($('moreMap').hidden ? $('less') : $('moreMap')).focus({ preventScroll: true }); });
{
  let from = null; const bar = $('split'), share = e => { const top = $('map').getBoundingClientRect().top, all = $('tabs').getBoundingClientRect().top - top - bar.offsetHeight; return Math.max(0, Math.min(100, (e.clientY - top - bar.offsetHeight / 2) / all * 100)); };
  bar.addEventListener('pointerdown', e => { if (e.target.closest('button') || getComputedStyle(bar).cursor !== 'row-resize') return; from = e.clientY; bar.setPointerCapture(e.pointerId); });
  bar.addEventListener('pointermove', e => { if (from === null || Math.abs(e.clientY - from) < 4 && document.body.dataset.map !== 'drag') return; document.body.dataset.map = 'drag'; document.body.style.setProperty('--maph', share(e) + '%'); });
  const drop = e => { if (from === null) return; from = null; if (document.body.dataset.map !== 'drag') return; if (e.type !== 'pointerup') return layout(); const p = share(e); p < 16 ? layout('none') : p > 78 ? layout('full') : layout('half', Math.round(p)); };
  bar.addEventListener('pointerup', drop); bar.addEventListener('pointercancel', drop);
}
$('round').addEventListener('change', e => { remember(); trip.round = e.target.checked; if (!trip.round) { const d = trip.pts.find(p => p.dest); if (d) trip.pts = [...trip.pts.filter(p => p !== d), d]; } changed(true); });
$('examples').innerHTML = EXAMPLES.map((x, i) => `<button type="button" data-i="${i}">${x[0]}</button>`).join('');
$('examples').addEventListener('click', e => { const x = EXAMPLES[e.target.dataset?.i]; if (!x) return; const pt = (a, m) => ({ la: a[0], lo: a[1], n: a[2], id: 't' + a[2], cat: 'place', stay: 60, ...m }); trip.pts = [pt(x[1], { id: 'start' }), ...x.slice(3).map(a => pt(a)), pt(x[2], { dest: true })]; if (!mids().length) trip.want = true; changed(true); });
$('here').addEventListener('click', () => {
  if (!navigator.geolocation) return say("This browser can't share a location. Type a start instead.");
  $('here').disabled = true; $('here').textContent = 'Finding you…';
  const done = () => { $('here').disabled = false; $('here').textContent = 'Use my location'; };
  navigator.geolocation.getCurrentPosition(g => {
    done(); const p = { la: g.coords.latitude, lo: g.coords.longitude }; let t = null, b = 30;
    for (const x of towns) { const d = dist(x, p); if (d < b) { b = d; t = x; } }
    setEnd('from', { ...p, id: 'here', n: t ? 'Near ' + t.n : 'My location' });
  }, e => { done(); say(e.code === 1 ? "Location is turned off for this app. Type a start, or allow location in your phone's settings." : "Couldn't find your location. Try again outside, or type a start."); }, { enableHighAccuracy: true, timeout: 30000, maximumAge: 300000 });
});
$('stops').addEventListener('click', e => { const a = e.target.dataset.a, i = +e.target.closest('li')?.dataset.i; if (a === 'del') removeStop(trip.pts[i].id); if (a === 'up' && i > 1) { remember(); [trip.pts[i - 1], trip.pts[i]] = [trip.pts[i], trip.pts[i - 1]]; changed(); } });
$('stops').addEventListener('change', e => { if (e.target.dataset.a === 'stay') { trip.pts[+e.target.closest('li').dataset.i].stay = +e.target.value; save(); drawDetails(); } });
$('again').addEventListener('click', () => { if (!direct().length) return; remember(); trip.no = [...(trip.no || []), ...mids().filter(p => p.auto).map(p => p.id)].slice(-60); trip.pts = trip.pts.filter(p => !p.auto || p.dest); if (mids().length) { trip.want = false; say('Your own stops stay. Remove them too if you want a fresh set of suggestions.'); } else trip.want = true; changed(); });
$('clear').addEventListener('click', () => { remember(); trip.no = [...(trip.no || []), ...mids().filter(p => p.auto).map(p => p.id)].slice(-60); clearMids(); changed(); });
$('tidy').addEventListener('click', shortest);
$('undo').addEventListener('click', () => { const b = before.pop(); if (b) { Object.assign(trip, JSON.parse(b)); changed(); } });
$('cats').addEventListener('click', e => { const c = e.target.closest('button')?.dataset.c; if (!c) return; setPref('cats', prefs.cats.includes(c) ? prefs.cats.filter(x => x !== c) : [...prefs.cats, c]); shown = 40; redraw(); $('cats').querySelector(`[data-c=${c}]`).focus(); });
$('width').addEventListener('input', e => $('widthOut').textContent = e.target.value);
$('width').addEventListener('change', e => { setPref('width', +e.target.value); shown = 40; draw(); });
$('famous').addEventListener('change', e => { setPref('famous', e.target.checked); shown = 40; redraw(); });
$('hideGot').addEventListener('change', e => { setPref('hideGot', e.target.checked); redraw(); });
$('mkind').innerHTML = '<option value="">All kinds</option>' + KINDS.map((k, i) => `<option value="${i}">${k}</option>`).join('');
$('mkind').addEventListener('change', e => { setPref('kind', e.target.value); if (e.target.value !== '') setPref('famous', false); shown = 40; redraw(); });
$('more').addEventListener('click', () => { shown += 60; drawFind(); });
$('found').addEventListener('click', e => {
  const b = e.target.closest('button'), p = byId[e.target.closest('li')?.dataset.id]; if (!b || !p) return;
  if (b.dataset.a === 'add') inTrip(p) ? removeStop(p.id) : addStop(p);
  else { open = open === p.id ? '' : p.id; drawFind(); if (open) map.setView([p.best?.la ?? p.la, p.best?.lo ?? p.lo], Math.max(map.getZoom(), 9)); [...$('found').children].find(x => x.dataset.id === p.id)?.querySelector('.name').focus({ preventScroll: true }); }
});
$('hours').innerHTML = [2, 3, 4, 5, 6, 7, 8, 9, 10, 12].map(h => `<option value="${h}">${h} hours</option>`).join('');
$('hours').addEventListener('change', e => { trip.hours = +e.target.value; save(); drawDays(); });
$('date').addEventListener('change', e => { trip.date = e.target.value; save(); drawDays(); });
for (const k of ['range', 'brk']) $(k).addEventListener('change', e => { setPref(k, +e.target.value); drawDays(); });
$('range').innerHTML = '<option value="0">Don\'t plan gas</option>' + [200, 250, 300, 350, 400, 450, 500, 550, 600, 700, 800].map(x => `<option value="${x}">${x} miles</option>`).join('');
$('brk').innerHTML = '<option value="0">No set breaks</option>' + [[1.5, '1 hr 30 min'], [2, '2 hours'], [2.5, '2 hr 30 min'], [3, '3 hours'], [4, '4 hours']].map(([x, t]) => `<option value="${x}">${t}</option>`).join('');
const cardOf = e => e.target.closest('.entry');
$('entries').addEventListener('input', e => { const f = e.target.dataset.f, c = cardOf(e); if (f !== 'note' && f !== 'date') return; const x = entry(c.dataset.id, c.dataset.n); x[f] = e.target.value; if (f === 'note' && x.note && !x.date) { x.date = today(); c.querySelector('[data-f=date]').value = x.date; } save(); });
$('entries').addEventListener('change', async e => {
  const c = cardOf(e), code = e.target.dataset.code;
  if (code) { e.target.checked ? stamps[code] = today() : delete stamps[code]; write('road.stamps', stamps); drawMap(); return; }
  if (e.target.dataset.f !== 'add') return;
  const files = [...e.target.files], t = trip, x = entry(c.dataset.id, c.dataset.n); let bad = 0; if (!files.length) return;
  say(`Saving ${files.length} photo${files.length > 1 ? 's' : ''}…`); navigator.storage?.persist?.().catch(() => {});
  for (const f of files) { try { const id = uid(); await box('photos', 'put', await shrink(f), id); x.photos.push(id); } catch { bad++; } }
  if (!x.date) x.date = today(); if (t === trip) { save(); if (view === 'log') drawJournal(); } else write('road.trips', trips);
  say(bad ? `${bad} photo${bad > 1 ? 's' : ''} couldn't be saved. The file type may not be supported, or this device may be full.` : 'Photos saved on this device.');
});
let seen = null;
$('entries').addEventListener('click', async e => {
  const c = cardOf(e), ph = e.target.closest('[data-photo]')?.dataset.photo;
  if (ph) { seen = { id: ph, card: c.dataset.id }; $('big').src = await photoUrl(ph); $('viewer').showModal(); }
  if (e.target.dataset.a === 'drop') { if (e.target.textContent !== 'Tap again to delete') { e.target.textContent = 'Tap again to delete'; return; } dropPhotos(trip.log[c.dataset.id]?.photos || []); delete trip.log[c.dataset.id]; save(); drawJournal(); }
});
$('viewer').addEventListener('click', e => {
  const a = e.target.dataset.a; if (a === 'gone') { const x = trip.log[seen.card]; x.photos = x.photos.filter(p => p !== seen.id); dropPhotos([seen.id]); save(); drawJournal(); }
  if (a || e.target === $('viewer')) $('viewer').close();
});
$('addEntry').addEventListener('submit', e => { e.preventDefault(); const n = $('entryName').value.trim(); if (!n) return; const id = 'j' + uid(); entry(id, n).date = today(); $('entryName').value = ''; save(); drawJournal(); $('entries').querySelector(`[data-id="${id}"]`).scrollIntoView({ block: 'center' }); });
$('bookQ').addEventListener('input', drawBook);
$('book').addEventListener('change', e => { const c = e.target.dataset.code; if (!c) return; e.target.checked ? stamps[c] = today() : delete stamps[c]; write('road.stamps', stamps); drawBook(); drawMap(); $('book').querySelector(`[data-code=${c}]`)?.focus({ preventScroll: true }); });
$('book').addEventListener('toggle', e => { if ($('bookQ').value) return; e.target.open ? opened.add(e.target.dataset.r) : opened.delete(e.target.dataset.r); }, true);

// ---- Trips menu ----
$('menuBtn').addEventListener('click', () => { const m = $('menu'); m.hidden = !m.hidden; $('menuBtn').setAttribute('aria-expanded', !m.hidden); if (!m.hidden) drawMenu(); });
const closeMenu = () => { $('menu').hidden = true; $('renameForm').hidden = true; $('menuBtn').setAttribute('aria-expanded', false); };
function load(t) { trip = t; before = []; open = ''; shown = 40; save(); closeMenu(); draw(); show('plan'); t.route ? fit() : reroute(true); }
let sure = '';
$('tripList').addEventListener('click', e => {
  const id = e.target.closest('li')?.dataset.id, a = e.target.dataset.a;
  if (a === 'load') load(trips.find(t => t.id === id));
  if (a === 'kill') { if (sure !== id) { sure = id; e.target.textContent = 'Tap again'; setTimeout(() => { sure = ''; if (!$('menu').hidden) drawMenu(); }, 4000); return; } dropPhotos(Object.values(trips.find(t => t.id === id)?.log || {}).flatMap(x => x.photos)); trips = trips.filter(t => t.id !== id); if (trip.id === id) trip = trips[0] || fresh(); write('road.trips', trips); write('road.cur', trip.id); draw(); drawMenu(); }
});
const b64 = s => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const un64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
$('menu').addEventListener('click', async e => {
  const d = e.target.dataset.do;
  if (d === 'new') load(fresh());
  if (d === 'rename') { $('renameForm').hidden = false; $('renameTo').value = nameOf(trip); $('renameTo').focus(); }
  if (d === 'share') {
    if (trip.pts.length < 2) return say('Set a start and destination first.');
    const url = location.href.split('#')[0] + '#t=' + b64(JSON.stringify({ n: trip.name, r: trip.round, h: trip.hours, d: trip.date, p: trip.pts.map(p => [p.n, +p.la.toFixed(5), +p.lo.toFixed(5), p.cat, p.stay, p.dest ? 1 : 0, p.id, p.s || '', p.spotId || '', p.spot || '', p.code || '']) }));
    try { if (window.RoadApp) RoadApp.share(nameOf(trip), url); else if (navigator.share) await navigator.share({ title: nameOf(trip), url }); else { await navigator.clipboard.writeText(url); say('Link copied.'); } } catch (x) { if (x.name !== 'AbortError') say("Couldn't share the link from this browser."); }
  }
  if (d === 'backup') {
    say('Making the backup…'); const ids = trips.flatMap(t => Object.values(t.log || {}).flatMap(x => x.photos)), name = `road-trip-${today()}.json`, parts = [JSON.stringify({ app: 'road-trip', trips, stamps }).slice(0, -1) + ',"photos":{'];
    const app = window.RoadApp; if (app) app.saveStart(name);
    let first = true; const put = x => app ? app.savePart(x) : parts.push(x); if (app) app.savePart(parts[0]);
    for (const id of ids) { const b = await box('photos', 'get', id).catch(() => null); if (!b) continue; const u = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); }); put(`${first ? '' : ','}"${id}":"${u}"`); first = false; }
    put('}}'); if (app) return app.saveEnd();
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(parts, { type: 'application/json' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); say('Backup saved with your downloads.');
  }
  if (d === 'restore') $('file').click();
});
$('renameForm').addEventListener('submit', e => { e.preventDefault(); trip.name = $('renameTo').value.trim(); save(); closeMenu(); drawHead(); });
const goodPt = p => p && typeof p.n === 'string' && Number.isFinite(p.la) && Number.isFinite(p.lo) && Math.abs(p.la) <= 90 && Math.abs(p.lo) <= 180;
const cat = c => c in CATS ? c : 'place';
$('file').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const j = JSON.parse(await f.text()); if (j.app !== 'road-trip') throw 0;
    const ok = j.trips.filter(t => t.id && Array.isArray(t.pts) && t.pts.every(goodPt) && !trips.some(x => x.id === t.id)).map(t => ({ ...fresh(), ...t, route: null, hours: +t.hours || 6, pts: t.pts.map(p => ({ ...p, cat: cat(p.cat) })), log: Object.fromEntries(Object.entries(t.log || {}).map(([k, x]) => [k, { n: String(x.n || ''), note: String(x.note || ''), date: String(x.date || ''), photos: (x.photos || []).filter(q => /^\w+$/.test(q)) }])) }));
    const need = new Set(ok.flatMap(t => Object.values(t.log).flatMap(x => x.photos)));
    for (const [k, u] of Object.entries(j.photos || {})) if (need.has(k) && /^data:image\/jpeg;base64,/.test(u)) await box('photos', 'put', new Blob([Uint8Array.from(atob(u.split(',')[1]), c => c.charCodeAt(0))], { type: 'image/jpeg' }), k);
    trips = trips.concat(ok); for (const [k, v] of Object.entries(j.stamps || {})) if (/^\w{4}$/.test(k) && !stamps[k]) stamps[k] = String(v);
    write('road.trips', trips); write('road.stamps', stamps); redraw(); say(`Restored ${ok.length} trip${ok.length === 1 ? '' : 's'} and your stamps. Nothing here was replaced.`);
  } catch { say("That file isn't a backup from this planner."); }
});
function openShared() {
  if (!location.hash.startsWith('#t=')) return false;
  try {
    const j = JSON.parse(un64(location.hash.slice(3))), pts = j.p.map(a => ({ n: a[0], la: a[1], lo: a[2], cat: cat(a[3]), stay: +a[4] || 60, ...(a[5] ? { dest: true } : {}), id: String(a[6]), s: a[7], ...(a[8] ? { spotId: String(a[8]), spot: String(a[9]) } : {}), ...(/^\w{4}$/.test(a[10]) ? { code: a[10] } : {}) }));
    if (pts.length < 2 || !pts.every(goodPt) || pts.filter(p => p.dest).length !== 1) throw 0;
    history.replaceState(null, '', location.pathname + location.search);
    load({ ...fresh(), name: String(j.n || ''), round: !!j.r, hours: +j.h || 6, date: /^\d{4}-\d\d-\d\d$/.test(j.d) ? j.d : '', pts }); say('This trip is now saved on this device.'); return true;
  } catch { say("That trip link doesn't work."); return false; }
}
addEventListener('hashchange', openShared);

layout(); frameUS();
draw(); if (!openShared() && trip.pts.length > 1) { if (trip.route) fit(); else reroute(true); }
loadPlaces().catch(() => say("The list of places didn't load. Check your connection and reload."));
// The Android app keeps its own copy of the page and calls roadBack for the back button.
window.roadBack = () => { if ($('viewer').open) { $('viewer').close(); return true; } if (!$('menu').hidden) { closeMenu(); return true; } if (opts.length) { opts = []; drawSugg(); return true; } if (prefs.map === 'full') { layout('half'); return true; } if (view !== 'plan') { show('plan'); return true; } return false; };
if (!window.RoadApp && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
