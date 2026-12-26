// A low chase camera: far enough back to frame the horizon, springy enough to feel the skiff's weight.
import { angleBetween } from './fieldKit.js';

export class ChaseCamera {
  constructor(terrain) {
    this.terrain = terrain;
    this.camera = new THREE.PerspectiveCamera(58, 1.6, 0.3, 4000);
    this.yaw = 0;
    this.orbitYaw = this.orbitPitch = 0;
    this.sincePeek = 9;
    this.focus = new THREE.Vector3();
    this.reach = 12;
    this.shake = 0;
    this.staged = null; // a fixed framing set by the shot gallery
  }

  peek(dx, dy) {
    this.orbitYaw -= dx * 0.005;
    this.orbitPitch = Math.max(-0.35, Math.min(0.95, this.orbitPitch + dy * 0.004));
    this.sincePeek = 0;
  }

  snapTo(position, heading) { this.focus.copy(position); this.yaw = heading; this.orbitYaw = this.orbitPitch = 0; }
  lookAhead() { this.orbitYaw = this.orbitPitch = 0; }
  glanceAt({ x, z }) { this.orbitYaw = angleBetween(this.yaw, Math.atan2(x - this.focus.x, z - this.focus.z)); this.orbitPitch = -0.3; }
  bump(strength) { this.shake = Math.max(this.shake, strength); }
  /** The way the view faces on the ground, which is what W means on foot. */
  get facing() { return this.yaw + this.orbitYaw; }

  follow(dt, { position, heading, speed, mounted, boosting, flying }, time) {
    if (this.staged) { this.frameStage(); return; }
    this.sincePeek += dt;
    if (mounted) {
      this.yaw += angleBetween(this.yaw, heading) * Math.min(1, dt * 3.2);
      if (this.sincePeek > 1.4 && speed > 3) { this.orbitYaw *= Math.exp(-dt * 2.2); this.orbitPitch *= Math.exp(-dt * 2.2); }
    } else if (speed > 1 && this.sincePeek > 1.8) this.yaw += angleBetween(this.facing, heading) * Math.min(1, dt * 0.7) * (Math.cos(heading - this.facing) > -0.4 ? 1 : 0);
    this.reach += ((mounted ? 13.5 + speed * 0.1 : 7.6) - this.reach) * Math.min(1, dt * 2.6);
    this.rise = (this.rise ?? 0) + ((flying ? 5 : 0) - (this.rise ?? 0)) * Math.min(1, dt * 2.6); // above the wing, so the land beneath stays in view
    const lift = this.rise + (mounted ? 5.6 : 3.1), yaw = this.facing, pitch = this.orbitPitch;
    this.focus.x += (position.x - this.focus.x) * Math.min(1, dt * 14);
    this.focus.z += (position.z - this.focus.z) * Math.min(1, dt * 14);
    this.focus.y += (position.y - this.focus.y) * Math.min(1, dt * 7);
    const flat = Math.cos(pitch) * this.reach, at = this.camera.position;
    at.set(this.focus.x - Math.sin(yaw) * flat, this.focus.y + lift + Math.sin(pitch) * this.reach, this.focus.z - Math.cos(yaw) * flat);
    at.y = Math.max(at.y, this.terrain.brinkAt(at.x, at.z) + 1.3);
    this.shake = Math.max(0, this.shake - dt * 2.4);
    at.y += Math.sin(time * 61) * this.shake * 0.35;
    at.x += Math.sin(time * 47) * this.shake * 0.25;
    this.camera.lookAt(this.focus.x + Math.sin(yaw) * 14, this.focus.y + (mounted ? 5 : 3.2) - pitch * 5, this.focus.z + Math.cos(yaw) * 14);
    this.widen(boosting || flying ? 70 : 60 + Math.min(4, speed * 0.12), dt);
  }

  widen(fov, dt) { this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 3); this.camera.updateProjectionMatrix(); }
  stage(eye, target, fov) { this.staged = { eye, target, fov }; this.frameStage(); }
  /** While the atlas is open the vista slides into the space left beside it. Over the Journey Report, `crown` is brought into the strip of sky above the page. */
  makeRoom(beside, crown) {
    const w = window.innerWidth, h = window.innerHeight;
    if (this.camera.view?.enabled) this.camera.clearViewOffset();
    if (beside) this.camera.setViewOffset(w, h, w * 0.36, 0, w, h);
    else if (crown) {
      this.camera.updateMatrixWorld();
      const { y, z } = crown.clone().project(this.camera);
      if (z < 1) this.camera.setViewOffset(w, h, 0, ((1 - y) / 2 - 0.075) * h, w, h);
    }
  }

  frameStage() {
    const { eye, target, fov } = this.staged;
    this.camera.position.set(...eye);
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(...target);
  }
}
