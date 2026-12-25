// What the skiff leaves behind it: two runner tracks pressed into the sand, and the dust that rises off them.
import { chasmDistance } from './basinSites.js';
import { smoothstep } from './sundialShadow.js';

/** The last stretch of runner marks, as a ring of ground-hugging quads. Drifting scrubs them wide. */
export class RunnerTracks {
  constructor(terrain, size = 420) {
    this.terrain = terrain;
    this.size = size;
    this.next = 0;
    this.last = null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(size * 18), 3));
    const ink = new THREE.MeshBasicMaterial({ color: '#4a1424', transparent: true, opacity: 0.62, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
    this.mesh = new THREE.Mesh(g, ink);
    this.mesh.frustumCulled = false;
  }

  clear() { this.last = null; this.mesh.geometry.attributes.position.array.fill(0); this.mesh.geometry.attributes.position.needsUpdate = true; }
  lift() { this.last = null; }

  press(position, heading, wide) {
    if (chasmDistance(position.x, position.z) < 3) { this.last = null; return; }
    if (this.last && Math.hypot(position.x - this.last.x, position.z - this.last.z) < 0.9) return;
    const cos = Math.cos(heading), sin = Math.sin(heading), half = wide ? 0.42 : 0.27;
    const edge = (off) => { const x = position.x + cos * off - sin * 2.6, z = position.z - sin * off - cos * 2.6; return [x, this.terrain.brinkAt(x, z) + 0.07, z]; };
    const now = [-2.05, 2.05].map((side) => [edge(side - half), edge(side + half)]);
    const points = this.mesh.geometry.attributes.position;
    if (this.last) now.forEach(([c, d], i) => {
      const [a, b] = this.last.edges[i];
      points.array.set([...a, ...b, ...c, ...c, ...b, ...d], this.next * 18);
      this.next = (this.next + 1) % this.size;
      points.needsUpdate = true;
    });
    this.last = { x: position.x, z: position.z, edges: now };
  }
}

/** A fixed pool of round, hard-edged puffs: dust off the runners, sparks off a drift. */
export class DustTrail {
  constructor(size = 260) {
    this.size = size;
    this.next = 0;
    this.seed = 7;
    this.life = new Float32Array(size);
    this.motion = new Float32Array(size * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(size * 3), 3));
    g.setAttribute('aPuff', new THREE.BufferAttribute(new Float32Array(size * 2), 2)); // life, spark
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: `attribute vec2 aPuff; varying vec2 vPuff; void main() { vPuff = aPuff; vec4 at = modelViewMatrix * vec4(position, 1.0);
        float size = aPuff.y > 0.5 ? 0.28 : (0.45 + 1.15 * (1.0 - aPuff.x)) * smoothstep(0.0, 0.3, aPuff.x); gl_PointSize = aPuff.x <= 0.0 ? 0.0 : min(64.0, size * 720.0 / -at.z) * smoothstep(8.0, 19.0, -at.z); gl_Position = projectionMatrix * at; }`,
      fragmentShader: `varying vec2 vPuff; void main() { vec2 p = gl_PointCoord - 0.5; float r = length(p); if (r > 0.5) discard;
        vec3 c = vPuff.y > 0.5 ? vec3(1.0, 0.88, 0.35) : (p.y > 0.12 ? vec3(0.90, 0.62, 0.40) : vec3(1.0, 0.87, 0.66));
        gl_FragColor = vec4(c, vPuff.y > 0.5 ? 1.0 : 0.92); }`,
    }));
    this.points.frustumCulled = false;
  }

  random() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }

  puff(x, y, z, vx, vz, spark) {
    const i = this.next, r = () => this.random() - 0.5;
    this.next = (i + 1) % this.size;
    this.life[i] = 1;
    this.motion.set([vx + r() * 2.6, 1.1 + this.random() * 1.6 + (spark ? 3 : 0), vz + r() * 2.6], i * 3);
    this.points.geometry.attributes.position.array.set([x, y, z], i * 3);
    this.points.geometry.attributes.aPuff.array[i * 2 + 1] = spark ? 1 : 0;
  }

  update(dt) {
    const p = this.points.geometry.attributes.position, a = this.points.geometry.attributes.aPuff;
    for (let i = 0; i < this.size; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] = Math.max(0, this.life[i] - dt * 0.9);
      for (let k = 0; k < 3; k++) p.array[i * 3 + k] += this.motion[i * 3 + k] * dt;
      this.motion[i * 3 + 1] -= dt * (a.array[i * 2 + 1] ? 8 : 0.9);
      a.array[i * 2] = this.life[i];
    }
    p.needsUpdate = a.needsUpdate = true;
  }
}
