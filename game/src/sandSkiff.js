// The Sand-Skiff: hull, billowing sail and rudder, wind-driven handling, thermals, drift and dust.
import { DustTrail, RunnerTracks } from './sandWake.js';

export class SandSkiff {
  constructor(paint, terrain, noonlight) {
    this.terrain = terrain;
    this.noonlight = noonlight; // what boosting spends
    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector2(); // world x, z
    this.heading = 0;
    this.turnRate = 0;
    this.lift = 0; // seconds of free boost left from a thermal
    this.topSpeed = 23;
    this.boosting = this.drifting = this.crashed = false;
    this.lean = this.pitch = 0;
    this.buildModel(paint);
    this.dust = new DustTrail();
    this.tracks = new RunnerTracks(terrain);
    this.heel = 0; // 0..1 how hard the wind leans on the sail
  }

  get speed() { return this.velocity.length(); }
  get forwardSpeed() { return this.velocity.x * Math.sin(this.heading) + this.velocity.y * Math.cos(this.heading); }

  buildModel(paint) {
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    const hull = paint.forge(), terracotta = '#e0552f', cream = '#fff0cd', brass = '#ffc53d', wood = '#8a3f2b';
    // hull: a tapered dart lofted from five ribs
    const ribs = [[-3.2, 0.95, 0.95, 1.5], [-1.6, 1.3, 0.7, 1.35], [0.4, 1.28, 0.62, 1.25], [2.4, 0.85, 0.72, 1.35], [4.7, 0.08, 1.35, 1.75]];
    for (let i = 0; i < 4; i++) {
      const [a, b] = [ribs[i], ribs[i + 1]], P = (r, s, top) => [s * r[1] * (top ? 1 : 0.55), top ? r[3] : r[2], r[0]];
      const quad = (p, q, r, s, colour) => hull.add(facets([...outward(p, q, r), ...outward(r, q, s)]), colour);
      quad(P(a, 1, 0), P(b, 1, 0), P(a, 1, 1), P(b, 1, 1), terracotta);
      quad(P(b, -1, 0), P(a, -1, 0), P(b, -1, 1), P(a, -1, 1), terracotta);
      quad(P(a, 1, 1), P(b, 1, 1), P(a, -1, 1), P(b, -1, 1), i === 1 || i === 2 ? wood : cream);
      quad(P(a, -1, 0), P(b, -1, 0), P(a, 1, 0), P(b, 1, 0), wood);
      if (i === 0) quad(P(a, -1, 0), P(a, 1, 0), P(a, -1, 1), P(a, 1, 1), brass);
    }
    for (const s of [-1, 1]) {
      hull.box(0.16, 0.16, 5.4, brass, s * 1.22, 1.5, -0.4, 0, -s * 0.02);
      hull.box(0.28, 0.22, 6.6, wood, s * 2.05, 0.18, 0.1).box(0.28, 0.2, 1.2, brass, s * 2.05, 0.46, 3.7, -0.5);
      for (const z of [-1.9, 1.6]) hull.box(1.5, 0.15, 0.24, brass, s * 1.55, 0.66, z, 0, 0, -s * 0.62);
      hull.box(0.5, 0.36, 0.5, '#1fb7b4', s * 0.8, 1.66, -2.6);
    }
    hull.cyl(0.1, 0.15, 8.4, 7, wood, 0, 5.2, 0.9).ball(0.24, brass, 0, 9.5, 0.9).box(1.1, 0.75, 0.24, wood, 0, 1.75, -1.75);
    hull.cyl(0.08, 0.08, 4.6, 6, brass, 0, 2.62, -1.25, Math.PI / 2 - 0.06).ring(0.42, 0.07, brass, 0, 2.05, 0.1, -0.5, 0, 0, 16);
    this.body.add(hull.build({ ink: 1.25 }));

    this.sail = new THREE.Group();
    this.sail.position.set(0, 2.75, 0.85);
    this.sail.add(sailCloth(paint, -4.5, 6.4, 6, true));
    this.jib = sailCloth(paint, 3.5, 5, 4, false);
    this.sail.add(this.jib);
    const pennant = paint.forge();
    pennant.add(facets([[0, 0.35, 0], [0, -0.35, 0], [0.12, 0, -2]]), '#1fb7b4');
    this.pennant = pennant.build({ ink: 0, material: paint.cloth });
    this.pennant.position.set(0, 9.2, 0.9);
    const rudder = paint.forge();
    rudder.box(0.14, 1.3, 0.8, '#1fb7b4', 0, 0.7, -0.45).box(0.18, 0.18, 1, brass, 0, 1.4, -0.3);
    this.rudder = rudder.build({ ink: 1 });
    this.rudder.position.set(0, 0, -3.2);
    this.seat = new THREE.Group();
    this.seat.position.set(0, 1.1, -1.1);
    this.body.add(this.sail, this.pennant, this.rudder, this.seat);
    this.root.add(this.body);
  }

  place(x, z, heading, shadow) {
    this.position.set(x, this.terrain.groundAt(x, z, shadow), z);
    this.heading = heading;
    this.velocity.set(0, 0);
    this.heel = 0;
    this.tracks.lift();
    this.settle(1, shadow);
  }

  /** Weighty wind-sled handling: thrust along the hull, grip across it, gravity down the slope. */
  drive(dt, control, shadow, thermals) {
    const sin = Math.sin(this.heading), cos = Math.cos(this.heading);
    const ground = (x, z) => this.terrain.groundAt(x, z, shadow);
    this.drifting = control.brake && this.speed > 6;
    const thermal = thermals.find((t) => t.active && Math.hypot(t.x - this.position.x, t.z - this.position.z) < 9);
    if (thermal) { if (this.lift < 2.5) this.caughtThermal = true; this.lift = 3.5; }
    this.lift = Math.max(0, this.lift - dt);
    this.boosting = control.boost && control.throttle > 0 && (this.lift > 0 || this.noonlight.amount > (this.boosting ? 0 : 5)); // free on a thermal; else an empty sail refills a little first

    const top = this.topSpeed * (this.boosting ? 1.5 : 1) * (this.lift ? 1.28 : 1);
    let along = this.velocity.x * sin + this.velocity.y * cos, across = this.velocity.x * cos - this.velocity.y * sin;
    const push = control.throttle > 0 ? 15 * (this.boosting ? 1.7 : 1) * Math.max(0, 1 - along / top) : control.throttle < 0 ? (along > 0.5 ? -20 : -7 * Math.max(0, 1 + along / 7)) : 0;
    const slope = (ground(this.position.x + sin * 2.5, this.position.z + cos * 2.5) - ground(this.position.x - sin * 2.5, this.position.z - cos * 2.5)) / 5;
    along += (push - slope * 11 - along * (0.16 + (this.drifting ? 0.55 : 0))) * dt;
    across *= Math.exp(-dt * (this.drifting ? 1.1 : 5.2));

    const authority = Math.min(1, Math.abs(along) / 7) * (1.5 - 0.5 * Math.min(1, Math.abs(along) / 34)) * Math.sign(along || 1);
    const wanted = -control.steer * authority * (this.drifting ? 1.75 : 1.12);
    this.turnRate += (wanted - this.turnRate) * Math.min(1, dt * 5);
    this.heading += this.turnRate * dt;
    this.velocity.set(along * sin + across * cos, along * cos - across * sin);
    this.advance(dt, shadow);
    this.heel += (Math.min(1, this.speed / 26) * (this.boosting ? 1 : 0.6) - this.heel) * Math.min(1, dt * 2.5);
    this.settle(dt, shadow);
    this.raiseDust(dt);
    this.tracks.press(this.position, this.heading, this.drifting);
  }

  advance(dt, shadow) {
    const from = this.position, before = this.speed;
    const blocked = (x, z) => {
      const reach = 2.2, l = this.speed || 1, ahead = [x + (this.velocity.x / l) * reach, z + (this.velocity.y / l) * reach];
      if (this.terrain.isOpenChasm(ahead[0], ahead[1], shadow) && !this.terrain.isOpenChasm(from.x, from.z, shadow)) return true;
      const rise = this.terrain.groundAt(ahead[0], ahead[1], shadow) - this.terrain.groundAt(x - (this.velocity.x / l), z - (this.velocity.y / l), shadow);
      return rise > 3 || this.terrain.footingAt(ahead[0], ahead[1], from.y, 0.45, shadow).wall;
    };
    const nx = from.x + this.velocity.x * dt, nz = from.z + this.velocity.y * dt;
    this.crashed = false;
    if (!blocked(nx, nz)) { from.x = nx; from.z = nz; }
    else if (!blocked(nx, from.z)) { from.x = nx; this.velocity.y *= -0.15; this.velocity.x *= 0.94; }
    else if (!blocked(from.x, nz)) { from.z = nz; this.velocity.x *= -0.15; this.velocity.y *= 0.94; }
    else this.velocity.multiplyScalar(-0.28);
    if (this.terrain.pushOut(from, 1.7)) this.velocity.multiplyScalar(0.9);
    if (before > 7 && this.speed < before * 0.72) this.crashed = true;
  }

  /** Follows the ground with sprung pitch and leans into turns. */
  settle(dt, shadow) {
    const { x, z } = this.position, sin = Math.sin(this.heading), cos = Math.cos(this.heading), g = (a, b) => this.terrain.groundAt(a, b, shadow);
    const nose = g(x + sin * 2.6, z + cos * 2.6), tail = g(x - sin * 2.6, z - cos * 2.6), port = g(x + cos * 1.8, z - sin * 1.8), starboard = g(x - cos * 1.8, z + sin * 1.8);
    const ease = Math.min(1, dt * 9), level = Math.max(g(x, z), (nose + tail) / 2);
    this.position.y += (level - this.position.y) * Math.min(1, dt * 16);
    this.pitch += (-Math.atan2(nose - tail, 5.2) - this.pitch) * ease;
    const carve = Math.max(-0.16, Math.min(0.16, this.turnRate * this.speed * 0.008));
    this.lean += (Math.atan2(port - starboard, 3.6) - carve - 0.3 * this.heel - this.lean) * ease;
    this.root.position.copy(this.position);
    this.root.rotation.set(0, this.heading, 0);
    this.body.rotation.set(this.pitch, 0, this.lean, 'YXZ');
  }

  animate(time, dt) {
    const fill = Math.min(1, this.speed / 24), snap = this.boosting ? 1.3 : 1;
    this.billow = (this.billow ?? 0.5) + ((0.35 + 0.75 * fill) * snap - (this.billow ?? 0.5)) * Math.min(1, dt * 6);
    this.sail.scale.x = this.billow + 0.05 * Math.sin(time * 9) * (0.4 + fill);
    this.sail.rotation.y = -0.85 - this.turnRate * 0.35;
    this.pennant.rotation.set(0.1 * Math.sin(time * 7), 0.35 * Math.sin(time * 5), 0);
    this.rudder.rotation.y = this.turnRate * 0.5;
    this.seat.position.set(-1.35 * this.heel, 1.1 + 0.55 * this.heel, -1.1 - 0.5 * this.heel); // the surveyor hikes out to windward
    this.seat.rotation.z = 0.3 * this.heel;
    this.dust.update(dt);
  }

  raiseDust(dt) {
    const amount = this.speed < 4 ? 0 : (this.drifting ? 95 : this.boosting ? 60 : 30) * dt;
    this.dustOwed = (this.dustOwed ?? 0) + amount;
    while (this.dustOwed > 1) {
      this.dustOwed -= 1;
      const side = this.dust.random() < 0.5 ? -2 : 2, back = -2.6 - this.dust.random() * 1.6, sin = Math.sin(this.heading), cos = Math.cos(this.heading);
      this.dust.puff(this.position.x + sin * back + cos * side, this.position.y + 0.3, this.position.z + cos * back - sin * side, this.velocity.x * 0.22, this.velocity.y * 0.22, this.drifting && this.dust.random() < 0.35);
    }
  }
}

/** Raw triangles, for shapes no primitive gives. */
export function facets(corners) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(corners.flat(), 3));
  return g;
}

/** Orders a triangle so it faces away from the hull's keel line. */
function outward(a, b, c) {
  const [p, q, r] = [a, b, c].map((v) => new THREE.Vector3(...v)), normal = q.clone().sub(p).cross(r.clone().sub(p)), middle = p.clone().add(q).add(r).divideScalar(3);
  return normal.dot(middle.sub(new THREE.Vector3(0, 1.08, Math.max(-2.4, Math.min(2, middle.z))))) < 0 ? [a, c, b] : [a, b, c];
}

/** A triangular sail in cream and crimson panels, bellied out along x. */
function sailCloth(paint, foot, height, panels, main) {
  const forge = paint.forge(), rows = 10;
  const at = (u, v) => { const reach = foot * u * (1 - v); return [Math.sin(Math.PI * Math.min(1, u * 0.86 + 0.07)) * Math.sin(Math.PI * (0.12 + v * 0.8)) * 1.5 * (1 - v * 0.5), v * height + (main ? 0.5 * u * (1 - v) : 0), reach]; };
  for (let j = 0; j < rows; j++) for (let i = 0; i < panels; i++) {
    const a = at(i / panels, j / rows), b = at((i + 1) / panels, j / rows), c = at(i / panels, (j + 1) / rows), d = at((i + 1) / panels, (j + 1) / rows);
    const colour = main ? (j === 3 || j === 4 || j === 7 ? '#e2382f' : '#fff3d6') : (j < 4 ? '#ff9a3c' : '#fff3d6');
    forge.add(facets(j === rows - 1 ? [a, b, c] : [a, b, c, c, b, d]), colour);
  }
  const group = forge.build({ ink: 0, material: paint.cloth });
  group.children[0].receiveShadow = false;
  const edge = new THREE.CatmullRomCurve3(Array.from({ length: 11 }, (_, j) => new THREE.Vector3(...at(1, j / 10)))), trim = paint.forge();
  trim.add(new THREE.TubeGeometry(edge, 16, 0.075, 5), '#4a1f2c');
  group.add(trim.build({ ink: 0 }));
  return group;
}
