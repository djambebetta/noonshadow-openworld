// Everything that pulls the eye forward: sky, far mesas, the colossal Great Sundial, five landmarks and their light beams.
import { LANDMARK_SITES, OVERLOOK } from './basinSites.js';
import { seeded } from './fieldKit.js';
import { bandUniforms } from './sundialShadow.js';

export class HorizonLandmarks {
  constructor(paint, terrain) {
    this.paint = paint;
    this.terrain = terrain;
    this.group = new THREE.Group();
    this.mirrors = [];
    this.sky = buildSky();
    this.farMesas = buildFarMesas();
    this.group.add(this.sky, this.farMesas, this.buildGreatSundial(), this.buildOverlook());
    const builders = { gate: buildBasaltGate, viaduct: buildViaductArch, observatory: buildBrassObservatory, windmill: buildWindmillCistern, amphitheater: buildSaltAmphitheater };
    for (const site of LANDMARK_SITES) this.raise(site, builders[site.id]);
  }

  /** Builds one landmark in local space (+z faces the Great Sundial) and registers what a traveller can climb. */
  raise(site, build) {
    const y = this.terrain.brinkAt(site.x, site.z), yaw = Math.atan2(-site.x, -site.z);
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    const at = (lx, lz) => ({ x: site.x + lx * cos + lz * sin, z: site.z - lx * sin + lz * cos });
    const forge = this.paint.forge(), group = new THREE.Group();
    const place = {
      forge, group, paint: this.paint,
      step: (w, h, d, colour, lx, top, lz) => {
        forge.box(w, h, d, colour, lx, top - h / 2, lz);
        this.terrain.solids.push({ ...at(lx, lz), turn: yaw, hx: w / 2, hz: d / 2, top: y + top });
      },
      terrace: (inner, r, top, gap, lx = 0, lz = 0) => this.terrain.solids.push({ ...at(lx, lz), r, inner, top: y + top, gap, gapAt: yaw }),
      post: (lx, lz, r, height = 40) => this.terrain.posts.push({ ...at(lx, lz), r, top: y + height }),
      mirror: (lx, top, lz, approach) => { place.dial = { lx, top, lz, approach: approach.map(([ax, az]) => at(ax, az)) }; },
    };
    build(place);
    group.add(forge.build({ ink: 1.25 }));
    group.position.set(site.x, y, site.z);
    group.rotation.y = yaw;
    this.group.add(group);

    const { lx, top, lz } = place.dial, spot = at(lx, lz);
    const pylon = this.buildMirrorPylon();
    pylon.root.position.set(spot.x, y + top, spot.z);
    pylon.root.rotation.y = Math.atan2(-spot.x, -spot.z);
    this.group.add(pylon.root);
    this.terrain.posts.push({ ...spot, r: 0.9, top: y + top + 5 });
    const eye = new THREE.Vector3(spot.x, y + top + 5.6, spot.z);
    const beam = this.buildBeam(eye);
    this.group.add(beam.root);
    this.mirrors.push({ id: site.id, name: site.name, x: spot.x, y: y + top, z: spot.z, site, approach: place.dial.approach, spin: group.userData.spin, pylon, beam, lit: false, progress: 0 });
  }

  buildGreatSundial() {
    const forge = this.paint.forge(), group = new THREE.Group(), y = this.terrain.brinkAt(0, 0);
    const stone = ['#f1c98d', '#dc9a5c', '#c26a3c'];
    // stepped dial plinth
    [[44, 1.4], [37, 2.8], [31, 4.4], [24, 7]].forEach(([r, top], i) => {
      forge.cyl(r, r + 1.2, 3, 24, i % 2 ? '#c9743f' : '#f0cd96', 0, top - 1.5, 0);
      this.terrain.solids.push({ x: 0, z: 0, r, top: y + top });
    });
    // the leaning spire, lofted in carved courses with brass collars and turquoise inlay
    const courses = 13, lean = (h) => -0.13 * h + 7;
    for (let i = 0; i < courses; i++) {
      const h0 = 7 + (i * 98) / courses, h1 = 7 + ((i + 1) * 98) / courses, mid = (h0 + h1) / 2;
      const w0 = 14.5 * (1 - (h0 - 7) / 106) + 0.6, w1 = 14.5 * (1 - (h1 - 7) / 106) + 0.6;
      const body = new THREE.CylinderGeometry(w1, w0, h1 - h0, 4, 1);
      body.rotateY(Math.PI / 4);
      const shear = new THREE.Matrix4();
      shear.elements[4] = -0.13; // x slides as y climbs, so each course follows the lean
      forge.add(body, stone[i % 3], new THREE.Matrix4().makeTranslation(lean(mid), mid, 0).multiply(shear));
      if (i % 3 === 2) forge.box(w1 * 1.62, 1.5, w1 * 1.62, '#ffc53d', lean(h1), h1, 0);
      if (i % 2 === 1 && i < 11) for (const side of [-1, 1]) forge.box(w0 * 0.42, (h1 - h0) * 0.72, 0.5, '#1fb7b4', lean(mid), mid, side * (w0 + w1) * 0.36), forge.box(0.5, (h1 - h0) * 0.72, w0 * 0.42, '#1fb7b4', lean(mid) + side * (w0 + w1) * 0.36, mid, 0);
    }
    forge.cyl(0.02, 1.9, 8, 4, '#ffd65c', lean(108), 108.5, 0);
    // flying buttresses root the spire to the dial
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      forge.box(4, 34, 8, '#b85d36', Math.cos(a) * 18 + 5, 17, Math.sin(a) * 18, 0, -a + Math.PI / 2, 0);
      forge.box(5, 2.4, 9, '#ffc53d', Math.cos(a) * 18 + 5, 34.5, Math.sin(a) * 18, 0, -a + Math.PI / 2, 0);
    }
    // hour stones around the plaza
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6 + Math.PI / 12, x = Math.cos(a) * 77, z = Math.sin(a) * 77, tall = i % 3 ? 7 : 12;
      forge.cyl(1, 1.9, tall, 4, i % 3 ? '#d98a52' : '#f3cf9a', x, tall / 2, z, 0, -a, 0);
      forge.box(2, 0.7, 2, '#ffc53d', x, tall - 0.6, z, 0, -a, 0);
      this.terrain.posts.push({ x, z, r: 1.8, top: y + tall });
    }
    group.add(forge.build({ ink: 1.6, cast: false }));

    // armillary sun-rings
    this.rings = [[41, 1.7, 56, 0.42, '#ffbf36'], [31, 1.35, 59, -0.5, '#ff8f3a'], [21, 1.1, 84, 0.3, '#ffd65c']].map(([r, tube, h, tilt, colour], i) => {
      const f = this.paint.forge();
      f.ring(r, tube, colour, 0, 0, 0, Math.PI / 2);
      f.ring(r - tube * 1.9, tube * 0.35, '#8a3b2b', 0, 0, 0, Math.PI / 2);
      for (let k = 0; k < 12; k++) f.box(tube * 2.6, tube * 2.6, tube * 1.4, k % 3 ? '#c9743f' : '#1fb7b4', Math.cos((k * Math.PI) / 6) * r, 0, Math.sin((k * Math.PI) / 6) * r, 0, (-k * Math.PI) / 6, 0);
      const ring = f.build({ ink: 1.5, cast: false });
      ring.position.set(lean(h), h, 0);
      ring.rotation.set(tilt, 0, tilt * 0.8);
      ring.userData = { tilt, speed: 0.05 * (i % 2 ? -1 : 1) };
      group.add(ring);
      return ring;
    });

    this.tip = new THREE.Vector3(lean(110), y + 110, 0);
    this.crown = buildCrown();
    this.crown.position.set(this.tip.x, 110, 0);
    group.add(this.crown);
    group.position.y = y;
    return group;
  }

  buildOverlook() {
    const forge = this.paint.forge(), y = this.terrain.brinkAt(OVERLOOK.x, OVERLOOK.z);
    forge.cyl(1.1, 1.8, 6, 5, '#c9743f', OVERLOOK.x + 9, y + 3, OVERLOOK.z + 7);
    forge.ring(2.1, 0.32, '#ffc53d', OVERLOOK.x + 9, y + 7.6, OVERLOOK.z + 7, 0, 0.8, 0, 24);
    this.terrain.posts.push({ x: OVERLOOK.x + 9, z: OVERLOOK.z + 7, r: 1.8, top: y + 6 });
    return forge.build({ ink: 1.1 });
  }

  /** Stone post, brass yoke and a polished sun-mirror that swings up to face the gnomon as it is aligned. */
  buildMirrorPylon() {
    const root = new THREE.Group(), post = this.paint.forge(), dish = this.paint.forge();
    post.cyl(0.8, 1.25, 2, 6, '#8d4a3c', 0, 1, 0).cyl(0.35, 0.5, 2.6, 6, '#d9983d', 0, 3, 0);
    post.ring(2.75, 0.2, '#b5652f', 0, 5.6, 0, 0, 0, 0, 32).box(0.5, 0.5, 6, '#b5652f', 0, 4.2, 0, 0, Math.PI / 2, 0);
    post.cyl(0.95, 0.95, 0.22, 16, '#ffd65c', 0, 1.35, -1.15, 1.15);
    for (let i = 0; i < 6; i++) post.box(0.16, 0.9, 0.16, '#7d3a2c', Math.cos((i * Math.PI) / 3) * 0.95, 1.35 + Math.sin((i * Math.PI) / 3) * 0.86, -1.25);
    dish.cyl(2.35, 2.35, 0.3, 28, '#ffc53d', 0, 0, 0, Math.PI / 2);
    const mirror = dish.build({ ink: 1 });
    mirror.children[0].receiveShadow = false;
    for (const side of [-1, 1]) { // polished faces that hold their own light
      const face = new THREE.Mesh(new THREE.CircleGeometry(2.05, 32), this.paint.glow('#fff1b8')), glint = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 3.5), this.paint.glow('#ffffff')), boss = new THREE.Mesh(new THREE.RingGeometry(1.35, 1.55, 32), this.paint.glow('#ffb53a'));
      face.position.z = side * 0.17; boss.position.z = side * 0.19; glint.position.set(0.55, 0.2, side * 0.21); glint.rotation.z = -0.6 * side;
      for (const part of [face, glint, boss]) { if (side < 0) part.rotation.y = Math.PI; mirror.add(part); }
    }
    mirror.position.y = 5.6;
    root.add(post.build({ ink: 1 }), mirror);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(3.3, 0.13, 6, 40), this.paint.glow('#fff0a8'));
    halo.position.y = 5.6;
    halo.visible = false;
    root.add(halo);
    return { root, mirror, halo };
  }

  buildBeam(from) {
    const root = new THREE.Group(), span = this.tip.clone().sub(from), length = span.length();
    const core = new THREE.CylinderGeometry(0.55, 0.55, length, 8, 1, true), sheath = new THREE.CylinderGeometry(1.7, 1.7, length, 12, 1, true);
    root.add(new THREE.Mesh(sheath, beamMaterial('#ffb21e', 0.62)), new THREE.Mesh(core, beamMaterial('#fff7cf', 1)));
    root.position.copy(from).addScaledVector(span, 0.5);
    root.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), span.normalize());
    root.visible = false;
    return { root, grow: 0, from, span, length };
  }

  setLit(mirror, lit, instantly = false) {
    mirror.lit = lit;
    mirror.progress = lit ? 1 : 0;
    mirror.beam.grow = lit && instantly ? 1 : 0;
    this.crown.userData.level = this.mirrors.filter((m) => m.lit).length;
  }

  update(dt, shadow, camera) {
    const dusk = shadow.duskAmount, alt = shadow.sunAltitude;
    this.sky.position.copy(camera.position);
    this.farMesas.position.set(camera.position.x * 0.55, 0, camera.position.z * 0.55);
    const sky = this.sky.material.uniforms;
    sky.uSun.value.set(-shadow.dirX * Math.cos(alt), Math.sin(alt), -shadow.dirZ * Math.cos(alt));
    sky.uDusk.value = dusk;
    this.farMesas.children.forEach((m) => m.material.color.copy(m.userData.day).lerp(m.userData.dusk, dusk));
    for (const ring of this.rings) ring.rotation.y += ring.userData.speed * dt;
    for (const m of this.mirrors) {
      if (m.spin) m.spin.rotation.z += dt * 0.5;
      m.pylon.mirror.rotation.x = -0.35 * m.progress + 0.5 * (1 - m.progress);
      m.pylon.mirror.rotation.y = (1 - m.progress) * 1.9;
      m.pylon.halo.visible = m.lit;
      m.beam.root.visible = m.lit;
      if (m.lit) {
        m.beam.grow = Math.min(1, m.beam.grow + dt * 1.1);
        m.beam.root.scale.set(1, m.beam.grow, 1);
        m.beam.root.position.copy(m.beam.from).addScaledVector(m.beam.span, (m.beam.length * m.beam.grow) / 2);
      }
    }
    const level = this.crown.userData.level ?? 0;
    this.crown.visible = level > 0;
    this.crown.quaternion.copy(camera.quaternion);
    const pulse = 1 + 0.04 * Math.sin(bandUniforms.uTime.value * 3);
    this.crown.scale.setScalar((0.35 + level * 0.13) * pulse);
    this.crown.userData.rays.visible = level === 5;
  }
}

function buildViaductArch({ forge, step, mirror, post }) {
  const length = 132, pale = '#f4d3a0', warm = '#d98a55', dark = '#a8502f';
  const arcade = (z0, z1, count, base, top, thick, colour) => {
    const bay = (z1 - z0) / count, pier = bay * 0.24, radius = (bay - pier) / 2, spring = top - radius - 3.2, shape = new THREE.Shape();
    shape.moveTo(z0, top).lineTo(z0, base);
    for (let i = 0; i < count; i++) {
      const left = z0 + i * bay + pier / 2, right = left + 2 * radius;
      shape.lineTo(left, base).lineTo(left, spring);
      shape.absarc((left + right) / 2, spring, radius, Math.PI, 0, true);
      shape.lineTo(right, base);
    }
    shape.lineTo(z1, base).lineTo(z1, top).lineTo(z0, top);
    const wall = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, curveSegments: 10 });
    wall.translate(0, 0, -thick / 2).rotateY(-Math.PI / 2);
    forge.add(wall, colour);
    for (let i = 0; i <= count; i++) {
      const z = z0 + i * bay;
      forge.box(thick + 2, 1.6, pier + 2, dark, 0, spring, z);
      for (const side of [-1, 1]) forge.box(0.7, top - base, pier * 0.5, pale, side * (thick / 2 + 0.3), (top + base) / 2, z);
      if (base < 0) post(0, z, thick * 0.62, 20);
    }
  };
  arcade(-length / 2, length / 2, 4, -26, 27, 9, warm);
  forge.box(12, 2, length + 3, pale, 0, 28, 0);
  arcade(-length / 2, length / 2, 11, 29, 43, 6.4, pale);
  forge.box(9, 2, length + 3, dark, 0, 44, 0).box(1.4, 2, length + 3, pale, 3.6, 46, 0).box(1.4, 2, length + 3, pale, -3.6, 46, 0).box(5.6, 0.5, length + 3, '#2ccfc6', 0, 45.4, 0);
  for (const z of [-length / 2, length / 2]) {
    forge.box(13, 60, 9, warm, 0, 24, z).box(15, 3, 11, '#ffc53d', 0, 54, z).cyl(0.1, 7.4, 12, 4, dark, 0, 61, z, 0, Math.PI / 4);
    post(0, z, 8.5, 50);
  }
  for (let i = 0; i < 4; i++) step(9 + i * 2.2, 0.55 * (4 - i), 9 + i * 2.2, i % 2 ? warm : pale, 14, 0.55 * (4 - i), 52);
  mirror(14, 2.2, 52, [[14, 64]]);
}

function buildBrassObservatory({ forge, group, paint, step, mirror, post }) {
  const pale = '#f7d9a4', warm = '#dc8f4f', brass = '#ffbf36';
  [[52, 44, 4, warm], [40, 34, 8, pale], [29, 24, 12, warm]].forEach(([w, d, top, colour]) => {
    step(w, 6, d, colour, 0, top, 0);
    forge.box(w + 1.2, 0.8, d + 1.2, top === 8 ? '#b5562f' : '#ffe6b5', 0, top - 0.42, 0);
    if (top < 12) for (const x of [-w / 2 + 1.5, w / 2 - 1.5]) forge.cyl(0.05, 1.3, 4.4, 4, brass, x, top + 1.8, d / 2 - 1.5);
  });
  for (let i = 0; i < 24; i++) step(8, 0.5 * (i + 1), 24 - i, i % 2 ? '#fbe6bd' : '#e8b676', 0, 0.5 * (i + 1), 12 + (24 - i) / 2);
  for (const side of [-1, 1]) for (let i = 0; i < 3; i++) forge.box(1.4, 4 * (i + 1) + 1.4, 7.5, '#b5562f', side * 4.7, (4 * (i + 1) + 1.4) / 2, 32 - i * 7.6);
  forge.cyl(8.6, 9.4, 7, 12, '#f0b26a', 0, 15.5, -2.5).cyl(9.6, 9.6, 1, 12, '#b5562f', 0, 19, -2.5);
  for (let i = 0; i < 12; i++) forge.box(1.2, 4.4, 0.6, '#15788a', Math.sin((i * Math.PI) / 6) * 8.9, 15.6, -2.5 + Math.cos((i * Math.PI) / 6) * 8.9, 0, (i * Math.PI) / 6, 0);
  forge.add(new THREE.SphereGeometry(8.8, 20, 9, 0, Math.PI * 2, 0, Math.PI / 2), brass, new THREE.Matrix4().makeTranslation(0, 19.4, -2.5));
  for (let i = 0; i < 6; i++) forge.ring(8.95, 0.28, '#c26a2c', 0, 19.4, -2.5, 0, (i * Math.PI) / 6, 0, 40);
  post(0, -2.5, 9.6, 24);
  const astrolabe = paint.forge();
  astrolabe.ring(16, 0.9, '#ffcf4d', 0, 0, 0, 0.5, 0.3).ring(13.4, 0.6, '#e8703a', 0, 0, 0, 1.3, -0.4).ring(14.8, 0.45, '#1fb7b4', 0, 0, 0, 0.1, 1.2);
  astrolabe.cyl(0.35, 0.35, 36, 6, '#ffcf4d', 0, 0, 0, 0.55, 0, 0.3).ball(1.9, '#fff0a8', 0, 0, 0);
  const rings = astrolabe.build({ ink: 1.3 });
  rings.position.set(0, 35, -2.5);
  group.add(rings);
  mirror(-8, 12, 8.6, [[0, 38.5], [0, 9.5]]);
}

function buildWindmillCistern({ forge, group, paint, step, terrace, mirror, post }) {
  [[17, 0.6], [15, 1.2], [13, 1.8], [11, 2.4]].forEach(([r, top], i) => { forge.cyl(r, r + 0.4, 2, 16, i % 2 ? '#c9743f' : '#f3cf9a', 0, top - 1, 0); terrace(0, r, top); });
  const bands = ['#e9b173', '#f7dcae', '#d47a45', '#f7dcae', '#e9b173', '#c9643a'];
  bands.forEach((colour, i) => forge.cyl(7 - (i + 1) * 0.5, 7 - i * 0.5, 7.4, 10, colour, 0, 2.4 + 7.4 * (i + 0.5), 0));
  for (let i = 0; i < 5; i++) forge.box(1.6, 2.8, 0.6, '#15788a', 0, 8 + i * 8, 6.9 - i * 0.54);
  forge.cyl(6.2, 5, 2.4, 10, '#8d3f2c', 0, 47.6, 0).cyl(0.3, 5.6, 9, 10, '#1fa7a4', 0, 53.2, 0).ball(1.1, '#ffd65c', 0, 58.2, 0);
  forge.cyl(0.9, 0.9, 7, 8, '#8d3f2c', 0, 44, 6, Math.PI / 2);
  post(0, 0, 7.4, 50);
  const rotor = paint.forge();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4, m = placedTurn(a);
    rotor.add(new THREE.BoxGeometry(0.55, 25, 0.55).translate(0, 12.5, 0), '#7d3a2c', m);
    const sail = new THREE.Shape().moveTo(0.4, 5).lineTo(7.4, 8.5).lineTo(6.2, 23.5).lineTo(0.4, 24.5).lineTo(0.4, 5);
    rotor.add(new THREE.ExtrudeGeometry(sail, { depth: 0.3, bevelEnabled: false }), i % 2 ? '#fff0cd' : '#e2463a', m);
  }
  rotor.ring(16.5, 0.24, '#7d3a2c').ball(2, '#ffd65c', 0, 0, 0.4);
  const spin = rotor.build({ ink: 1.2 });
  spin.position.set(0, 44, 9.8);
  group.add(spin);
  forge.cyl(9, 9.6, 2.6, 12, '#b5562f', 24, 1.1, 0).cyl(8, 8, 0.4, 12, '#2ccfc6', 24, 2.45, 0);
  post(24, 0, 9.8, 3);
  mirror(-9.2, 2.4, 0, [[-22, 4]]);
  group.userData.spin = spin;
}

function buildSaltAmphitheater({ forge, terrace, mirror, post }) {
  const open = 0.62; // cosine of the half-angle left open toward the sundial
  const half = Math.acos(open);
  for (let i = 0; i < 7; i++) {
    const inner = 18 + i * 3, top = 0.65 * (i + 1), shape = new THREE.Shape(), outer = 40;
    shape.absarc(0, 0, outer, Math.PI / 2 + half, Math.PI * 2.5 - half, false);
    shape.absarc(0, 0, inner, Math.PI * 2.5 - half, Math.PI / 2 + half, true);
    const ring = new THREE.ExtrudeGeometry(shape, { depth: 0.65, bevelEnabled: false, curveSegments: 28 });
    ring.rotateX(Math.PI / 2);
    ring.scale(1, 1, -1);
    flipWinding(ring);
    forge.add(ring, i % 2 ? '#f3ddc6' : '#fffaf0', new THREE.Matrix4().makeTranslation(0, top, 0));
    terrace(inner, outer, top, open);
  }
  forge.cyl(9, 9.6, 1.6, 24, '#f3ddc6', 0, 0, 0).cyl(6.5, 6.5, 0.5, 24, '#ffb99a', 0, 0.9, 0);
  terrace(0, 9, 0.8);
  for (let i = 0; i < 9; i++) {
    const a = half + 0.18 + ((Math.PI * 2 - 2 * half - 0.36) * i) / 8, tall = 27 + 15 * Math.sin((i * Math.PI) / 8);
    const fin = new THREE.Shape().moveTo(-3.4, 0).quadraticCurveTo(-7.4, tall * 0.6, 6, tall).quadraticCurveTo(-0.6, tall * 0.55, 3.4, 0).lineTo(-3.4, 0);
    const blade = new THREE.ExtrudeGeometry(fin, { depth: 1.9, bevelEnabled: false, curveSegments: 8 });
    blade.translate(0, 0, -0.95).rotateY(-Math.PI / 2 + Math.PI);
    blade.rotateY(a).translate(Math.sin(a) * 36, 0, Math.cos(a) * 36);
    forge.add(blade, i % 2 ? '#ffe9d2' : '#fffaf0');
    forge.ball(1.25, '#ffc53d', Math.sin(a) * 30, tall, Math.cos(a) * 30);
    post(Math.sin(a) * 36, Math.cos(a) * 36, 3.4, 26);
  }
  mirror(0, 1.15, 0, [[0, 26]]);
}

function buildBasaltGate({ forge, step, mirror, post }) {
  const tones = ['#5b2f45', '#7a3f50', '#4a2740', '#8f4d55'], random = seeded(31);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 13; i++) {
      const ring = i === 0 ? 0 : i < 7 ? 1 : 2, a = i * 1.05 + ring * 0.5, r = ring * 4.3, height = 56 - ring * (9 + random() * 8);
      forge.cyl(2.55, 2.75, height, 6, tones[i % 4], side * 25 + Math.cos(a) * r, height / 2 - 1, Math.sin(a) * r);
    }
    forge.box(17, 2.6, 15, '#ffb338', side * 25, 14, 0).box(15, 1.5, 13.4, '#1fb7b4', side * 25, 32, 0);
    forge.cyl(0.1, 3, 8, 6, '#ffc53d', side * 25, 58, 0);
    post(side * 25, 0, 11, 50);
  }
  forge.box(38, 4.4, 5, '#8f4d55', 0, 44, 0).box(40, 1.4, 6, '#ffb338', 0, 47, 0);
  forge.ring(9, 1.1, '#ffc53d', 0, 31, 0).ring(6.4, 0.5, '#ff8f3a', 0, 31, 0).ball(3, '#fff0a8', 0, 31, 0, 1, 1, 0.4).cyl(0.4, 0.4, 5, 6, '#4a2740', 0, 41.4, 0);
  for (let i = 0; i < 3; i++) step(10 - i * 2, 0.6 * (i + 1), 10 - i * 2, i % 2 ? '#a65a4a' : '#d98a55', 9, 0.6 * (i + 1), 7);
  mirror(9, 1.8, 7, [[9, 18]]);
}

function placedTurn(a) { return new THREE.Matrix4().makeRotationZ(a); }

function flipWinding(geometry) {
  const p = geometry.attributes.position.array;
  for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 3; k++) { const t = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = t; }
}

function beamMaterial(colour, opacity) {
  return new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity, fog: false, depthWrite: false, side: THREE.DoubleSide });
}

/** Radiant disc at the gnomon's tip; its long rays only open when all five beams meet. */
function buildCrown() {
  const crown = new THREE.Group(), rays = new THREE.Group();
  const disc = (r, colour, opacity, z) => { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 48), beamMaterial(colour, opacity)); m.position.z = z; crown.add(m); };
  disc(15, '#ffb62e', 0.32, -0.3); disc(9, '#ffe07a', 0.75, 0); disc(5, '#fffbe6', 1, 0.2);
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI) / 12, long = i % 2 ? 27 : 42, ray = new THREE.Shape().moveTo(-1.1, 17).lineTo(0, long).lineTo(1.1, 17).lineTo(-1.1, 17);
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(ray), beamMaterial(i % 2 ? '#ffd25a' : '#fff0a8', 0.9));
    mesh.rotation.z = a;
    rays.add(mesh);
  }
  crown.add(rays);
  crown.userData = { rays, level: 0 };
  return crown;
}

function buildSky() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: { uSun: { value: new THREE.Vector3(0, 1, 0) }, uDusk: { value: 0 } },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 uSun; uniform float uDusk; varying vec3 vDir;
      float hash(float n) { return fract(sin(n * 91.7) * 4375.5); }
      float wave(float x, float lap) { float i = floor(x), f = fract(x); return mix(hash(mod(i, lap)), hash(mod(i + 1.0, lap)), f * f * (3.0 - 2.0 * f)); }
      void main() {
        vec3 d = normalize(vDir); float h = max(d.y, 0.0);
        vec3 low = mix(vec3(1.0, 0.85, 0.63), vec3(1.0, 0.60, 0.32), uDusk);
        vec3 mid = mix(vec3(0.55, 0.84, 0.82), vec3(0.72, 0.29, 0.46), uDusk);
        vec3 top = mix(vec3(0.10, 0.50, 0.69), vec3(0.17, 0.11, 0.38), uDusk);
        vec3 c = mix(low, mid, smoothstep(0.02, 0.24, h)); c = mix(c, top, smoothstep(0.20, 0.72, h));
        float away = acos(clamp(dot(d, uSun), -1.0, 1.0));
        c = mix(c, mix(vec3(1.0, 0.91, 0.68), vec3(1.0, 0.72, 0.36), uDusk), 0.75 * exp(-away * 3.4));
        for (int i = 0; i < 3; i++) { float r = 0.165 + float(i) * 0.062; c = mix(c, vec3(1.0, 0.95, 0.78), (1.0 - smoothstep(0.0, 0.0035, abs(away - r))) * (0.7 - 0.18 * float(i))); }
        float turn = atan(d.z, d.x) / 6.2831853 + 0.5;
        for (int i = 0; i < 4; i++) {
          float k = float(i), at = 0.13 + 0.085 * k, lap = 36.0 + 10.0 * k, x = turn * lap;
          float body = wave(x, lap) * 0.7 + wave(x * 3.0, lap * 3.0) * 0.3, thick = 0.030 * smoothstep(0.52, 0.86, body);
          float lift = (h - at) - thick * 0.25 * sin(x * 5.0);
          float cloud = smoothstep(0.0, 0.0025, thick - abs(lift + (lift < 0.0 ? lift * 1.6 : 0.0)));
          vec3 lit = mix(vec3(1.0, 0.97, 0.88), vec3(1.0, 0.70, 0.50), uDusk), under = mix(vec3(0.97, 0.78, 0.62), vec3(0.72, 0.30, 0.42), uDusk);
          c = mix(c, lift > -thick * 0.12 ? lit : under, cloud * 0.92);
        }
        c = mix(c, vec3(1.0, 0.985, 0.90), 1.0 - smoothstep(0.098, 0.101, away));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 20), material);
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  return sky;
}

/** Four receding rings of cut-paper mesas beyond the rim. */
function buildFarMesas() {
  const group = new THREE.Group(), random = seeded(12);
  [[1240, 190, '#a9cfc6', '#c4627a'], [1080, 150, '#dcb99a', '#b04f68'], [920, 112, '#e59a6c', '#96405c'], [780, 78, '#cf7448', '#74304f']].forEach(([radius, height, day, dusk], layer) => {
    const position = [], steps = 220;
    let level = 0.5, hold = 0;
    const tops = Array.from({ length: steps }, () => { if (hold-- <= 0) { level = random() < 0.35 ? 0.24 + random() * 0.15 : 0.45 + random() * 0.55; hold = 2 + random() * 8; } return level * height + random() * 3; });
    tops.push(tops[0]);
    for (let i = 0; i < steps; i++) {
      const a0 = (i / steps) * Math.PI * 2, a1 = ((i + 1) / steps) * Math.PI * 2;
      const [x0, z0, x1, z1] = [Math.cos(a0) * radius, Math.sin(a0) * radius, Math.cos(a1) * radius, Math.sin(a1) * radius];
      position.push(x0, -60, z0, x1, -60, z1, x0, tops[i], z0, x0, tops[i], z0, x1, -60, z1, x1, tops[i + 1], z1);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: day, side: THREE.DoubleSide, fog: false, depthWrite: false }));
    mesh.renderOrder = -9 + layer;
    mesh.frustumCulled = false;
    mesh.userData = { day: new THREE.Color(day), dusk: new THREE.Color(dusk) };
    group.add(mesh);
  });
  return group;
}
