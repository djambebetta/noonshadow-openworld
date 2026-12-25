// The Surveyor on foot: hat, scarf and brass compass pack, a weighted stride, jumping, climbing, and boarding the skiff.
import { angleBetween } from './fieldKit.js';

export class SurveyorFoot {
  constructor(paint, terrain) {
    this.terrain = terrain;
    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.heading = 0;
    this.stamina = 1;
    this.grounded = true;
    this.mounted = false;
    this.stride = 0;
    this.reach = 0; // 0..1 arms raised to a dial
    this.buildModel(paint);
  }

  get speed() { return Math.hypot(this.velocity.x, this.velocity.z); }

  buildModel(paint) {
    const cream = '#fff0cf', coat = '#1f8f96', deep = '#17616f', skin = '#a8633f', leather = '#7b3a2a', brass = '#ffc53d', scarf = '#ee4a30';
    this.root = new THREE.Group();
    this.figure = new THREE.Group();
    this.torso = new THREE.Group();
    this.torso.position.y = 0.95;
    const body = paint.forge();
    body.cyl(0.25, 0.34, 0.72, 8, coat, 0, 0.32, 0).cyl(0.36, 0.44, 0.34, 8, coat, 0, -0.1, 0).cyl(0.35, 0.35, 0.09, 8, leather, 0, 0.06, 0).box(0.14, 0.12, 0.06, brass, 0, 0.06, 0.34);
    body.cyl(0.3, 0.34, 0.2, 9, scarf, 0, 0.74, 0.02).ball(0.2, skin, 0, 0.98, 0.02, 1, 1.12, 1).box(0.34, 0.09, 0.1, '#33212e', 0, 1.02, 0.17).box(0.12, 0.07, 0.04, '#43d6cf', 0.08, 1.02, 0.225).box(0.12, 0.07, 0.04, '#43d6cf', -0.08, 1.02, 0.225);
    body.cyl(0.66, 0.7, 0.055, 18, cream, 0, 1.14, 0.02, 0.05).cyl(0.2, 0.27, 0.27, 12, cream, 0, 1.28, 0).cyl(0.275, 0.285, 0.08, 12, scarf, 0, 1.19, 0.005);
    body.box(0.5, 0.58, 0.24, leather, 0, 0.36, -0.36).box(0.54, 0.13, 0.28, '#c9743f', 0, 0.7, -0.36).cyl(0.21, 0.21, 0.09, 16, brass, 0, 0.36, -0.52, Math.PI / 2).cyl(0.15, 0.15, 0.03, 16, cream, 0, 0.36, -0.575, Math.PI / 2).box(0.04, 0.2, 0.03, scarf, 0, 0.36, -0.6, 0, 0, 0.6);
    body.cyl(0.09, 0.09, 0.66, 8, '#f0b26a', 0, 0.84, -0.38, 0, 0, Math.PI / 2);
    this.torso.add(body.build({ ink: 0.85 }));
    const limb = (parts) => { const joint = new THREE.Group(), f = paint.forge(); parts(f); joint.add(f.build({ ink: 0.8 })); return joint; };
    this.arms = [-1, 1].map((s) => { const arm = limb((f) => f.cyl(0.085, 0.1, 0.58, 7, coat, 0, -0.27, 0).cyl(0.11, 0.1, 0.12, 7, cream, 0, -0.52, 0).ball(0.085, leather, 0, -0.63, 0)); arm.position.set(s * 0.33, 0.6, 0); this.torso.add(arm); return arm; });
    this.legs = [-1, 1].map((s) => { const leg = limb((f) => f.cyl(0.14, 0.11, 0.52, 7, deep, 0, -0.24, 0).cyl(0.13, 0.12, 0.38, 7, leather, 0, -0.64, 0).box(0.19, 0.14, 0.36, leather, 0, -0.88, 0.07)); leg.position.set(s * 0.16, 0.95, 0); this.figure.add(leg); return leg; });
    this.scarf = [];
    let parent = this.torso;
    for (let i = 0; i < 5; i++) {
      const joint = new THREE.Group(), f = paint.forge();
      f.box(0.24 - i * 0.02, 0.05, 0.36, i % 2 ? '#ff7a45' : scarf, 0, 0, -0.17);
      joint.add(f.build({ ink: 0.6 }));
      joint.position.set(i ? 0 : 0.16, i ? 0 : 0.76, i ? -0.33 : -0.16);
      parent.add(joint);
      this.scarf.push(joint);
      parent = joint;
    }
    this.figure.add(this.torso);
    this.figure.scale.setScalar(1.25);
    this.root.add(this.figure);
  }

  place(x, z, heading, shadow, y = 1e3) {
    this.position.set(x, this.terrain.footingAt(x, z, y, 0, shadow).ground, z);
    this.velocity.set(0, 0, 0);
    this.heading = heading;
    this.root.position.copy(this.position);
    this.root.rotation.y = heading;
  }

  walk(dt, control, cameraYaw, shadow) {
    const wishX = control.steer, wishZ = control.throttle, wish = Math.min(1, Math.hypot(wishX, wishZ));
    this.sprinting = control.boost && wish > 0 && this.stamina > 0.02;
    this.stamina = Math.min(1, Math.max(0, this.stamina + dt * (this.sprinting ? -0.13 : 0.2)));
    const pace = (this.sprinting ? 10.5 : 5.8) * wish, sin = Math.sin(cameraYaw), cos = Math.cos(cameraYaw);
    const toX = wish ? ((wishZ * sin - wishX * cos) / Math.hypot(wishX, wishZ)) * pace : 0, toZ = wish ? ((wishZ * cos + wishX * sin) / Math.hypot(wishX, wishZ)) * pace : 0;
    const grip = Math.min(1, dt * (this.grounded ? (wish ? 8 : 11) : 2));
    this.velocity.x += (toX - this.velocity.x) * grip;
    this.velocity.z += (toZ - this.velocity.z) * grip;
    if (wish) this.heading += angleBetween(this.heading, Math.atan2(toX, toZ)) * Math.min(1, dt * 10);
    if (control.jump && this.grounded) { this.velocity.y = 7.6; this.grounded = false; }

    this.step(this.velocity.x * dt, 0, shadow);
    this.step(0, this.velocity.z * dt, shadow);
    this.terrain.pushOut(this.position, 0.45);
    const { ground } = this.terrain.footingAt(this.position.x, this.position.z, this.position.y, 1.3, shadow);
    this.velocity.y -= 21 * dt;
    this.position.y += this.velocity.y * dt;
    if (this.position.y <= ground || (this.grounded && this.position.y - ground < 0.7 && this.velocity.y <= 0)) {
      this.position.y += (ground - this.position.y) * (this.position.y < ground ? Math.min(1, dt * 22) : 1);
      this.velocity.y = 0;
      this.grounded = true;
    } else this.grounded = false;
    this.root.position.copy(this.position);
    this.root.rotation.y = this.heading;
  }

  step(dx, dz, shadow) {
    const x = this.position.x + dx, z = this.position.z + dz, { ground, wall } = this.terrain.footingAt(x, z, this.position.y, 1.3, shadow);
    const run = Math.hypot(dx, dz) || 1, climb = (ground - this.position.y) / run;
    if (wall || (this.grounded && ground - this.position.y > 1.3) || (climb > 2.4 && ground - this.position.y > 0.3 && !this.terrain.solids.some((s) => Math.abs(s.top - ground) < 0.01))) { if (dx) this.velocity.x = 0; else this.velocity.z = 0; return; }
    this.position.x = x;
    this.position.z = z;
  }

  board(skiff) {
    this.mounted = true;
    skiff.seat.add(this.root);
    this.root.position.set(0, 0, 0);
    this.root.rotation.y = 0;
  }

  dismount(skiff, scene, shadow) {
    this.mounted = false;
    scene.add(this.root);
    const cos = Math.cos(skiff.heading), sin = Math.sin(skiff.heading), clear = (s) => !this.terrain.isOpenChasm(skiff.position.x + cos * 3.4 * s, skiff.position.z - sin * 3.4 * s, shadow);
    const side = clear(1) ? 1 : -1;
    this.place(skiff.position.x + cos * 3.4 * side, skiff.position.z - sin * 3.4 * side, skiff.heading, shadow, skiff.position.y + 1.5);
  }

  /** Stride, bob, reach and scarf: everything about how the figure moves, nothing about where. */
  animate(time, dt, windSpeed) {
    const pace = this.mounted ? 0 : this.speed;
    this.stride += pace * dt * 1.55;
    const swing = Math.min(1, pace / 5) * (this.sprinting ? 0.95 : 0.65), s = Math.sin(this.stride) * swing;
    if (this.mounted) {
      this.figure.position.y = -0.5;
      this.legs.forEach((leg) => leg.rotation.set(-1.35, 0, 0));
      this.arms.forEach((arm, i) => arm.rotation.set(-0.9 + (i ? 0.45 : 0), 0, (i ? 1 : -1) * 0.18));
      this.torso.rotation.set(0.1 + Math.min(0.2, windSpeed * 0.006), 0, 0);
    } else if (!this.grounded) {
      this.legs[0].rotation.x = -0.7; this.legs[1].rotation.x = 0.5;
      this.arms.forEach((arm, i) => arm.rotation.set(-0.5, 0, i ? 0.9 : -0.9));
    } else {
      this.figure.position.y = Math.abs(Math.cos(this.stride)) * 0.09 * swing;
      this.legs[0].rotation.set(s, 0, 0); this.legs[1].rotation.set(-s, 0, 0);
      this.arms.forEach((arm, i) => arm.rotation.set((i ? s : -s) * 0.9 * (1 - this.reach) - 1.75 * this.reach + (i ? 0.25 : -0.1) * this.reach * Math.sin(time * 3), 0, (i ? 0.1 : -0.1)));
      this.torso.rotation.set(0.05 + swing * 0.2, s * 0.12, 0);
    }
    const flow = Math.min(1, windSpeed / 14);
    this.scarf.forEach((joint, i) => {
      joint.rotation.x = i ? 0.10 * (1 - flow) + 0.24 * Math.sin(time * (5 + 6 * flow) - i * 0.95) : -0.55 + 0.6 * flow;
      joint.rotation.y = 0.2 * Math.sin(time * 3.1 - i * 0.7);
    });
  }
}
