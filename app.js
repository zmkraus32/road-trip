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
let trips = read('road.trips', []), cur = read('road.cur', ''), stamps = read('road.stamps', {}), prefs = Object.assign({ width: 10, cats: ['stamp', 'museum', 'landmark', 'roadside', 'scenic'], famous: true, hideGot: false, kind: '' }, read('road.prefs', {}));
const fresh = () => ({ id: uid(), name: '', pts: [], round: false, hours: 6, date: '', route: null });
let trip = trips.find(t => t.id === cur) || fresh();
function save() {
  if (trip.pts.some(Boolean)) { const i = trips.findIndex(t => t.id === trip.id); i < 0 ? trips.unshift(trip) : trips[i] = trip; }
  write('road.trips', trips); write('road.cur', trip.id);
}
const setPref = (k, v) => { prefs[k] = v; write('road.prefs', prefs); };
const brief = n => n.split(',')[0].replace(/(.) National (Park|Monument|Historic|Memorial|Recreation|Sea|Lake|Battle|Military|Preserve|River|Scenic).*/, '$1');
const nameOf = t => t.name || (t.pts.length > 1 ? `${brief(t.pts[0].n)} to ${brief(t.pts.find(p => p.dest)?.n || '')}` : 'New trip');

// ---- Places ----
let P = [], byId = {}, towns = [], parks = [], found = [], extraPlaces = [], shown = 40, open = '';
const nps = c => `https://www.nps.gov/${c}/`;
async function loadPlaces() {
  const get = async n => (await fetch(`data/${n}.json`)).json();
  const [pk, ic] = await Promise.all([get('parks'), get('icons')]);
  parks = pk.map(p => ({ id: 'p' + p[0], cat: 'stamp', code: p[0], n: p[1], s: p[2], la: p[3], lo: p[4], region: p[5], d: p[6], url: nps(p[7]), fam: 1 }));
  const kind = { Roadside: 'roadside', Town: 'roadside', Scenic: 'scenic', Museum: 'museum', Landmark: 'landmark' };
  P = parks.concat(ic.map((p, i) => ({ id: 'i' + p[0], cat: kind[p[4]], n: p[0], s: p[1], la: p[2], lo: p[3], d: p[5], fam: 1 })));
  index(); draw();
  const [mu, lm, tw] = await Promise.all([get('museums'), get('landmarks'), get('towns')]);
  P = P.concat(mu.map(m => ({ id: 'm' + m[0] + m[1] + m[2], cat: 'museum', n: m[0], s: m[1], c: m[2], la: m[3], lo: m[4], k: m[5], fam: m[6], url: m[7] && 'http://' + m[7] })),
    lm.map(l => ({ id: 'l' + l[0] + l[1], cat: 'landmark', n: l[0], s: l[1], la: l[2], lo: l[3], fam: 0, d: 'National Historic Landmark. Some are private and can only be seen from outside.', url: l[4] && 'https://en.wikipedia.org/wiki/' + l[4] })));
  towns = tw.map(t => ({ n: `${t[0]}, ${t[1]}`, la: t[2], lo: t[3], pop: t[4] }));
  index(); draw();
}
const index = () => { byId = Object.fromEntries(P.concat(extraPlaces).map(p => [p.id, p])); };

// ---- Map ----
const map = L.map('map', { zoomControl: false, preferCanvas: true, worldCopyJump: false }).fitBounds([[25, -124], [49, -67]]);
L.control.zoom({ position: 'bottomright' }).addTo(map);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { crossOrigin: 'anonymous', maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
const gLine = L.layerGroup().addTo(map), gDots = L.layerGroup().addTo(map), gPins = L.layerGroup().addTo(map);
let paint = {};
const repaint = () => { for (const c of [...Object.keys(CATS), 'place', 'bg', 'act']) paint[c] = css(c); };
repaint();
matchMedia('(prefers-color-scheme:dark)').addEventListener('change', () => { repaint(); draw(); });
new ResizeObserver(() => map.invalidateSize()).observe($('map'));
const inTrip = p => trip.pts.some(q => q.id === p.id);
function popup(p) {
  const d = document.createElement('div');
  d.innerHTML = `<b>${esc(p.n)}</b><p>${esc([p.c, p.s].filter(Boolean).join(', '))}</p>${p.d ? `<p>${esc(p.d)}</p>` : ''}${links(p)}${trip.route && !trip.pts.some(q => q.id === p.id && (q.dest || q.id === 'start')) ? `<button type="button" class="go">${inTrip(p) ? 'Remove from trip' : 'Add to trip'}</button>` : ''}`;
  d.querySelector('button')?.addEventListener('click', () => { map.closePopup(); inTrip(p) ? removeStop(p.id) : addStop(p); });
  return d;
}
const links = p => `<div class="links">${p.url && /^https?:\/\//.test(p.url) ? `<a href="${esc(p.url)}" target="_blank" rel="noopener">${p.cat === 'stamp' ? 'Hours and alerts on nps.gov' : p.url.includes('wikipedia') ? 'About it on Wikipedia' : 'Website'}</a> ` : ''}<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.n + ' ' + [p.c, p.s].filter(Boolean).join(' '))}" target="_blank" rel="noopener">Open in Google Maps</a></div>`;
function dot(p) {
  const small = map.getZoom() < 5 ? 3 : 0;
  const got = p.cat === 'stamp' && stamps[p.code];
  return L.circleMarker([p.la, p.lo], { radius: (p.cat === 'stamp' ? 8 : 6) - small, color: p.cat === 'stamp' ? paint.stamp : paint.bg, weight: p.cat === 'stamp' ? 3 - small / 2 : 1.5, fillColor: p.cat === 'stamp' && !got ? paint.bg : paint[p.cat], fillOpacity: 1 }).bindPopup(() => popup(p), { maxWidth: 260 });
}
function drawMap() {
  gLine.clearLayers(); gDots.clearLayers(); gPins.clearLayers();
  const line = shape();
  if (line) { const ll = line.map(p => [p.la, p.lo]); L.polyline(ll, { color: '#fff', weight: 9, interactive: false }).addTo(gLine); L.polyline(ll, { color: '#00764e', weight: 5, interactive: false }).addTo(gLine); }
  const list = view === 'book' || !line ? parks : found.filter(p => !inTrip(p));
  for (const p of list.slice().reverse()) gDots.addLayer(dot(p));
  for (const p of extraPlaces) if (!inTrip(p)) gDots.addLayer(dot(p));
  trip.pts.forEach((p, i) => p && gPins.addLayer(L.marker([p.la, p.lo], { title: p.n, icon: L.divIcon({ className: 'pin', html: i ? (p.dest ? '★' : i) : 'A', iconSize: [28, 28] }) }).bindPopup(() => popup(p))));
}
const fit = () => { const l = shape(); if (l) map.fitBounds(L.latLngBounds(l.map(p => [p.la, p.lo])), { padding: [24, 24] }); };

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
async function reroute(refit) {
  const me = ++job;
  if (trip.pts.length < 2) { trip.route = null; save(); draw(); return; }
  const t = trip, key = JSON.stringify(seq().map(p => [p.la, p.lo]));
  $('sum').textContent = 'Working out the drive…';
  let r, err;
  for (const f of [osrm, valhalla]) { try { r = await f(seq()); break; } catch (e) { err = e; if (e.none) break; } }
  if (me !== job || t !== trip) return;
  if (r) {
    const m = r.legs.reduce((s, l) => s + l.m, 0);
    t.route = { g: encode(thin(r.pts, m > 1500 ? .15 : .06)), legs: r.legs, key };
  } else {
    if (t.route && t.route.key !== key) t.route = null;
    say(err?.none ? "There's no road route between those places. Remove the last one you added." : navigator.onLine === false ? "You're offline, so the route can't be updated yet." : "The route service isn't answering. Tap Route to try again in a minute.");
  }
  save(); draw(); if (refit && r) fit();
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
    let b = 1e9, at = 0; const y = Math.floor(p.la / R), x = Math.floor(p.lo / R);
    for (let i = -1; i < 2; i++) for (let j = -2; j < 3; j++) for (const q of cells.get((y + i) + ',' + (x + j)) || []) {
      const dy = (p.la - q[0]) * 69.05, dx = (p.lo - q[1]) * 69.17 * q[3], d = dy * dy + dx * dx; if (d < b) { b = d; at = q[2]; }
    }
    b = Math.sqrt(b);
    if (b <= W) res.push(Object.assign(p, { off: b, at }));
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
const remember = () => { before.push(JSON.stringify({ pts: trip.pts, round: trip.round })); before = before.slice(-20); };
const slim = p => ({ id: p.id, n: p.n, s: p.s, c: p.c, la: p.la, lo: p.lo, cat: p.cat || 'place', code: p.code, url: p.url, d: p.d, stay: p.stay ?? STAY[p.cat || 'place'] });
function addStop(p) {
  remember(); const s = seq(); let best = 1e9, at = 1;
  for (let i = 0; i < s.length - 1; i++) { const c = dist(s[i], p) + dist(p, s[i + 1]) - dist(s[i], s[i + 1]); if (c < best) { best = c; at = i + 1; } }
  trip.pts.splice(at, 0, slim(p)); say(`Added ${p.n}.`); changed();
}
function removeStop(id) { remember(); trip.pts = trip.pts.filter(p => p.id !== id || p.dest); changed(); }
function changed(refit) { save(); draw(); reroute(refit); }
function setEnd(which, p) {
  remember(); const q = slim(p), mid = trip.pts.filter((x, i) => i && !x.dest), dest = trip.pts.find(x => x.dest);
  if (which === 'from') trip.pts = [{ ...q, id: 'start' }, ...trip.pts.slice(trip.pts.length && !trip.pts[0].dest ? 1 : 0)];
  else { const n = { ...q, dest: true }; if (dest) trip.pts[trip.pts.indexOf(dest)] = n; else trip.pts.push(n); }
  if (which === 'from' && !dest && !mid.length) trip.pts = trip.pts.slice(0, 1);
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
  const start = from => day = { from, drive: 0, visit: 0, m: 0, list: [] };
  const end = to => { day.to = to; days.push(day); };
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
      day.list.push(p); day.visit += stay;
    }
  }
  end(s.at(-1)); return days;
}
const gmaps = d => `https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=${d.from.la},${d.from.lo}&destination=${d.to.la},${d.to.lo}${d.list.length ? '&waypoints=' + encodeURIComponent(d.list.slice(0, 9).map(p => p.la + ',' + p.lo).join('|')) : ''}`;

// ---- Drawing ----
let view = 'plan';
const v = c => `style="--c:var(--${c})"`;
function drawHead() {
  $('tripName').textContent = nameOf(trip);
  const l = trip.route?.legs;
  if (l) { const st = trip.pts.filter((p, i) => i).filter(p => p.cat === 'stamp').length, n = trip.pts.length - 2; $('sum').textContent = `${mi(l.reduce((a, x) => a + x.m, 0))} miles, ${hm(l.reduce((a, x) => a + x.t, 0))} of driving${n > 0 ? `, ${n} stop${n > 1 ? 's' : ''}` : ''}${st ? `, ${st} park stamp${st > 1 ? 's' : ''}` : ''}`; }
  else $('sum').textContent = trip.pts.length < 2 ? 'Where are you headed?' : 'Tap Route to work out the drive.';
}
function drawPlan() {
  const dest = trip.pts.find(p => p.dest);
  if (document.activeElement !== $('from')) $('from').value = trip.pts[0] && !trip.pts[0].dest ? trip.pts[0].n : '';
  if (document.activeElement !== $('to')) $('to').value = dest?.n || '';
  $('round').checked = trip.round; $('try').hidden = trip.pts.length > 0; $('stopsBox').hidden = trip.pts.length < 2 || !dest; $('undo').hidden = !before.length; $('tidy').hidden = trip.pts.length < 4;
  const rows = trip.pts.map((p, i) => [p, i]).filter(([p, i]) => i && (!p.dest || trip.pts.length > 2 && trip.round));
  $('stops').innerHTML = rows.length ? rows.map(([p, i]) => `<li data-i="${i}"><span class="num" ${v(p.cat)}>${p.dest ? '★' : i}</span><div><b>${esc(p.n)}</b><small>${esc([p.c, p.s].filter(Boolean).join(', '))}</small></div><div class="ctl"><button type="button" data-a="up" aria-label="Move ${esc(p.n)} earlier" ${i < 2 ? 'disabled' : ''}>Up</button>${p.dest ? '' : `<button type="button" data-a="del" aria-label="Remove ${esc(p.n)}">✕</button>`}</div><label class="stay">Time there <select data-a="stay" aria-label="Time at ${esc(p.n)}">${[15, 30, 45, 60, 90, 120, 180, 240, 360, 480].map(m => `<option value="${m}" ${m === p.stay ? 'selected' : ''}>${hm(m)}</option>`).join('')}</select></label></li>`).join('') : '<li style="display:block">No stops yet. Tap Find stops to see what\'s along the way.</li>';
}
function row(p) {
  const i = inTrip(p), o = open === p.id;
  return `<li data-id="${esc(p.id)}"><div class="item"><span class="dot" ${v(p.cat)}></span><button type="button" class="name" data-a="open" aria-expanded="${o}">${esc(p.n)}<small>${esc([p.c, p.s].filter(Boolean).join(', '))} · mile ${mi(p.at)} · ${p.off < 1.5 ? 'right on the way' : `about ${mi(p.off)} miles off`}${p.cat === 'stamp' && stamps[p.code] ? ' · stamped' : ''}</small></button><button type="button" data-a="add" class="${i ? '' : 'go'}" aria-label="${i ? 'Remove' : 'Add'} ${esc(p.n)}">${i ? 'Remove' : 'Add'}</button></div>${o ? `<div class="detail">${p.d ? `<p>${esc(p.d)}</p>` : ''}${p.cat === 'museum' && p.c ? '<p class="small">From a 2014 federal museum list, so check that it\'s still open.</p>' : ''}${links(p)}</div>` : ''}</li>`;
}
function drawFind() {
  $('cats').innerHTML = Object.entries(CATS).map(([c, n]) => `<button type="button" data-c="${c}" ${v(c)} aria-pressed="${prefs.cats.includes(c)}">${n}${trip.route ? ' ' + (counts[c] || 0) : ''}</button>`).join('');
  $('width').value = prefs.width; $('widthOut').textContent = prefs.width; $('famous').checked = prefs.famous; $('hideGot').checked = prefs.hideGot; $('mkind').value = prefs.kind;
  $('findNote').textContent = !trip.route ? 'Set a start and destination on the Route tab first.' : found.length ? `${found.length} places in driving order. Distances off the route are straight-line.` : 'Nothing matches. Try going farther off the route or showing more kinds.';
  $('found').innerHTML = found.slice(0, shown).map(row).join('');
  $('more').hidden = found.length <= shown;
}
function drawDays() {
  $('hours').value = trip.hours; $('date').value = trip.date;
  const ds = plan(), top = Math.max(...ds.map(d => d.drive + d.visit), 1);
  $('days').innerHTML = !ds.length ? '<p>Set a start and destination on the Route tab first.</p>' : ds.map((d, i) => {
    let when = ''; if (trip.date) { const [y, m, a] = trip.date.split('-').map(Number); when = new Date(y, m - 1, a + i).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); }
    return `<section class="day"><header><h3>Day ${i + 1}${when ? ', ' + when : ''}</h3><span>${mi(d.m)} miles</span></header><div class="bar" aria-hidden="true"><i style="width:${d.drive / top * 100}%"></i><i class="v" style="width:${d.visit / top * 100}%"></i></div><p>${hm(d.drive)} driving${d.visit ? `, ${hm(d.visit)} at stops` : ''}</p><ul><li><span class="dot" ${v('place')}></span>Leave ${esc(d.from.n)}</li>${d.list.map(p => `<li><span class="dot" ${v(p.cat)}></span><b>${esc(p.n)}</b><small>${hm(p.stay ?? 60)} there${p.cat === 'stamp' ? ', park stamp' : ''}</small></li>`).join('')}<li><span class="dot" ${v('place')}></span>${i < ds.length - 1 ? 'Overnight near' : 'Arrive at'} ${esc(d.to.n)}</li></ul><a class="nav" href="${esc(gmaps(d))}" target="_blank" rel="noopener">Directions for day ${i + 1} in Google Maps</a>${i < ds.length - 1 ? ` &nbsp; <a class="nav" href="https://www.google.com/maps/search/hotels/@${d.to.la},${d.to.lo},12z" target="_blank" rel="noopener">Hotels nearby</a>` : ''}</section>`;
  }).join('') + '<p class="small">Drive times don\'t include traffic. Overnight towns are suggestions based on your daily driving limit.</p>';
}
const opened = new Set();
function drawBook() {
  const got = parks.filter(p => stamps[p.code]).length, q = $('bookQ').value.trim().toLowerCase();
  $('bookSum').textContent = `${got} of ${parks.length} park sites stamped.`;
  const regs = [...new Set(parks.map(p => p.region))].sort();
  $('book').innerHTML = regs.map(r => {
    const all = parks.filter(p => p.region === r), g = all.filter(p => stamps[p.code]).length, list = q ? all.filter(p => q.length === 2 ? p.s.toLowerCase() === q || p.n.toLowerCase().includes(q) && !parks.some(x => x.s.toLowerCase() === q) : p.n.toLowerCase().includes(q)) : all;
    return q && !list.length ? '' : `<details class="reg" data-r="${esc(r)}" ${q || opened.has(r) ? 'open' : ''}><summary>${esc(r)}<progress max="${all.length}" value="${g}"></progress><span>${g} of ${all.length}</span></summary>${list.map(p => `<label><input type="checkbox" data-code="${p.code}" ${stamps[p.code] ? 'checked' : ''}><span>${esc(p.n)}<small>${esc(p.s)}${stamps[p.code] ? ', stamped ' + esc(stamps[p.code]) : ''}</small></span></label>`).join('')}</details>`;
  }).join('') || '<p>No park matches that.</p>';
}
function drawMenu() { $('tripList').innerHTML = trips.map(t => `<li data-id="${esc(t.id)}"><button type="button" data-a="load" ${t.id === trip.id ? 'class="go"' : ''}>${esc(nameOf(t))}</button><button type="button" data-a="kill" aria-label="Delete ${esc(nameOf(t))}">Delete</button></li>`).join('') || '<li>No saved trips yet.</li>'; }
function draw() { along(); redraw(); }
function redraw() { filter(); drawHead(); ({ plan: drawPlan, find: drawFind, days: drawDays, book: drawBook })[view](); drawMap(); if (!$('menu').hidden) drawMenu(); }
function show(n) {
  view = n; for (const b of $('tabs').children) b.dataset.v === n ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current');
  for (const s of document.querySelectorAll('.view')) s.hidden = s.id !== 'v-' + n;
  $('panel').scrollTop = 0; redraw(); if (n === 'plan' && trip.pts.length > 1 && !trip.route) reroute(true);
}

// ---- Search ----
let field = null, opts = [], pick = -1, look, lookId = 0;
function local(q) {
  q = q.toLowerCase(); const out = [], add = (l, n) => { for (const p of l) { if (out.length >= n) break; if (p.n.toLowerCase().startsWith(q)) out.push(p); } };
  add(towns, 3); add(parks, 5); for (const p of P) { if (out.length >= 6) break; if (q.length > 3 && p.fam && p.n.toLowerCase().includes(q) && !out.includes(p)) out.push(p); }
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
$('tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) show(b.dataset.v); });
$('grow').addEventListener('click', () => { const b = document.body.classList.toggle('big'); $('grow').textContent = b ? 'Smaller map' : 'Bigger map'; $('grow').setAttribute('aria-pressed', b); });
$('round').addEventListener('change', e => { remember(); trip.round = e.target.checked; if (!trip.round) { const d = trip.pts.find(p => p.dest); if (d) trip.pts = [...trip.pts.filter(p => p !== d), d]; } changed(true); });
$('examples').innerHTML = EXAMPLES.map((x, i) => `<button type="button" data-i="${i}">${x[0]}</button>`).join('');
$('examples').addEventListener('click', e => { const x = EXAMPLES[e.target.dataset?.i]; if (!x) return; const pt = (a, m) => ({ la: a[0], lo: a[1], n: a[2], id: 't' + a[2], cat: 'place', stay: 60, ...m }); trip.pts = [pt(x[1], { id: 'start' }), ...x.slice(3).map(a => pt(a)), pt(x[2], { dest: true })]; changed(true); });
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
$('stops').addEventListener('change', e => { if (e.target.dataset.a === 'stay') { trip.pts[+e.target.closest('li').dataset.i].stay = +e.target.value; save(); } });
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
  else { open = open === p.id ? '' : p.id; drawFind(); if (open) map.setView([p.la, p.lo], Math.max(map.getZoom(), 9)); [...$('found').children].find(l => l.dataset.id === p.id)?.querySelector('.name').focus({ preventScroll: true }); }
});
$('hours').innerHTML = [2, 3, 4, 5, 6, 7, 8, 9, 10, 12].map(h => `<option value="${h}">${h} hours</option>`).join('');
$('hours').addEventListener('change', e => { trip.hours = +e.target.value; save(); drawDays(); });
$('date').addEventListener('change', e => { trip.date = e.target.value; save(); drawDays(); });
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
  if (a === 'kill') { if (sure !== id) { sure = id; e.target.textContent = 'Tap again'; setTimeout(() => { sure = ''; if (!$('menu').hidden) drawMenu(); }, 4000); return; } trips = trips.filter(t => t.id !== id); if (trip.id === id) trip = trips[0] || fresh(); write('road.trips', trips); write('road.cur', trip.id); draw(); drawMenu(); }
});
const b64 = s => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const un64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
$('menu').addEventListener('click', async e => {
  const d = e.target.dataset.do;
  if (d === 'new') load(fresh());
  if (d === 'rename') { $('renameForm').hidden = false; $('renameTo').value = nameOf(trip); $('renameTo').focus(); }
  if (d === 'share') {
    if (trip.pts.length < 2) return say('Set a start and destination first.');
    const url = location.href.split('#')[0] + '#t=' + b64(JSON.stringify({ n: trip.name, r: trip.round, h: trip.hours, d: trip.date, p: trip.pts.map(p => [p.n, +p.la.toFixed(5), +p.lo.toFixed(5), p.cat, p.stay, p.dest ? 1 : 0, p.id, p.s || '']) }));
    try { if (window.RoadApp) RoadApp.share(nameOf(trip), url); else if (navigator.share) await navigator.share({ title: nameOf(trip), url }); else { await navigator.clipboard.writeText(url); say('Link copied.'); } } catch (x) { if (x.name !== 'AbortError') say("Couldn't share the link from this browser."); }
  }
  if (d === 'backup' && window.RoadApp) RoadApp.save(`road-trip-${today()}.json`, JSON.stringify({ app: 'road-trip', trips, stamps }));
  else if (d === 'backup') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'road-trip', trips, stamps })], { type: 'application/json' })); a.download = `road-trip-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); }
  if (d === 'restore') $('file').click();
});
$('renameForm').addEventListener('submit', e => { e.preventDefault(); trip.name = $('renameTo').value.trim(); save(); closeMenu(); drawHead(); });
const goodPt = p => p && typeof p.n === 'string' && Number.isFinite(p.la) && Number.isFinite(p.lo) && Math.abs(p.la) <= 90 && Math.abs(p.lo) <= 180;
const cat = c => c in CATS ? c : 'place';
$('file').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const j = JSON.parse(await f.text()); if (j.app !== 'road-trip') throw 0;
    const ok = j.trips.filter(t => t.id && Array.isArray(t.pts) && t.pts.every(goodPt) && !trips.some(x => x.id === t.id)).map(t => ({ ...fresh(), ...t, route: null, hours: +t.hours || 6, pts: t.pts.map(p => ({ ...p, cat: cat(p.cat) })) }));
    trips = trips.concat(ok); for (const [k, v] of Object.entries(j.stamps || {})) if (/^\w{4}$/.test(k) && !stamps[k]) stamps[k] = String(v);
    write('road.trips', trips); write('road.stamps', stamps); redraw(); say(`Restored ${ok.length} trip${ok.length === 1 ? '' : 's'} and your stamps. Nothing here was replaced.`);
  } catch { say("That file isn't a backup from this planner."); }
});
function openShared() {
  if (!location.hash.startsWith('#t=')) return false;
  try {
    const j = JSON.parse(un64(location.hash.slice(3))), pts = j.p.map(a => ({ n: a[0], la: a[1], lo: a[2], cat: cat(a[3]), stay: +a[4] || 60, ...(a[5] ? { dest: true } : {}), id: String(a[6]), s: a[7] }));
    if (pts.length < 2 || !pts.every(goodPt) || pts.filter(p => p.dest).length !== 1) throw 0;
    history.replaceState(null, '', location.pathname + location.search);
    load({ ...fresh(), name: String(j.n || ''), round: !!j.r, hours: +j.h || 6, date: /^\d{4}-\d\d-\d\d$/.test(j.d) ? j.d : '', pts }); say('This trip is now saved on this device.'); return true;
  } catch { say("That trip link doesn't work."); return false; }
}
addEventListener('hashchange', openShared);

draw(); if (!openShared() && trip.pts.length > 1) { if (trip.route) fit(); else reroute(true); }
loadPlaces().catch(() => say("The list of places didn't load. Check your connection and reload."));
// The Android app keeps its own copy of the page and calls roadBack for the back button.
window.roadBack = () => { if (!$('menu').hidden) { closeMenu(); return true; } if (opts.length) { opts = []; drawSugg(); return true; } if (view !== 'plan') { show('plan'); return true; } return false; };
if (!window.RoadApp && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
