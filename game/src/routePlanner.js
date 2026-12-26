// Finds ways across the basin: A* over ground, stone bridges and, for a Shadow Cut, whatever glass the shadow has frozen.
import { HALF, STONE_BRIDGES, chasmDistance, roadDistance, stoneBridgeAt } from './basinSites.js';

const STEP = 9, SIDE = Math.floor((HALF * 2) / STEP);

/** A* over the basin. The same search answers both routes: only what counts as crossable chasm changes. */
export class RoutePlanner {
  constructor(terrain, shadow) {
    this.shadow = shadow;
    this.terrain = terrain;
    const n = SIDE * SIDE;
    this.toll = new Float32Array(n);
    this.chasm = new Uint8Array(n);
    for (let k = 0; k < n; k++) {
      const { x, z } = cellCentre(k), t = terrain;
      const rough = Math.max(Math.abs(t.brinkAt(x + 4, z) - t.brinkAt(x - 4, z)), Math.abs(t.brinkAt(x, z + 4) - t.brinkAt(x, z - 4)));
      this.toll[k] = rough > 4.5 || Math.hypot(x, z) > 415 || Math.hypot(x, z) < 44 ? 0 : (roadDistance(x, z) < 7 ? 0.8 : 1.15) + rough * 0.12;
    }
    for (let k = 0; k < n; k++) { // built ground is a last resort: the skiff cannot mount terraces
      const { x, z } = cellCentre(k);
      const built = (dx, dz) => terrain.roofAt(x + dx, z + dz) - terrain.brinkAt(x + dx, z + dz) > 0.55;
      if (!this.toll[k] || stoneBridgeAt(x, z)) continue;
      if (built(0, 0)) this.toll[k] = 14;
      else if (built(11, 0) || built(-11, 0) || built(0, 11) || built(0, -11)) this.toll[k] = 5; // room to turn
    }
    for (const p of terrain.posts) if (p.r > 2.5 && this.toll[cellAt(p.x, p.z)]) this.toll[cellAt(p.x, p.z)] = 14;
    this.cost = new Float32Array(n);
    this.from = new Int32Array(n);
    this.opening = null;
    this.scoutAt = 0;
    this.scoutClock = 0;
    this.rebuildChasm();
  }

  /** Marks the cells that need glass to cross. Runs again whenever a Sunroad is fused or a restart removes them all. */
  rebuildChasm() {
    for (let k = 0; k < this.chasm.length; k++) { const { x, z } = cellCentre(k); this.chasm[k] = chasmDistance(x, z) < 2.5 && !stoneBridgeAt(x, z, 9.5) ? 1 : 0; }
  }

  /** `goal.mirror.approach` lists the doorstep and stairs to finish by; steps already behind the traveller are skipped. */
  find(start, goal, { shadowOffset }) {
    const t = this.terrain, away = (p) => Math.hypot(p.x - goal.x, p.z - goal.z), raised = (p) => t.roofAt(p.x, p.z) - t.brinkAt(p.x, p.z);
    const mustClimb = raised(goal) > 3 && raised(start) < 0.4;
    const approach = goal.mirror?.approach ?? [];
    const tail = [...approach.filter((p) => Math.hypot(p.x - start.x, p.z - start.z) > 7 && (mustClimb || away(p) < away(start))), goal];
    if (approach.length && tail.length <= approach.length) { // on the doorstep already: straight up the steps
      const points = [start, ...tail].map(({ x, z }) => ({ x, z }));
      return { points, length: pathLength(points), crossing: null };
    }
    return this.search(start, tail[0], tail.slice(1), shadowOffset);
  }

  search(start, goal, tail, shadowOffset) {
    const first = cellAt(start.x, start.z), last = cellAt(goal.x, goal.z);
    const passable = (k) => {
      if (k === last || k === first) return true;
      if (!this.toll[k]) return false;
      if (!this.chasm[k]) return true;
      if (shadowOffset === null) return false;
      const c = cellCentre(k);
      return this.shadow.freezes(c.x, c.z, 5, shadowOffset);
    };
    this.cost.fill(Infinity);
    this.cost[first] = 0;
    this.from[first] = -1;
    const heap = new MinHeap(), gx = last % SIDE, gz = (last / SIDE) | 0;
    heap.push(first, 0);
    while (heap.size) {
      const k = heap.pop();
      if (k === last) break;
      const i = k % SIDE, j = (k / SIDE) | 0, here = this.cost[k];
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if ((!di && !dj) || i + di < 0 || j + dj < 0 || i + di >= SIDE || j + dj >= SIDE) continue;
        const next = k + dj * SIDE + di;
        if (!passable(next) || (di && dj && (!passable(k + di) || !passable(k + dj * SIDE)))) continue;
        const cost = here + (di && dj ? 1.414 : 1) * (this.toll[next] || 1);
        if (cost >= this.cost[next]) continue;
        this.cost[next] = cost;
        this.from[next] = k;
        heap.push(next, cost + Math.hypot(i + di - gx, j + dj - gz) * 0.8);
      }
    }
    if (this.cost[last] === Infinity) return null;
    const cells = [];
    for (let k = last; k !== -1; k = this.from[k]) cells.push(k);
    cells.reverse();
    const crossed = cells.filter((k) => this.chasm[k] && k !== first && k !== last);
    const points = this.smooth([{ x: start.x, z: start.z }, ...cells.slice(1, -1).map(cellCentre), { x: goal.x, z: goal.z }]).concat(tail.map(({ x, z }) => ({ x, z })));
    return { points, length: pathLength(points), crossing: crossed.length ? cellCentre(crossed[crossed.length >> 1]) : null };
  }

  smooth(points) {
    let p = resample(points, 5);
    for (let pass = 0; pass < 14; pass++) p = p.map((c, i) => (i === 0 || i === p.length - 1 ? c : { x: (p[i - 1].x + 2 * c.x + p[i + 1].x) / 4, z: (p[i - 1].z + 2 * c.z + p[i + 1].z) / 4 }));
    for (const c of p) { // stay on the crown of any stone bridge
      const b = STONE_BRIDGES.find((s) => Math.hypot(c.x - s.x, c.z - s.z) < s.half + 4);
      if (!b) continue;
      const cos = Math.cos(b.angle), sin = Math.sin(b.angle), dx = c.x - b.x, dz = c.z - b.z, along = dx * cos + dz * sin, off = dz * cos - dx * sin;
      if (Math.abs(off) < 12) { const keep = off * 0.15; c.x = b.x + cos * along - sin * keep; c.z = b.z + sin * along + cos * keep; }
    }
    return p;
  }

  /** When no cut is open, looks ahead one step at a time for when the sweeping shadow will make one. */
  scoutOpening(dt, from, goal, ridge) {
    this.scoutClock += dt;
    if (!goal || !ridge || this.scoutClock < 0.35) return;
    this.scoutClock = 0;
    this.scoutAt = this.scoutAt >= 150 ? 15 : this.scoutAt + 15;
    if (this.scoutAt === 15) { this.opening = this.scouted ?? null; this.scouted = null; }
    if (this.scouted) return;
    const cut = this.find(from, goal, { shadowOffset: this.scoutAt });
    if (cut?.crossing && cut.length < ridge.length * 0.85) this.scouted = { seconds: this.scoutAt, length: cut.length };
  }
}

class MinHeap {
  constructor() { this.items = []; }
  get size() { return this.items.length; }
  push(key, rank) {
    const a = this.items; let i = a.push({ key, rank }) - 1;
    while (i > 0) { const up = (i - 1) >> 1; if (a[up].rank <= a[i].rank) break; [a[up], a[i]] = [a[i], a[up]]; i = up; }
  }
  pop() {
    const a = this.items, best = a[0], last = a.pop();
    if (a.length) {
      a[0] = last;
      for (let i = 0; ;) { let m = i; for (const c of [2 * i + 1, 2 * i + 2]) if (c < a.length && a[c].rank < a[m].rank) m = c; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; }
    }
    return best.key;
  }
}

function cellCentre(k) { return { x: ((k % SIDE) + 0.5) * STEP - HALF, z: (((k / SIDE) | 0) + 0.5) * STEP - HALF }; }
function cellAt(x, z) { const c = (v) => Math.min(SIDE - 1, Math.max(0, Math.floor((v + HALF) / STEP))); return c(z) * SIDE + c(x); }

function pathLength(points) { return points.reduce((sum, p, i) => (i ? sum + Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z) : 0), 0); }

/** Evenly spaced points along a polyline; `up` is the height of any stretch that is flown. */
export function resample(points, gap) {
  const spot = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, up: (a.up ?? 0) * (1 - k) + (b.up ?? 0) * k });
  const out = [spot(points[0], points[0], 0)]; let owed = gap;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], l = Math.hypot(b.x - a.x, b.z - a.z);
    let at = owed;
    for (; at < l; at += gap) out.push(spot(a, b, at / l));
    owed = at - l;
  }
  out.push(spot(points[points.length - 1], points[0], 0));
  return out;
}
