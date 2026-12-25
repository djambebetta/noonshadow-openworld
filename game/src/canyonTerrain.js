// The ground you stand on: one deterministic heightfield, its painted biomes, the molten chasm and the glass that bridges it.
import { BIOMES, BRIDGE_WIDTH, HALF, LANDMARK_SITES, OVERLOOK, ROADS, SHRINE_SITES, STONE_BRIDGES, THERMAL_SITES, biomeAt, chasmDistance, roadDistance, stoneBridgeAt } from './basinSites.js';
import { fbm, makeCanvas, seeded, valueNoise } from './fieldKit.js';
import { CRACK_GLSL } from './paintedMaterials.js';
import { SHADOW_BAND_GLSL, bandUniforms, smoothstep } from './sundialShadow.js';

export class CanyonTerrain {
  constructor(paint) {
    this.paint = paint;
    this.group = new THREE.Group();
    this.solids = []; // walkable boxes, discs and terraces that landmarks add
    this.posts = []; // round obstacles: piers, boulders, pylons
    this.sampleHeights();
    this.paintWorldMaps();
    this.group.add(this.buildGround(), this.buildMoltenGlass(), this.buildShadowBridge(), this.buildCrystalFringe());
    this.group.add(this.buildStoneBridges());
    this.scatterProps();
  }

  sampleHeights() {
    const n = GRID + 1;
    this.heights = new Float32Array(n * n);
    this.brink = new Float32Array(n * n); // surface level as if the chasm were healed over
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = i * CELL - HALF, z = j * CELL - HALF, k = j * n + i;
        const surface = surfaceLevel(x, z);
        this.brink[k] = surface;
        this.heights[k] = surface - 26 * smoothstep(0.6, -5, chasmDistance(x, z));
      }
    }
  }

  lookup(field, x, z) {
    const n = GRID + 1;
    const fx = Math.min(GRID - 0.001, Math.max(0, (x + HALF) / CELL)), fz = Math.min(GRID - 0.001, Math.max(0, (z + HALF) / CELL));
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * n + i;
    const a = field[k], b = field[k + 1], c = field[k + n], d = field[k + n + 1];
    return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }

  heightAt(x, z) { return this.lookup(this.heights, x, z); }
  brinkAt(x, z) { return this.lookup(this.brink, x, z); }

  /** Level you can stand on: stone bridges and frozen glass carry you, open chasm does not. */
  groundAt(x, z, shadow) {
    if (chasmDistance(x, z) < 1) {
      if (stoneBridgeAt(x, z)) return this.brinkAt(x, z) + 0.45;
      if (shadow.freezes(x, z, -1)) return this.brinkAt(x, z) + 0.12;
    }
    return this.heightAt(x, z);
  }

  isOpenChasm(x, z, shadow) {
    return chasmDistance(x, z) < -0.8 && !stoneBridgeAt(x, z) && !shadow.freezes(x, z, -1);
  }

  /** Highest walkable solid under a traveller whose feet are at y; `wall` is set when something blocks the way. */
  footingAt(x, z, y, stepUp, shadow) {
    let ground = this.groundAt(x, z, shadow), wall = false;
    for (const s of this.solids) {
      if (!solidContains(s, x, z)) continue;
      if (s.top <= y + stepUp) ground = Math.max(ground, s.top);
      else wall = true;
    }
    return { ground, wall };
  }

  /** Topmost built surface: where painted routes lie as they climb stairs and terraces. */
  roofAt(x, z) {
    let top = this.brinkAt(x, z) + (stoneBridgeAt(x, z) ? 0.45 : 0);
    for (const s of this.solids) if (s.top > top && solidContains(s, x, z)) top = s.top;
    return top;
  }

  pushOut(position, radius) {
    let hit = false;
    for (const p of this.posts) {
      const dx = position.x - p.x, dz = position.z - p.z, reach = p.r + radius, d2 = dx * dx + dz * dz;
      if (d2 >= reach * reach || d2 < 1e-6 || position.y > p.top) continue;
      const d = Math.sqrt(d2);
      position.x = p.x + (dx / d) * reach;
      position.z = p.z + (dz / d) * reach;
      hit = true;
    }
    return hit;
  }

  /** One painting serves twice: `groundCanvas` colours the 3D basin, `atlasCanvas` is the same painting inked as a map. */
  paintWorldMaps() {
    const size = 1024, small = makeCanvas(size), inked = makeCanvas(size);
    const ground = small.getContext('2d').createImageData(size, size), atlas = small.getContext('2d').createImageData(size, size);
    const step = (HALF * 2) / size;
    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const x = (px + 0.5) * step - HALF, z = (py + 0.5) * step - HALF, k = (py * size + px) * 4;
        const h = this.brinkAt(x, z), tone = biomeColour(x, z, h);
        const d = chasmDistance(x, z);
        const slope = this.brinkAt(x + 3, z + 3) - this.brinkAt(x - 3, z - 3);
        const shade = Math.max(0.55, Math.min(1.25, 1 - slope * 0.045));
        const contour = Math.floor(h / 7) !== Math.floor(this.brinkAt(x + step, z + step) / 7) ? 0.62 : 1;
        for (let c = 0; c < 3; c++) {
          ground.data[k + c] = tone[c];
          atlas.data[k + c] = d < 0 ? MOLTEN[c] * (d > -2.5 ? 0.45 : 1) : tone[c] * shade * contour;
        }
        ground.data[k + 3] = atlas.data[k + 3] = 255;
      }
    }
    small.getContext('2d').putImageData(ground, 0, 0);
    inked.getContext('2d').putImageData(atlas, 0, 0);
    this.groundCanvas = makeCanvas(2048);
    this.groundCanvas.getContext('2d').drawImage(small, 0, 0, 2048, 2048);
    this.atlasCanvas = inked;
    drawRoads(this.groundCanvas, 1, true);
    drawRoads(this.atlasCanvas, 1.5, false);
  }

  buildGround() {
    const n = GRID + 1, count = n * n;
    const position = new Float32Array(count * 3), uv = new Float32Array(count * 2), depth = new Float32Array(count);
    for (let k = 0; k < count; k++) {
      const i = k % n, j = (k / n) | 0;
      position.set([i * CELL - HALF, this.heights[k], j * CELL - HALF], k * 3);
      uv.set([i / GRID, 1 - j / GRID], k * 2);
      depth[k] = this.brink[k] - this.heights[k];
    }
    const index = new Uint32Array(GRID * GRID * 6);
    for (let j = 0, q = 0; j < GRID; j++) {
      for (let i = 0; i < GRID; i++, q += 6) {
        const a = j * n + i;
        index.set([a, a + n, a + 1, a + 1, a + n, a + n + 1], q);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geometry.setAttribute('aDepth', new THREE.BufferAttribute(depth, 1));
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, this.paint.groundMaterial(this.groundCanvas));
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    return mesh;
  }

  /** Grid cells over the chasm, lifted to `offset` from the brink: the molten floor and the frozen span share it. */
  chasmSheet(offset, reach) {
    const position = [], along = [];
    const step = CELL;
    for (let j = 0; j < GRID; j++) {
      for (let i = 0; i < GRID; i++) {
        const x = i * step - HALF, z = j * step - HALF;
        if (chasmDistance(x + step / 2, z + step / 2) > reach) continue;
        const corner = (dx, dz) => { position.push(x + dx, this.brinkAt(x + dx, z + dz) + offset, z + dz); along.push(chasmDistance(x + dx, z + dz)); };
        corner(0, 0); corner(0, step); corner(step, 0);
        corner(step, 0); corner(0, step); corner(step, step);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('aBank', new THREE.Float32BufferAttribute(along, 1));
    return geometry;
  }

  buildMoltenGlass() {
    return new THREE.Mesh(this.chasmSheet(-3.2, 2), new THREE.ShaderMaterial({
      uniforms: { ...bandUniforms, ...this.paint.air },
      vertexShader: SHEET_VERTEX,
      fragmentShader: `${SHADOW_BAND_GLSL}${CRACK_GLSL}
        uniform vec3 uAir; varying vec3 vP; varying float vBank;
        void main() {
          vec2 drift = vec2(uTime * 0.25, uTime * 0.12);
          vec2 c = cracks(vP.xz * 0.16 + drift * 0.3);
          vec2 fine = cracks(vP.xz * 0.45 - drift * 0.4);
          vec3 glow = mix(vec3(1.0, 0.36, 0.06), vec3(1.0, 0.74, 0.20), smoothstep(0.02, 0.5, c.x));
          glow = mix(vec3(1.0, 0.95, 0.62), glow, smoothstep(0.0, 0.12, c.x));
          glow *= 0.86 + 0.2 * smoothstep(0.0, 0.2, fine.x);
          glow = mix(glow, vec3(0.72, 0.13, 0.05), smoothstep(-6.0, -1.0, vBank) * 0.6);
          glow = mix(glow, vec3(0.05, 0.30, 0.48), smoothstep(-1.0, 1.0, bandDepth(vP.xz)));
          float far = 1.0 - exp(-pow(distance(cameraPosition, vP) * 0.00115, 2.0));
          gl_FragColor = vec4(mix(glow, uAir, far), 1.0);
        }`,
    }));
  }

  buildShadowBridge() {
    const mesh = new THREE.Mesh(this.chasmSheet(0.06, 1.2), new THREE.ShaderMaterial({
      uniforms: { ...bandUniforms, ...this.paint.air },
      vertexShader: SHEET_VERTEX,
      side: THREE.DoubleSide,
      fragmentShader: `${SHADOW_BAND_GLSL}${CRACK_GLSL}
        uniform vec3 uAir; varying vec3 vP; varying float vBank;
        void main() {
          float depth = bandDepth(vP.xz);
          if (depth < 0.0) discard;
          vec2 big = cracks(vP.xz * 0.115);
          vec2 small = cracks(vP.xz * 0.36 + 7.0);
          vec3 ice = mix(vec3(0.02, 0.50, 0.66), vec3(0.13, 0.86, 0.84), big.y);
          ice = mix(ice, vec3(0.42, 0.98, 0.92), step(0.72, small.y) * 0.45);
          ice = mix(vec3(0.90, 1.0, 0.97), ice, smoothstep(0.02, 0.075, big.x));
          ice = mix(vec3(0.62, 1.0, 0.95), ice, 0.55 + 0.45 * smoothstep(0.02, 0.09, small.x));
          ice += 0.10 * sin(uTime * 1.4 + (vP.x + vP.z) * 0.12);
          ice = mix(vec3(0.93, 1.0, 0.96), ice, smoothstep(0.5, 1.5, depth));
          ice = mix(vec3(0.10, 0.12, 0.42), ice, smoothstep(0.2, 1.6, abs(vBank)));
          float far = 1.0 - exp(-pow(distance(cameraPosition, vP) * 0.00115, 2.0));
          gl_FragColor = vec4(mix(ice, uAir, far), 1.0);
        }`,
    }));
    mesh.name = 'shadow-bridge';
    return mesh;
  }

  /** Crystal shards that spring up along whichever edge of the band is crossing the chasm. */
  buildCrystalFringe() {
    const random = seeded(77), spots = [];
    while (spots.length < 2600) {
      const a = random() * Math.PI * 2, r = 160 + random() * 60 + (random() < 0.25 ? random() * 200 : 0);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (chasmDistance(x, z) < -0.5) spots.push([x, z]);
    }
    const shard = new THREE.ConeGeometry(0.75, 3.4, 5).toNonIndexed();
    shard.computeVertexNormals();
    const mesh = new THREE.InstancedMesh(shard, new THREE.ShaderMaterial({
      uniforms: { ...bandUniforms },
      vertexShader: `${SHADOW_BAND_GLSL} varying vec3 vN; varying float vH;
        void main() {
          vec3 root = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          float depth = bandDepth(root.xz);
          float grow = smoothstep(-0.4, 1.0, depth) * (1.0 - smoothstep(3.0, 6.0, depth));
          vec4 world = instanceMatrix * vec4(position * grow, 1.0);
          vN = mat3(instanceMatrix) * normal; vH = position.y;
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
      fragmentShader: `varying vec3 vN; varying float vH;
        void main() {
          float lit = dot(normalize(vN), normalize(vec3(-0.5, 0.5, 0.6)));
          vec3 c = lit > 0.35 ? vec3(0.86, 1.0, 0.96) : lit > -0.1 ? vec3(0.22, 0.88, 0.88) : vec3(0.08, 0.36, 0.66);
          gl_FragColor = vec4(c, 1.0);
        }`,
    }), spots.length);
    const m = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion();
    spots.forEach(([x, z], i) => {
      e.set((random() - 0.5) * 0.9, random() * 6, (random() - 0.5) * 0.9);
      const s = 0.55 + random() * 0.85;
      m.compose(new THREE.Vector3(x, this.brinkAt(x, z) + 0.7 * s, z), q.setFromEuler(e), new THREE.Vector3(s, s * (0.8 + random()), s));
      mesh.setMatrixAt(i, m);
    });
    mesh.frustumCulled = false;
    return mesh;
  }

  buildStoneBridges() {
    const forge = this.paint.forge();
    for (const b of STONE_BRIDGES) {
      const y = this.brinkAt(b.x, b.z), turn = -b.angle, cos = Math.cos(b.angle), sin = Math.sin(b.angle);
      const at = (u, v) => [b.x + cos * u - sin * v, b.z + sin * u + cos * v];
      for (let i = -b.half; i < b.half; i += 4) {
        const [x, z] = at(i + 2, 0), top = this.brinkAt(x, z);
        forge.box(3.9, 1.6, BRIDGE_WIDTH * 2, (i / 4) & 1 ? '#e9c797' : '#dcb380', x, top - 0.4, z, 0, turn, 0);
      }
      for (const side of [-1, 1]) {
        for (let i = -b.half; i <= b.half; i += 6) {
          const [x, z] = at(i, side * BRIDGE_WIDTH);
          forge.box(1.3, 3, 1.3, '#b5653c', x, this.brinkAt(x, z) + 0.9, z, 0, turn, 0);
        }
        const [x, z] = at(0, side * BRIDGE_WIDTH);
        forge.box(b.half * 2, 0.6, 0.7, '#f6dfb2', x, y + 1.3, z, 0, turn, 0);
      }
      const [px, pz] = at(0, 0);
      forge.cyl(3.4, 4.6, 26, 6, '#a4532f', px, y - 14, pz);
    }
    return forge.build({ ink: 1 });
  }

  scatterProps() {
    const random = seeded(4021);
    const kinds = {
      spire: { list: [], shape: (f) => { f.cyl(0.5, 1.7, 4.4, 6, '#c8683a', 0, 1.9, 0); f.cyl(1.15, 1.35, 0.9, 6, '#f0b26a', 0.05, 3.2, 0); f.cyl(0.9, 1.2, 1.4, 5, '#9a4528', 1.8, 0.5, 0.5); } },
      quill: { list: [], shape: (f) => { for (let i = 0; i < 9; i++) f.cyl(0.02, 0.2, 2.3, 4, i % 3 ? '#4f9a80' : '#8cc39a', Math.sin(i * 2.4) * 0.5, 0.9, Math.cos(i * 2.4) * 0.5, Math.cos(i * 2.4) * 0.6, 0, -Math.sin(i * 2.4) * 0.6); f.cyl(0.34, 0.12, 0.7, 6, '#e8483f', 0, 2.5, 0); f.cyl(0.07, 0.1, 2.4, 5, '#47806c', 0, 1.2, 0); } },
      salt: { list: [], shape: (f) => { f.cyl(0.02, 0.8, 3, 5, '#fffaf0', 0, 1.3, 0, 0.15, 0, 0.1); f.cyl(0.02, 0.55, 2, 5, '#dff1ee', 0.8, 0.8, 0.2, 0, 0, -0.5); f.cyl(0.02, 0.5, 1.6, 5, '#f7dcd0', -0.6, 0.6, 0.5, 0.5, 0, 0.4); } },
      basalt: { list: [], shape: (f) => { [[0, 0, 4.6], [1.1, 0.5, 3.2], [-1, 0.7, 2.5], [0.3, -1.1, 1.9], [-0.9, -0.7, 3.6]].forEach(([x, z, h], i) => f.cyl(0.68, 0.72, h, 6, i & 1 ? '#5a3044' : '#6e3c4a', x, h / 2 - 0.4, z)); } },
      brush: { list: [], shape: (f) => { for (let i = 0; i < 6; i++) f.cyl(0.03, 0.14, 1.1, 4, i & 1 ? '#d9983d' : '#b9672c', Math.sin(i) * 0.3, 0.4, Math.cos(i) * 0.3, Math.cos(i) * 0.8, 0, -Math.sin(i) * 0.8); } },
    };
    for (let tries = 0; tries < 5200; tries++) {
      const x = (random() * 2 - 1) * 425, z = (random() * 2 - 1) * 425, r = Math.hypot(x, z);
      const roll = random(), size = 0.7 + random() * random() * 1.6;
      if (r > 425 || r < 92 || chasmDistance(x, z) < 5 || roadDistance(x, z) < 7 || nearSite(x, z, 4)) continue;
      const slope = Math.abs(this.heightAt(x + 2, z) - this.heightAt(x - 2, z)) + Math.abs(this.heightAt(x, z + 2) - this.heightAt(x, z - 2));
      if (slope > 2.6) continue;
      const kind = roll < 0.3 ? 'brush' : { 'Ochre Mesa': roll < 0.6 ? 'quill' : 'spire', 'Brass Ridge': roll < 0.7 ? 'spire' : 'quill', 'Salt Flats': 'salt', 'Cinder Badlands': 'basalt', 'Glass Chasm': 'spire', 'Sundial Plaza': 'quill' }[biomeAt(x, z)];
      if (kind !== 'brush' && random() < 0.55) continue;
      if (kind !== 'brush' && kind !== 'quill' && (roadDistance(x, z) < 15 || (chasmDistance(x, z) < 60 && roadDistance(x, z) < 42))) continue; // keep the fords' vistas open
      kinds[kind].list.push([x, z, size, random() * 6.28]);
      if (kind !== 'brush' && kind !== 'quill') this.posts.push({ x, z, r: 1.5 * size, top: this.heightAt(x, z) + 4 * size });
    }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    for (const kind of Object.values(kinds)) {
      const forge = this.paint.forge();
      kind.shape(forge);
      const group = forge.build({ ink: 0.8, instances: kind.list.length });
      kind.list.forEach(([x, z, s, turn], i) => {
        m.compose(new THREE.Vector3(x, this.heightAt(x, z), z), q.setFromAxisAngle(up, turn), new THREE.Vector3(s, s, s));
        for (const mesh of group.children) mesh.setMatrixAt(i, m);
      });
      this.group.add(group);
    }
  }
}

function nearSite(x, z, extra) {
  return [...LANDMARK_SITES, OVERLOOK, ...SHRINE_SITES.map((s) => ({ ...s, calm: 7 })), ...THERMAL_SITES.map((s) => ({ ...s, calm: 9 }))]
    .some((s) => Math.hypot(x - s.x, z - s.z) < (s.calm ?? 14) * 0.8 + extra);
}

/** 1 where people built or drive (kept level), 0 in open country (free to rise into mesas). */
function calmness(x, z) {
  let calm = smoothstep(26, 10, roadDistance(x, z));
  for (const s of LANDMARK_SITES) calm = Math.max(calm, smoothstep(s.calm + 24, s.calm, Math.hypot(x - s.x, z - s.z)));
  for (const s of [...SHRINE_SITES, ...THERMAL_SITES]) calm = Math.max(calm, smoothstep(30, 14, Math.hypot(x - s.x, z - s.z)));
  return Math.max(calm, smoothstep(58, 26, Math.hypot(x - OVERLOOK.x, z - OVERLOOK.z)));
}

function surfaceLevel(x, z) {
  const r = Math.hypot(x, z);
  let h = 7 + 9 * (fbm(x * 0.0055 + 3, z * 0.0055 + 9) - 0.5) + 0.7 * (valueNoise(x * 0.05, z * 0.05) - 0.5);
  h += (9 - h) * smoothstep(120, 60, r);
  const wild = (1 - calmness(x, z)) * smoothstep(228, 262, r) * smoothstep(2, 22, chasmDistance(x, z));
  if (wild > 0) {
    const f = fbm(x * 0.0105 + 11, z * 0.0105 + 27), east = smoothstep(-40, 40, x), south = smoothstep(-40, 40, z);
    const lift = 1 - 0.88 * (1 - east) * south; // salt flats stay flat
    h += lift * wild * (15 * smoothstep(0.5, 0.545, f) + 13 * smoothstep(0.585, 0.62, f) + 12 * smoothstep(0.67, 0.7, f));
    h += wild * east * south * 5 * Math.abs(Math.sin(x * 0.07 + 2 * Math.sin(z * 0.05)));
    h += wild * (1 - south) * 1.1 * Math.sin((x + z * 0.6) * 0.16);
  }
  const wall = r + 14 * (valueNoise(x * 0.03, z * 0.03) - 0.5);
  return h + 20 * smoothstep(418, 427, wall) + 18 * smoothstep(436, 445, wall) + 16 * smoothstep(456, 468, wall);
}

function biomeColour(x, z, h) {
  const tone = BIOMES.find((b) => b.name === biomeAt(x, z)).colour;
  const blotch = valueNoise(x * 0.045, z * 0.045), fleck = valueNoise(x * 0.4, z * 0.4);
  const v = (blotch > 0.6 ? 1.05 : blotch < 0.36 ? 0.92 : 1) * (0.96 + 0.07 * fleck) * (h > 17 ? 1.06 : 1);
  return tone.map((c) => Math.min(255, c * v));
}

function drawRoads(canvas, widen, ruts) {
  const g = canvas.getContext('2d'), k = canvas.width / (HALF * 2);
  g.lineCap = g.lineJoin = 'round';
  const trace = (road) => { g.beginPath(); for (const p of road.points) g.lineTo((p.x + HALF) * k, (p.z + HALF) * k); g.stroke(); };
  const lay = (width, colour, dash = []) => { g.lineWidth = width * k * widen; g.strokeStyle = colour; g.setLineDash(dash.map((d) => d * k)); for (const road of ROADS) trace(road); };
  lay(9.5, '#8c4426');
  lay(8, '#ffe3ae');
  if (ruts) { lay(4.6, '#eec184'); lay(3.1, '#ffe9bd'); lay(0.5, '#c67a3e', [3, 4]); }
  g.setLineDash([]);
  // the plaza is the Sundial's own dial face: rings and hour lines cut into the ground, out to the chasm's lip
  g.strokeStyle = '#a5562f';
  for (const [r, w] of [[46, 1.3], [66, 1.3], [88, 2.4], [142, 1.6], [150, 3.2]]) { g.lineWidth = w * k; g.beginPath(); g.arc(HALF * k, HALF * k, r * k, 0, 7); g.stroke(); }
  const hourLine = (a, from, to, w) => {
    g.lineWidth = w * k;
    g.beginPath();
    for (const r of [from, to]) g.lineTo((HALF + Math.cos(a) * r) * k, (HALF + Math.sin(a) * r) * k);
    g.stroke();
  };
  for (let i = 0; i < 24; i++) {
    hourLine((i * Math.PI) / 12, 46, 88, i % 2 ? 0.7 : 1.6);
    hourLine((i * Math.PI) / 12, i % 2 ? 128 : 104, 142, i % 2 ? 1.6 : 3);
  }
}

function solidContains(s, x, z) {
  const dx = x - s.x, dz = z - s.z;
  if (s.hx) {
    const c = Math.cos(s.turn), n = Math.sin(s.turn);
    return Math.abs(dx * c - dz * n) < s.hx && Math.abs(dx * n + dz * c) < s.hz;
  }
  const r = Math.hypot(dx, dz);
  if (r > s.r || r < (s.inner ?? 0)) return false;
  return !s.gap || Math.cos(Math.atan2(dx, dz) - s.gapAt) < s.gap;
}

const CELL = 3, GRID = (HALF * 2) / CELL;
const MOLTEN = [255, 132, 30];

const SHEET_VERTEX = `attribute float aBank; varying vec3 vP; varying float vBank;
  void main() { vP = position; vBank = aBank; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
