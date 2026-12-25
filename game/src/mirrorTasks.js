// What there is to do: five Sun-Mirrors before dusk, twelve Shadow-Shrines, eighteen cairns, the routes on offer and the log of how you went.
import { CAIRN_SITES, SHRINE_SITES, THERMAL_SITES, chasmDistance, stoneBridgeAt } from './basinSites.js';
import { RoutePlanner } from './routePlanner.js';
import { RouteRibbon } from './routeRibbon.js';
import { bandUniforms } from './sundialShadow.js';

export const SHRINE_HOLD = 30; // seconds of pinned sun each Shadow-Shrine gives
export const CRUISE = 19; // metres a second, the pace every ride time is quoted at

export class MirrorTasks {
  constructor(paint, terrain, landmarks, shadow) {
    this.terrain = terrain;
    this.landmarks = landmarks;
    this.shadow = shadow;
    this.mirrors = landmarks.mirrors;
    this.group = new THREE.Group();
    this.shrines = SHRINE_SITES.map((s, i) => ({ ...s, index: i, y: terrain.brinkAt(s.x, s.z), known: false, opened: false }));
    this.cairns = CAIRN_SITES().map((s, i) => ({ ...s, index: i, y: terrain.brinkAt(s.x, s.z), lit: false }));
    this.thermals = THERMAL_SITES.map((s) => ({ ...s, y: terrain.brinkAt(s.x, s.z), active: true }));
    this.buildShrines(paint);
    this.buildCairns(paint);
    this.buildThermals();
    this.planner = new RoutePlanner(terrain, shadow);
    this.ribbon = new RouteRibbon(terrain);
    this.group.add(this.ribbon.mesh);
    this.reset();
  }

  reset() {
    this.mirrors.forEach((m) => this.landmarks.setLit(m, false));
    this.shrines.forEach((s) => { s.known = s.opened = false; });
    this.cairns.forEach((c) => { c.lit = false; });
    this.target = null;
    this.choice = 1;
    this.finished = null;
    this.events = [];
    this.routeAge = 99;
    this.routes = { cut: null, ridge: null, shrine: null };
    this.planner.opening = null;
    this.journey = []; // one entry per mirror: how its leg was really travelled
    this.leg = { glass: false, shrines: 0, saved: 0 };
    this.quote = 0;
    this.onGlass = false;
  }

  get litCount() { return this.mirrors.filter((m) => m.lit).length; }
  get openedCount() { return this.shrines.filter((s) => s.opened).length; }
  get cairnCount() { return this.cairns.filter((c) => c.lit).length; }
  /** The offered route being followed: the one chosen, or the best that exists while it does not. */
  get taking() { return ['', 'cut', 'ridge', 'shrine'].find((k, i) => i === this.choice && this.routes[k]) ?? (this.choice !== 2 && this.routes.cut ? 'cut' : 'ridge'); }
  get route() { return this.routes[this.taking]; }
  say(kind, text, detail = '') { this.events.push({ kind, text, detail }); }

  /** The place being steered for: a pinned waypoint, else the nearest unlit mirror as first chosen. */
  destination(from) {
    if (this.target?.mirror?.lit) this.target = null;
    if (!this.target) {
      const next = this.mirrors.filter((m) => !m.lit).sort((a, b) => Math.hypot(a.x - from.x, a.z - from.z) - Math.hypot(b.x - from.x, b.z - from.z))[0];
      if (next) this.target = { x: next.x, z: next.z, name: next.name, mirror: next };
    }
    return this.target;
  }

  pin(x, z) {
    const mirror = this.mirrors.find((m) => !m.lit && Math.hypot(m.x - x, m.z - z) < 42);
    const shrine = this.shrines.find((s) => s.known && !s.opened && Math.hypot(s.x - x, s.z - z) < 18);
    this.target = mirror ? { x: mirror.x, z: mirror.z, name: mirror.name, mirror } : shrine ? { x: shrine.x, z: shrine.z, name: 'Shadow-Shrine' } : { x, z, name: 'Waypoint' };
    this.routeAge = 99;
  }

  /** What E would do here, nearest first; null when it should board or dismount instead. */
  offerAt(position, onFoot) {
    const near = (thing, reach) => Math.hypot(thing.x - position.x, thing.z - position.z) < reach && Math.abs(thing.y - position.y) < 4;
    if (onFoot) {
      const mirror = this.mirrors.find((m) => !m.lit && near(m, 3.8));
      if (mirror) return { kind: 'mirror', mirror, shaded: this.shadow.freezes(mirror.x, mirror.z) };
      const shrine = this.shrines.find((s) => !s.opened && near(s, 4.2));
      if (shrine) return { kind: 'shrine', shrine, sealed: !this.shadow.unlocksShrine(shrine) };
    }
    const cairn = this.cairns.find((c) => !c.lit && near(c, onFoot ? 4 : 9));
    return cairn ? { kind: 'cairn', cairn } : null;
  }

  turnDial(mirror, dt) {
    if (this.shadow.freezes(mirror.x, mirror.z)) return;
    mirror.progress = Math.min(1, mirror.progress + dt / 2.4);
    if (mirror.progress < 1) return;
    this.landmarks.setLit(mirror, true);
    this.closeLeg(mirror);
    this.target = null;
    this.routeAge = 99;
    this.say('mirror', `${mirror.name} aligned`, this.litCount < 5 ? `${this.litCount} of 5 beams reach the Great Sundial` : 'All five beams meet');
    if (this.litCount === 5) this.finished = { won: true, after: 4.5 };
  }

  openShrine(shrine, skiff) {
    if (!this.shadow.unlocksShrine(shrine)) return;
    shrine.opened = shrine.known = true;
    this.shadow.hold += SHRINE_HOLD;
    this.leg.shrines += 1;
    this.routes.shrine = null;
    this.routeAge = 99;
    skiff.topSpeed += 0.7;
    this.say('shrine', `${RELICS[shrine.index]} recovered`, `Sun held for ${SHRINE_HOLD} s, skiff runs faster`);
  }

  lightCairn(cairn, skiff, surveyor) {
    cairn.lit = true;
    skiff.wind = surveyor.stamina = 1;
    const found = this.shrines.filter((s) => !s.known && Math.hypot(s.x - cairn.x, s.z - cairn.z) < 150);
    found.forEach((s) => { s.known = true; });
    this.say('cairn', `Cairn ${this.cairnCount} of 18 lit`, found.length ? `${found.length} Shadow-Shrine${found.length > 1 ? 's' : ''} marked on the atlas` : 'Wind and stamina restored');
  }

  /** Riding frozen glass is what makes a leg a Shadow Cut; it saves whatever the last quote on solid ground promised. */
  watchCrossing(p) {
    const drop = chasmDistance(p.x, p.z);
    if (drop > 2) this.onGlass = false;
    if (this.onGlass || drop > -3 || stoneBridgeAt(p.x, p.z) || !this.shadow.freezes(p.x, p.z)) return;
    this.onGlass = this.leg.glass = true;
    this.leg.saved += this.quote;
    this.quote = 0;
  }

  closeLeg(mirror) {
    this.journey.push({ name: mirror.name, ...this.leg });
    this.leg = { glass: false, shrines: 0, saved: 0 };
  }

  update(dt, traveller) {
    this.watchCrossing(traveller);
    const t = bandUniforms.uTime.value;
    for (const s of this.shrines) {
      if (!s.known && Math.hypot(s.x - traveller.x, s.z - traveller.z) < 45) { s.known = true; this.say('found', 'Shadow-Shrine found', 'It opens only while the shadow touches it'); }
      const awake = s.opened || this.shadow.unlocksShrine(s);
      s.glyph.material = awake ? this.glyphLit : this.glyphDark;
      s.halo.visible = awake;
      s.halo.position.y = 6.6 + 0.25 * Math.sin(t * 2 + s.index);
      s.halo.rotation.y = t * (s.opened ? 0.4 : 1.4);
    }
    for (const c of this.cairns) c.flame.visible = c.lit;
    for (const u of this.thermals) {
      u.active = !this.shadow.freezes(u.x, u.z);
      u.mesh.visible = u.active;
      u.rings.forEach((r, i) => { const k = (t * 0.28 + i / 4) % 1; r.position.y = k * 17; r.scale.setScalar(1 - k * 0.35); });
    }
    if (this.finished?.won && this.finished.after > 0) this.finished.after -= dt;
    if (!this.finished && this.shadow.secondsToDusk <= 0) this.finished = { won: false, after: 0 };
    this.routeAge += dt;
    if (this.routeAge > 1.4) this.plan(traveller);
    this.planner.scoutOpening(dt, traveller, this.target, this.routes.ridge);
  }

  plan(from) {
    this.routeAge = 0;
    const goal = this.destination(from);
    if (!goal) { this.routes = { cut: null, ridge: null, shrine: null }; this.ribbon.lay(null); return; }
    const ridge = this.planner.find(from, goal, { shadowOffset: null }), cut = this.planner.find(from, goal, { shadowOffset: 0 });
    this.routes.ridge = ridge;
    this.routes.cut = cut && cut.crossing && (!ridge || cut.length < ridge.length * 0.93) ? cut : null;
    if (this.routes.cut) this.routes.cut.secondsLeft = this.shadow.secondsLeftAt(cut.crossing.x, cut.crossing.z);
    if (this.routes.cut && ridge) this.routes.cut.saves = (ridge.length - cut.length) / CRUISE;
    if (chasmDistance(from.x, from.z) > 0) this.quote = this.routes.cut?.saves ?? 0;
    if (ridge) ridge.cairns = this.cairns.filter((c) => !c.lit && ridge.points.some((p) => Math.hypot(p.x - c.x, p.z - c.z) < 14)).length;
    this.routes.shrine = this.planShrineRun(from, goal);
    this.ribbon.lay(this.route);
  }

  /** The third call: swing by a shrine you have already found. `added` is what that really costs in seconds, waiting for its shade included. */
  planShrineRun(from, goal) {
    const metres = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    const offers = this.shrines.filter((s) => s.known && !s.opened && metres(s, goal) > 1)
      .map((s) => ({ shrine: s, detour: metres(from, s) + metres(s, goal), wait: this.shadow.secondsUntil(s.x, s.z, metres(from, s) / CRUISE) }))
      .filter((o) => o.wait < 40 && o.detour < metres(from, goal) * 2 + 120)
      .sort((a, b) => a.detour - b.detour);
    if (!offers.length) return null;
    const { shrine, wait } = offers[0];
    const there = this.planner.find(from, shrine, { shadowOffset: 0 }), onward = there && this.planner.find(shrine, goal, { shadowOffset: 0 });
    if (!onward) return null;
    const straight = (this.routes.cut ?? this.routes.ridge)?.length ?? 0, arrival = Math.max(there.length / CRUISE, wait) + onward.length / CRUISE;
    return { points: there.points.concat(onward.points.slice(1)), length: there.length + onward.length, shrine, wait, added: arrival - straight / CRUISE, crossing: there.crossing ?? onward.crossing };
  }

  buildShrines(paint) {
    this.glyphLit = paint.glow('#58fff0');
    this.glyphDark = paint.glow('#4d5b78');
    for (const s of this.shrines) {
      const f = paint.forge(), root = new THREE.Group();
      f.cyl(2.7, 3, 0.7, 8, '#c08a6a', 0, 0.2, 0).cyl(2, 2.2, 0.7, 8, '#e9c39a', 0, 0.7, 0).cyl(0.62, 1.15, 5, 4, '#514a78', 0, 3.4, 0, 0, Math.PI / 4).cyl(0.02, 0.88, 1.1, 4, '#7d74a6', 0, 6.4, 0, 0, Math.PI / 4);
      for (let i = 0; i < 4; i++) f.cyl(0.3, 0.45, 1.9, 5, '#8b7196', Math.cos(i * 1.571 + 0.78) * 2.3, 1.3, Math.sin(i * 1.571 + 0.78) * 2.3);
      root.add(f.build({ ink: 1 }));
      const marks = paint.forge();
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2, x = Math.sin(a), z = Math.cos(a);
        marks.box(0.3, 2.3, 0.1, '#fff', x * 0.68, 3.4, z * 0.68, 0, a, 0).box(0.72, 0.24, 0.1, '#fff', x * 0.64, 4.1, z * 0.64, 0, a, 0).box(0.72, 0.24, 0.1, '#fff', x * 0.76, 2.7, z * 0.76, 0, a, 0);
      }
      s.glyph = new THREE.Mesh(marks.geometry(), this.glyphDark);
      s.halo = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.13, 6, 4), this.glyphLit);
      s.halo.rotation.x = Math.PI / 2;
      root.add(s.glyph, s.halo);
      root.position.set(s.x, s.y, s.z);
      this.group.add(root);
      this.terrain.posts.push({ x: s.x, z: s.z, r: 1.5, top: s.y + 6 });
    }
  }

  buildCairns(paint) {
    const flame = new THREE.OctahedronGeometry(0.75), gold = paint.glow('#ffe27a');
    for (const c of this.cairns) {
      const f = paint.forge(), root = new THREE.Group();
      [[1.5, 0.75], [1.2, 0.65], [0.95, 0.6], [0.7, 0.5], [0.42, 0.42]].reduce((y, [r, h], i) => { f.cyl(r * 0.86, r, h, 7, i % 2 ? '#fff0cd' : '#d9623a', 0.1 * Math.sin(i * 2), y + h / 2, 0.1 * Math.cos(i * 3), 0, i); return y + h; }, 0);
      f.cyl(0.06, 0.08, 4.4, 5, '#7b3a2a', 0.95, 2.2, 0).box(0.05, 0.75, 1.5, '#1fb7b4', 0.95, 3.95, -0.75);
      root.add(f.build({ ink: 1 }));
      c.flame = new THREE.Mesh(flame, gold);
      c.flame.position.y = 3.7;
      root.add(c.flame);
      root.position.set(c.x, c.y, c.z);
      root.rotation.y = c.index * 1.3;
      this.group.add(root);
      this.terrain.posts.push({ x: c.x, z: c.z, r: 1.3, top: c.y + 3 });
    }
  }

  buildThermals() {
    const ring = new THREE.TorusGeometry(8, 0.24, 5, 36).rotateX(Math.PI / 2), gold = new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: 0.9, fog: false });
    const column = new THREE.CylinderGeometry(6, 8, 20, 28, 1, true).translate(0, 10, 0);
    const shimmer = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: bandUniforms.uTime },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float uTime; varying vec2 vUv; void main() { float s = step(0.62, fract(vUv.x * 14.0 + vUv.y * 0.9)) * step(0.35, fract(vUv.y * 2.0 - uTime * 0.8 + floor(vUv.x * 14.0) * 0.37)); gl_FragColor = vec4(1.0, 0.86, 0.42, (0.10 + 0.5 * s) * (1.0 - vUv.y)); }' });
    for (const u of this.thermals) {
      u.mesh = new THREE.Group();
      u.rings = Array.from({ length: 4 }, () => { const r = new THREE.Mesh(ring, gold); u.mesh.add(r); return r; });
      u.mesh.add(new THREE.Mesh(column, shimmer));
      u.mesh.position.set(u.x, u.y + 0.5, u.z);
      this.group.add(u.mesh);
    }
  }
}

const RELICS = ['Hourglass Shard', 'Brass Plumb', 'Salt Lens', 'Noon Coin', 'Surveyor\'s Seal', 'Dial Key', 'Amber Quill', 'Basalt Tooth', 'Copper Star', 'Glass Feather', 'Tide Bell', 'Last-Light Lamp'];
