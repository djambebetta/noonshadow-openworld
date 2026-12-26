// Sunroads: a lit mirror's beam fuses the chasm beneath it into a road of pale glass. They give the player lasting shortcuts, four in all, that change every ride after.
import { SHADOW_BAND_GLSL, bandUniforms } from './sundialShadow.js';

export const SUNROADS = 4;
const OUTSIDE = 215; // metres: a mirror nearer than this already stands inside the ring
const HALF_WIDTH = 8, SKIRT = 2.2, RISE = 0.45, GAP = 2;

export class BeamRoads {
  /** `lay` is the one door into the basin's list of crossings: it takes bearings and returns the roads laid along them. */
  constructor(terrain, paint, lay) {
    this.terrain = terrain;
    this.air = paint.air;
    this.lay = lay;
    this.group = new THREE.Group();
    this.count = 0;
  }

  /** Matches the roads to the mirrors: one for each that is lit outside the ring, none once a restart puts them out. */
  follow(mirrors) {
    for (const mesh of this.group.children) { mesh.geometry.dispose(); mesh.material.dispose(); }
    this.group.clear();
    const lit = mirrors.filter((m) => m.lit && Math.hypot(m.x, m.z) > OUTSIDE), roads = this.lay(lit.map((m) => Math.atan2(m.z, m.x)));
    roads.forEach((road, i) => this.group.add(this.buildRoad(road, lit[i].beam)));
    this.count = roads.length;
  }

  /** The glass sets from the mirror's lip inward, just as fast as the beam above it grows. */
  update() { for (const { material, userData } of this.group.children) material.uniforms.uSet.value = userData.beam.grow; }

  /** A deck that follows the brink, with a skirt down each side so it reads as a slab and not as paint. */
  buildRoad({ x, z, angle, half }, beam) {
    const cos = Math.cos(angle), sin = Math.sin(angle), position = [], span = [], index = [];
    const across = [[-1, -SKIRT, -1.3], [-1, 0, -1], [0, 0, 0], [1, 0, 1], [1, -SKIRT, 1.3]], steps = (half * 2) / GAP;
    for (let i = 0; i <= steps; i++) {
      const along = half - i * GAP;
      across.forEach(([side, drop, edge], j) => {
        const v = side * HALF_WIDTH, px = x + cos * along - sin * v, pz = z + sin * along + cos * v;
        position.push(px, this.terrain.brinkAt(px, pz) + RISE + drop, pz);
        span.push(i / steps, edge);
        if (i && j) { const k = i * across.length + j; index.push(k - 6, k - 5, k - 1, k - 1, k - 5, k); }
      });
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('aSpan', new THREE.Float32BufferAttribute(span, 2));
    geometry.setIndex(index);
    const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      uniforms: { ...bandUniforms, ...this.air, uSet: { value: 0 } }, side: THREE.DoubleSide, vertexShader: ROAD_VERTEX, fragmentShader: ROAD_FRAGMENT,
    }));
    mesh.userData.beam = beam;
    return mesh;
  }
}

const ROAD_VERTEX = `attribute vec2 aSpan; varying vec2 vSpan; varying vec3 vP;
  void main() { vSpan = aSpan; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/** Pale panes that ripple out from a bright seam, the line the beam drew. */
const ROAD_FRAGMENT = `${SHADOW_BAND_GLSL}
  uniform vec3 uAir; uniform float uSet; varying vec2 vSpan; varying vec3 vP;
  void main() {
    if (vSpan.x > uSet) discard;
    float edge = abs(vSpan.y), pane = vSpan.x * 12.0 + edge * 0.9, lip = fract(pane);
    vec3 glass = mix(vec3(0.80, 0.94, 0.90), vec3(0.95, 0.99, 0.94), mod(floor(pane), 2.0));
    glass = mix(vec3(1.0), glass, smoothstep(0.03, 0.09, lip));
    glass = mix(glass, vec3(1.0, 0.80, 0.36), smoothstep(0.30, 0.13, edge));
    glass = mix(glass, vec3(1.0, 1.0, 0.86), smoothstep(0.13, 0.08, edge) * (0.92 + 0.08 * sin(uTime * 3.0 - vSpan.x * 30.0)));
    glass = mix(glass, vec3(0.35, 0.22, 0.36), step(0.93, edge));
    glass = mix(glass, vec3(0.50, 0.74, 0.76), step(1.02, edge));
    glass = paintShadow(glass, vP);
    float far = 1.0 - exp(-pow(distance(cameraPosition, vP) * 0.00115, 2.0));
    gl_FragColor = vec4(mix(glass, uAir, far), 1.0);
  }`;
