// The chosen route painted on the ground, and arched through the air for a Sky Lift: a glowing ribbon whose chevrons run toward the goal.
import { resample } from './routePlanner.js';
import { bandUniforms } from './sundialShadow.js';

export class RouteRibbon {
  constructor(terrain) {
    this.terrain = terrain;
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
      uniforms: { uTime: bandUniforms.uTime }, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
      vertexShader: 'attribute vec2 aRun; varying vec2 vRun; void main() { vRun = aRun; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uTime; varying vec2 vRun; void main() {
        float edge = abs(vRun.x), chevron = fract((vRun.y - edge * 2.2) / 7.0 - uTime * 0.55);
        vec3 c = mix(vec3(1.0, 0.66, 0.08), vec3(1.0, 0.95, 0.62), step(0.62, chevron));
        c = mix(c, vec3(0.44, 0.13, 0.14), step(0.80, edge));
        gl_FragColor = vec4(c, 1.0); }`,
    }));
    this.mesh.frustumCulled = false;
  }

  lay(route) {
    this.mesh.visible = Boolean(route) && route.length > 8;
    if (!this.mesh.visible) return;
    const p = resample(route.points, 2), position = [], run = [], index = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l;
      for (const s of [-1, 0, 1]) {
        const x = p[i].x + nx * s * 1.45, z = p[i].z + nz * s * 1.45;
        position.push(x, this.terrain.roofAt(x, z) + 0.2 + p[i].up, z);
        run.push(s, i * 2);
      }
      if (i) { const k = i * 3; index.push(k - 3, k, k - 2, k - 2, k, k + 1, k - 2, k + 1, k - 1, k - 1, k + 1, k + 2); }
    }
    this.mesh.geometry.dispose();
    const g = this.mesh.geometry = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('aRun', new THREE.Float32BufferAttribute(run, 2));
    g.setIndex(index);
  }
}
