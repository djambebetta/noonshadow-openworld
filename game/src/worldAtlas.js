// The maps: a live minimap and the full World Atlas, both drawn from the very painting that colours the 3D basin.
import { BIOMES, HALF, STONE_BRIDGES, chasmDistance } from './basinSites.js';
import { clock, makeCanvas } from './fieldKit.js';
import { LEG_COLOURS } from './journeyReport.js';
import { SHRINE_HOLD } from './mirrorTasks.js';
import { signed } from './noonlight.js';
import { SHADOW_REACH, bandHalfWidth } from './sundialShadow.js';

export class WorldAtlas {
  constructor(terrain, tasks, shadow) {
    this.terrain = terrain;
    this.tasks = tasks;
    this.shadow = shadow;
    this.open = false;
    this.frozen = frozenGlassLayer();
    this.mini = document.getElementById('minimap');
    this.full = document.getElementById('atlas-map');
    this.panel = document.getElementById('atlas');
    this.ledger = document.getElementById('atlas-ledger');
    this.headline = document.getElementById('atlas-headline');
  }

  toggle(open = !this.open) { this.open = open; this.panel.hidden = !open; document.body.classList.toggle('reading-atlas', open); }

  drawMinimap(traveller, heading, mounted) {
    const g = fit(this.mini), size = this.mini.clientWidth, span = 610;
    const reach = HALF - span / 2, clamp = (v) => Math.max(-reach, Math.min(reach, v));
    const view = { size, span, x: clamp(traveller.x * 0.62), z: clamp(traveller.z * 0.62) };
    this.paint(g, view, 1);
    if (this.tasks.route) this.traceRoute(g, view, this.tasks.route, '#ffd23f', 3.4, '#5a1c22', []);
    this.markPlaces(g, view, 0.8, false);
    this.markTraveller(g, view, traveller, heading, mounted, 1);
  }

  drawAtlas(traveller, heading, mounted) {
    if (!this.open) return;
    const g = fit(this.full), size = this.full.clientWidth, view = { size, span: HALF * 2 * 0.955, x: 0, z: 0 }, { cut, ridge, sky } = this.tasks.routes;
    this.view = view;
    this.paint(g, view, 1);
    if (ridge) this.traceRoute(g, view, ridge, '#ff8a2a', 5, '#5a1c22', [13, 8]);
    if (sky) this.traceRoute(g, view, sky, LEG_COLOURS['Sky Lift'], 4, '#1d1f5c', [3, 8]);
    if (cut) this.traceRoute(g, view, cut, '#fff27a', 6, '#1d1f5c', []);
    if (this.tasks.target && !this.tasks.target.mirror) this.flag(g, view, this.tasks.target);
    g.textAlign = 'center';
    for (const b of BIOMES) lettering(g, b.name.toUpperCase(), ...this.at(view, ...b.label), 15, '#fff6dd', '#5a2430');
    this.markPlaces(g, view, 1.9, true);
    const midway = ({ points }) => points[points.length >> 1];
    this.tagged = [];
    if (cut) this.tag(g, view, midway(cut), 0, 44, '1  SHADOW CUT', price(cut), '#0c7f8c');
    if (ridge) this.tag(g, view, midway(ridge), 0, -34, '2  RIDGE DETOUR', price(ridge), '#c9501f');
    if (sky) this.tag(g, view, sky.thermal, 0, 40, '3  SKY LIFT', price(sky), '#8a2fa8');
    const wait = (s) => this.shadow.secondsUntil(s.x, s.z), [shrine] = this.tasks.shrines.filter((s) => s.known && !s.opened && wait(s) < 40).sort((a, b) => wait(a) - wait(b));
    if (shrine) this.tag(g, view, shrine, 30, 42, 'VIA SHRINE', `${wait(shrine) ? clock(wait(shrine)) : 'open'} · sun +0:${SHRINE_HOLD}`, '#2f2a78');
    this.markTraveller(g, view, traveller, heading, mounted, 1.7);
    this.compass(g, size);
    this.writeLedger();
  }

  at(view, x, z) { const k = view.size / view.span; return [(x - view.x) * k + view.size / 2, (z - view.z) * k + view.size / 2]; }

  paint(g, view, strength) {
    const { size, span } = view, source = this.terrain.atlasCanvas, k = source.width / (HALF * 2), sx = (view.x - span / 2 + HALF) * k, sz = (view.z - span / 2 + HALF) * k;
    g.clearRect(0, 0, size, size);
    g.drawImage(source, sx, sz, span * k, span * k, 0, 0, size, size);
    g.save();
    this.bandPath(g, view);
    g.fillStyle = `rgba(38, 38, 122, ${0.6 * strength})`;
    g.fill();
    g.save();
    g.clip();
    const f = this.frozen.width / (HALF * 2);
    g.drawImage(this.frozen, (view.x - span / 2 + HALF) * f, (view.z - span / 2 + HALF) * f, span * f, span * f, 0, 0, size, size);
    g.restore();
    g.lineWidth = Math.max(1.4, size * 0.0042);
    g.strokeStyle = '#3df0e2';
    g.stroke();
    g.restore();
    for (const b of STONE_BRIDGES) {
      const [x, z] = this.at(view, b.x, b.z), s = size / span;
      g.save(); g.translate(x, z); g.rotate(b.angle);
      g.fillStyle = '#5a2430'; g.fillRect(-b.half * s, -10 * s, b.half * 2 * s, 20 * s);
      g.fillStyle = b.sunroad ? '#e6fff6' : '#ffe9bd'; g.fillRect(-b.half * s, -7 * s, b.half * 2 * s, 14 * s);
      if (b.sunroad) { g.fillStyle = '#ffa61e'; g.fillRect(-b.half * s, -2.2 * s, b.half * 2 * s, 4.4 * s); } // the seam its beam drew
      g.restore();
    }
  }

  bandPath(g, view) {
    const { dirX, dirZ } = this.shadow, edge = [];
    for (let a = 14; a <= SHADOW_REACH; a += 26) edge.push([a, bandHalfWidth(a)]);
    edge.push([SHADOW_REACH, bandHalfWidth(SHADOW_REACH)]);
    g.beginPath();
    for (const [a, w] of edge) g.lineTo(...this.at(view, dirX * a - dirZ * w, dirZ * a + dirX * w));
    for (const [a, w] of edge.reverse()) g.lineTo(...this.at(view, dirX * a + dirZ * w, dirZ * a - dirX * w));
    g.closePath();
  }

  traceRoute(g, view, route, colour, width, casing, dash) {
    g.save();
    g.lineJoin = g.lineCap = 'round';
    g.beginPath();
    for (const p of route.points) g.lineTo(...this.at(view, p.x, p.z));
    g.strokeStyle = casing; g.lineWidth = width + 2.6; g.stroke();
    g.setLineDash(dash); g.strokeStyle = colour; g.lineWidth = width; g.stroke();
    g.restore();
  }

  markPlaces(g, view, scale, named) {
    const [cx, cz] = this.at(view, 0, 0);
    sundialMark(g, cx, cz, 7.5 * scale);
    if (named) for (const c of this.tasks.cairns) { const [x, z] = this.at(view, c.x, c.z); g.fillStyle = c.lit ? '#ffd23f' : '#fff3d6'; g.strokeStyle = '#5a2430'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, z - 5); g.lineTo(x + 4.5, z + 4); g.lineTo(x - 4.5, z + 4); g.closePath(); g.fill(); g.stroke(); }
    for (const s of this.tasks.shrines) {
      if (!s.known) continue;
      const [x, z] = this.at(view, s.x, s.z), r = 3.1 * scale;
      g.fillStyle = s.opened ? '#3df0e2' : '#2a2a72'; g.strokeStyle = '#eafffb'; g.lineWidth = 0.9 * scale;
      g.beginPath(); g.moveTo(x, z - r * 1.4); g.lineTo(x + r, z); g.lineTo(x, z + r * 1.4); g.lineTo(x - r, z); g.closePath(); g.fill(); g.stroke();    }
    for (const m of this.tasks.mirrors) {
      const [x, z] = this.at(view, m.site.x, m.site.z), aim = this.tasks.target?.mirror === m;
      if (m.lit) { g.strokeStyle = 'rgba(255, 220, 80, .95)'; g.lineWidth = 1.5 * scale; g.beginPath(); g.moveTo(x, z); g.lineTo(cx, cz); g.stroke(); }
      landmarkMark(g, m.id, x, z, 5.6 * scale, m.lit, aim);
      if (named) {
        lettering(g, m.name, x, z + 27, 13.5, '#fffaf0', '#3a1a2c');
        lettering(g, m.lit ? 'MIRROR LIT' : aim ? 'NEXT MIRROR' : 'UNLIT', x, z + 41, 10.5, m.lit ? '#ffe26a' : aim ? '#9dfff4' : '#ffd9c0', '#3a1a2c');
      }
    }
  }

  markTraveller(g, view, traveller, heading, mounted, scale) {
    const [x, z] = this.at(view, traveller.x, traveller.z);
    g.save();
    g.translate(x, z); g.rotate(Math.PI - heading); g.scale(scale, scale);
    g.fillStyle = mounted ? '#f0402c' : '#12939c'; g.strokeStyle = '#fffdf2'; g.lineWidth = 1.8; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(0, -8.5); g.lineTo(6, 6.5); g.lineTo(0, 3); g.lineTo(-6, 6.5); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }

  tag(g, view, p, dx, dz, title, detail, colour) {
    const [px, pz] = this.at(view, p.x, p.z);
    g.font = "700 13px 'Trebuchet MS', 'Segoe UI', system-ui, sans-serif";
    const w = Math.max(g.measureText(title).width, g.measureText(detail).width) + 18, x = Math.max(w / 2 + 6, Math.min(view.size - w / 2 - 6, px + dx));
    let z = Math.max(26, Math.min(view.size - 26, pz + dz));
    while (this.tagged.some((t) => Math.abs(t.x - x) < (t.w + w) / 2 + 4 && Math.abs(t.z - z) < 42)) z += z > view.size - 70 ? -130 : 43; // never on top of another call
    this.tagged.push({ x, z, w });
    g.fillStyle = colour; g.strokeStyle = '#fff8e2'; g.lineWidth = 2;
    g.beginPath(); g.roundRect(x - w / 2, z - 19, w, 38, 11); g.fill(); g.stroke();
    g.fillStyle = '#fffdf2'; g.textAlign = 'center'; g.fillText(title, x, z - 3); g.fillText(detail, x, z + 13);
  }

  flag(g, view, p) { const [x, z] = this.at(view, p.x, p.z); g.fillStyle = '#ee4a30'; g.strokeStyle = '#fffaf0'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, z); g.lineTo(x, z - 22); g.lineTo(x + 15, z - 16); g.lineTo(x, z - 10); g.stroke(); g.fill(); }

  compass(g, size) { const x = size - 34, y = 40; g.fillStyle = '#fff3d6'; g.strokeStyle = '#5a2430'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y - 22); g.lineTo(x + 7, y + 6); g.lineTo(x, y); g.lineTo(x - 7, y + 6); g.closePath(); g.fill(); g.stroke(); g.textAlign = 'center'; lettering(g, 'N', x, y + 22, 15, '#fff6dd', '#5a2430'); }

  writeLedger() {
    const { tasks: t, shadow } = this, { cut, ridge, sky } = t.routes, opening = t.planner.opening, saved = t.shortcut;
    this.headline.textContent = `${saved ? '' : `${t.litCount} OF 5 LIT · `}${t.roads.count} SUNROAD${t.roads.count === 1 ? '' : 'S'} FUSED${saved ? ` · ${saved.without} → ${saved.now}` : ''}`;
    const row = (swatch, label, value) => `<li><i style="background:${swatch}"></i><span>${label}</span><b>${value}</b></li>`;
    const html = `<h3>Routes to ${t.target?.name ?? 'the overlook'}</h3>
      <p class="route-line ${t.taking === 'cut' ? 'chosen' : ''}"><kbd>1</kbd><span><b>Shadow Cut</b>${cut ? `${price(cut)}<br>melts in ${clock(cut.secondsLeft)}` : opening ? `opens in about ${clock(opening.seconds)}` : 'no shortcut from here yet'}</span></p>
      <p class="route-line ${t.taking === 'ridge' ? 'chosen' : ''}"><kbd>2</kbd><span><b>Ridge Detour</b>${ridge ? `${price(ridge)}<br>never melts` : 'no land route'}</span></p>
      ${sky ? `<p class="route-line ${t.taking === 'sky' ? 'chosen' : ''}"><kbd>3</kbd><span><b>Sky Lift</b>${price(sky)}<br>from the thermal</span></p>` : ''}
      <h3>Found so far</h3><ul>${row('#ffc53d', 'Sun-Mirrors', `${t.litCount}/5`)}${row('#2a2a72', 'Shadow-Shrines', `${t.openedCount}/12`)}${row('#fff3d6', 'Cairns', `${t.cairnCount}/18`)}</ul>
      <h3>Biomes</h3><ul>${BIOMES.map((b) => row(b.name === 'Glass Chasm' ? '#ff841e' : `rgb(${b.colour})`, b.name, '')).join('')}${row('#22b9c4', 'Frozen shadow-bridge', '')}${row('linear-gradient(#e6fff6 35%, #ffa61e 35% 65%, #e6fff6 65%)', 'Sunroad', '')}</ul>
      <p class="atlas-hint">Shrines hold the sun +0:${SHRINE_HOLD}; cairns reveal shrines. Click the map to pin a waypoint.<br>${clock(shadow.secondsToDusk)} to dusk, clock paused.</p>`;
    if (html !== this.written) { this.ledger.innerHTML = html; this.written = html; }
  }

  /** Map click to world point, or null outside the basin. */
  pick(event) {
    const r = this.full.getBoundingClientRect(), k = this.view.span / r.width, x = (event.clientX - r.left - r.width / 2) * k, z = (event.clientY - r.top - r.height / 2) * k;
    return Math.hypot(x, z) < 410 && Math.hypot(x, z) > 45 && chasmDistance(x, z) > 3 ? { x, z } : null;
  }
}

/** What a route asks: its time and its Noonlight. */
const price = (route) => `${clock(route.arrival)} · ${signed(route.light)} Noonlight`;

function fit(canvas) {
  const dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.round(canvas.clientWidth * dpr);
  if (canvas.width !== w) canvas.width = canvas.height = w;
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return g;
}

function frozenGlassLayer() {
  const size = 624, canvas = makeCanvas(size), g = canvas.getContext('2d'), image = g.createImageData(size, size), k = (HALF * 2) / size;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) if (chasmDistance((i + 0.5) * k - HALF, (j + 0.5) * k - HALF) < 0) image.data.set([44, 226, 220, 255], (j * size + i) * 4);
  g.putImageData(image, 0, 0);
  return canvas;
}

function lettering(g, text, x, y, size, fill, ink) { g.font = `700 ${size}px Georgia, serif`; g.lineJoin = 'round'; g.lineWidth = size * 0.28; g.strokeStyle = ink; g.strokeText(text, x, y); g.fillStyle = fill; g.fillText(text, x, y); }

function sundialMark(g, x, y, r) {
  g.fillStyle = '#ffd23f'; g.strokeStyle = '#5a1c22'; g.lineWidth = r * 0.16;
  g.beginPath(); for (let i = 0; i < 24; i++) { const a = (i * Math.PI) / 12, k = i % 2 ? r * 1.0 : r * 1.55; g.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k); } g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#c9501f'; g.beginPath(); g.moveTo(x, y - r * 0.85); g.lineTo(x + r * 0.42, y + r * 0.6); g.lineTo(x - r * 0.42, y + r * 0.6); g.closePath(); g.fill();
}

/** A tiny elevation of each landmark on a coin: gold when its mirror is lit, turquoise-ringed when it is next. */
function landmarkMark(g, id, x, y, r, lit, aim) {
  g.save(); g.translate(x, y); g.scale(r, r);
  g.beginPath(); g.arc(0, 0, 1.35, 0, 7); g.fillStyle = lit ? '#ffd23f' : '#fffaf0'; g.fill(); g.lineWidth = 0.32; g.strokeStyle = aim ? '#0fb5b8' : '#8c2f2a'; g.stroke();
  g.fillStyle = '#5a1c22'; g.strokeStyle = '#5a1c22'; g.lineWidth = 0.2;
  const shapes = {
    gate: () => { g.fillRect(-0.8, -0.7, 0.45, 1.4); g.fillRect(0.35, -0.7, 0.45, 1.4); g.fillRect(-0.8, -0.5, 1.6, 0.22); },
    viaduct: () => { g.fillRect(-0.95, -0.55, 1.9, 0.35); for (const k of [-0.85, -0.12, 0.62]) g.fillRect(k, -0.3, 0.24, 0.95); },
    observatory: () => { g.fillRect(-0.9, 0.35, 1.8, 0.35); g.fillRect(-0.6, 0.05, 1.2, 0.3); g.beginPath(); g.arc(0, 0.05, 0.55, Math.PI, 0); g.fill(); },
    windmill: () => { g.fillRect(-0.16, -0.1, 0.32, 0.95); for (let i = 0; i < 4; i++) { g.rotate(Math.PI / 2); g.fillRect(-0.09, -0.95, 0.18, 0.95); } },
    amphitheater: () => { for (const k of [0.4, 0.8]) { g.beginPath(); g.arc(0, 0.1, k, Math.PI * 0.85, Math.PI * 0.15); g.stroke(); } },
  };
  shapes[id]();
  g.restore();
}
