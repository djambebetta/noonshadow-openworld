// Sailwing: over a thermal the sail swings flat into a wing and the whole skiff flies. It gives the player a third way to travel: one short hop over the chasm, paid for in Noonlight.
import { DEG } from './sundialShadow.js';

const APEX = 16, RANGE = 130; // metres up, and out over level ground: with the land's own fall, about 135
const SPEED = 22, CLEAR = 9; // metres a second, and the open ground a landing needs all round
const SUNLIT = { freezes: () => false }; // the wing never counts on glass

export class Sailwing {
  constructor(paint, skiff, terrain) {
    Object.assign(this, { skiff, terrain, wing: buildWing(paint) });
    skiff.body.add(this.wing);
    this.reset();
  }

  reset() { this.flying = false; this.spread = this.metresFlown = 0; }

  /** The live thermal under the skiff. Shade puts thermals out, so flight and glass never share a crossing. */
  thermalUnder(thermals) { const p = this.skiff.position; return thermals.find((t) => t.active && Math.hypot(t.x - p.x, t.z - p.z) < 9); }

  /** Metres above the land, the chasm counted as if healed. */
  get up() { return Math.round(this.glide.y - this.terrain.brinkAt(this.glide.x, this.glide.z)); }
  get climbing() { return this.flying && this.glide.gone < RANGE / 2; }

  /** Glides start at the thermal's heart, so the hop scouted is the hop flown; the skiff slides onto that line. */
  launch(thermal, heading) {
    const p = this.skiff.position;
    this.glide = { thermal, heading, x: thermal.x, y: thermal.y, z: thermal.z, gone: 0, asideX: p.x - thermal.x, asideZ: p.z - thermal.z };
    this.flying = true;
    this.skiff.turnRate = 0;
    this.skiff.tracks.lift();
  }

  /** Moves a glide along its arc. True once it meets the ground or tall masonry. */
  carry(g, metres) {
    const t = this.terrain;
    g.gone += metres;
    g.x += Math.sin(g.heading) * metres;
    g.z += Math.cos(g.heading) * metres;
    g.y = g.thermal.y + (4 * APEX * g.gone * (RANGE - g.gone)) / RANGE ** 2;
    g.crossed ||= t.isOpenChasm(g.x, g.z, SUNLIT);
    g.struck = t.posts.some((p) => p.r > 3 && g.y < p.top && Math.hypot(p.x - g.x, p.z - g.z) < p.r + 3);
    return g.struck || (g.gone > 6 && g.y <= t.roofAt(g.x, g.z));
  }

  /** Somewhere to set down: nothing struck, and no chasm or building within reach. */
  isSafe({ x, z, struck }) {
    const t = this.terrain;
    return !struck && [0, 1, 2, 3, 4, 5, 6, 7, 8].every((i) => {
      const r = i && CLEAR, px = x + Math.cos(i * 45 * DEG) * r, pz = z + Math.sin(i * 45 * DEG) * r;
      return !t.isOpenChasm(px, pz, SUNLIT) && t.roofAt(px, pz) - t.brinkAt(px, pz) < 0.6;
    });
  }

  /** Flies one step. Ends as 'landed', or 'returned' to its thermal for want of a safe place. */
  fly(dt, steer, shadow) {
    const { skiff, glide: g } = this, slide = Math.max(0, 1 - g.gone / 40);
    skiff.turnRate += (-0.6 * steer - skiff.turnRate) * Math.min(1, dt * 5);
    skiff.heading = g.heading += skiff.turnRate * dt;
    const down = this.carry(g, SPEED * dt);
    skiff.velocity.set(Math.sin(g.heading) * SPEED, Math.cos(g.heading) * SPEED);
    skiff.position.set(g.x + g.asideX * slide, g.y, g.z + g.asideZ * slide);
    skiff.root.position.copy(skiff.position);
    skiff.root.rotation.y = g.heading;
    skiff.body.rotation.set(g.gone / RANGE - 0.5, 0, -0.7 * skiff.turnRate);
    if (!down) return '';
    this.flying = false;
    if (!this.isSafe(g)) { skiff.place(g.thermal.x, g.thermal.z, g.heading, shadow); return 'returned'; }
    this.metresFlown += g.gone;
    skiff.settle(1, shadow);
    return 'landed';
  }

  /** Every hands-off glide that crosses a chasm and lands well, kept for the planner. */
  hops(thermals) {
    return this.scouted ??= thermals.flatMap((thermal) => Array.from({ length: 72 }, (_, i) => {
      const g = { thermal, heading: i * 5 * DEG, x: thermal.x, z: thermal.z, gone: 0, arc: [] };
      while (!this.carry(g, 1)) g.arc.push({ x: g.x, z: g.z, air: SPEED, up: g.y - this.terrain.roofAt(g.x, g.z) });
      return g;
    })).filter((g) => g.crossed && this.isSafe(g));
  }

  /** The sail falls open to both sides of the mast, and folds again on landing. */
  animate(dt) {
    this.spread += (this.flying - this.spread) * Math.min(1, dt * 7);
    this.wing.visible = this.spread > 0.04;
    this.skiff.sail.visible = !this.wing.visible;
    this.wing.children.forEach((half, i) => { half.rotation.z = (i ? 1.5 : -1.5) * (1 - this.spread); });
  }
}

/** Two swept halves in the sail's cream and crimson, hinged at the mast. */
function buildWing(paint) {
  const wing = new THREE.Group();
  wing.position.set(0, 5.4, 0.9);
  for (const side of [-1, 1]) {
    const forge = paint.forge(), at = (u, v) => [side * u * 8, 0.8 * Math.sin(u * 2.2) + 0.5 * Math.sin(v * 2.6), 3 - 3.4 * u * u - v * (4.8 - 2.9 * u)];
    for (let i = 0; i < 21; i++) {
      const rib = Math.floor(i / 3), u = rib / 7, v = (i % 3) / 3, w = u + 1 / 7, y = v + 1 / 3, panel = [at(u, v), at(u, y), at(w, v), at(w, v), at(u, y), at(w, y)];
      forge.add(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(panel.flat(), 3)), rib === 6 ? '#ff9a3c' : rib % 3 === 2 ? '#e2382f' : '#fff3d6');
    }
    const edge = new THREE.CatmullRomCurve3([[0, 1], [0, 0], [0.5, 0], [1, 0], [1, 1]].map(([u, v]) => new THREE.Vector3(...at(u, v))));
    wing.add(forge.add(new THREE.TubeGeometry(edge, 28, 0.1, 5), '#4a1f2c').build({ ink: 0, material: paint.cloth }));
  }
  return wing;
}
