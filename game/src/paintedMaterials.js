// The paint box: toon ramps, brushed canvas textures, ink outlines, and the forge that turns primitives into models.
export function createPaintbox({ bandUniforms, bandGlsl }) {
  const ramp = toonRamp([112, 178, 232, 255]);
  const air = { uAir: { value: new THREE.Color('#ffd9a6') } };
  const shaded = shadeWith(bandUniforms, bandGlsl);

  const toon = shaded(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp }), 'toon');
  const cloth = shaded(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp, side: THREE.DoubleSide }), 'cloth');
  const inks = new Map();

  return {
    air, toon, cloth,
    forge: () => new ShapeForge({ toon, ink: inkFor }),
    inkFor,
    groundMaterial: (canvas) => shaded(groundMaterial(canvas), 'ground', GROUND_SHADER, { uBrush: { value: brushTexture() } }),
    glow: (colour, opacity = 1) => new THREE.MeshBasicMaterial({ color: colour, transparent: opacity < 1, opacity, fog: false, depthWrite: opacity >= 1 }),
  };

  function inkFor(width) {
    if (!inks.has(width)) inks.set(width, inkMaterial(width));
    return inks.get(width);
  }
}

/** Collects coloured primitives and welds them into one flat-shaded mesh plus its ink outline. */
export class ShapeForge {
  constructor(materials) { this.materials = materials; this.position = []; this.colour = []; }

  add(geometry, colour, matrix) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    if (matrix) g.applyMatrix4(matrix);
    const p = g.attributes.position.array, base = new THREE.Color(colour);
    for (let i = 0; i < p.length; i += 9) {
      const wobble = 0.965 + 0.07 * (Math.abs(Math.sin(p[i] * 12.99 + p[i + 1] * 78.23 + p[i + 5] * 37.7) * 4375.5) % 1);
      for (let v = 0; v < 9; v += 3) {
        this.position.push(p[i + v], p[i + v + 1], p[i + v + 2]);
        this.colour.push(base.r * wobble, base.g * wobble, base.b * wobble);
      }
    }
    return this;
  }

  box(w, h, d, colour, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { return this.add(new THREE.BoxGeometry(w, h, d), colour, placed(x, y, z, rx, ry, rz)); }
  cyl(top, bottom, h, sides, colour, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { return this.add(new THREE.CylinderGeometry(top, bottom, h, sides), colour, placed(x, y, z, rx, ry, rz)); }
  ring(radius, tube, colour, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sides = 48) { return this.add(new THREE.TorusGeometry(radius, tube, 6, sides), colour, placed(x, y, z, rx, ry, rz)); }
  ball(radius, colour, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) { return this.add(new THREE.SphereGeometry(radius, 14, 9), colour, placed(x, y, z).scale(new THREE.Vector3(sx, sy, sz))); }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colour, 3));
    g.computeVertexNormals();
    g.setAttribute('inkNormal', weldedNormals(g));
    return g;
  }

  build({ ink = 1, cast = true, instances = 0, material = this.materials.toon } = {}) {
    const geometry = this.geometry(), group = new THREE.Group();
    const make = (mat) => (instances ? new THREE.InstancedMesh(geometry, mat, instances) : new THREE.Mesh(geometry, mat));
    const body = make(material);
    body.castShadow = cast;
    body.receiveShadow = true;
    group.add(body);
    if (ink) group.add(make(this.materials.ink(ink)));
    if (instances) for (const mesh of group.children) mesh.frustumCulled = false;
    return group;
  }
}

export function placed(x, y, z, rx = 0, ry = 0, rz = 0) {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1));
}

function toonRamp(levels) {
  const data = new Uint8Array(levels.flatMap((v) => [v, v, v, 255]));
  const texture = new THREE.DataTexture(data, levels.length, 1, THREE.RGBAFormat);
  texture.minFilter = texture.magFilter = THREE.NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Averages normals across coincident corners so the ink hull never splits at a hard edge. */
function weldedNormals(geometry) {
  const p = geometry.attributes.position.array, n = geometry.attributes.normal.array, sums = new Map();
  const key = (i) => `${Math.round(p[i] * 200)},${Math.round(p[i + 1] * 200)},${Math.round(p[i + 2] * 200)}`;
  const keys = [];
  for (let i = 0; i < p.length; i += 3) {
    const k = key(i), s = sums.get(k) ?? [0, 0, 0];
    s[0] += n[i]; s[1] += n[i + 1]; s[2] += n[i + 2];
    sums.set(k, s); keys.push(s);
  }
  return new THREE.Float32BufferAttribute(keys.flatMap((s) => { const l = Math.hypot(...s) || 1; return [s[0] / l, s[1] / l, s[2] / l]; }), 3);
}

/** Back-face hull whose width stays near constant on screen, so silhouettes hold at the horizon. */
function inkMaterial(width) {
  const material = new THREE.MeshBasicMaterial({ color: '#3a1a2c', side: THREE.BackSide });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 inkNormal;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 inkAt = vec4(position, 1.0); float inkScale = length(modelMatrix[0].xyz);
        #ifdef USE_INSTANCING
          inkAt = instanceMatrix * inkAt; inkScale *= length(instanceMatrix[0].xyz);
        #endif
        float inkFar = -(modelViewMatrix * inkAt).z;
        transformed += inkNormal * ${width.toFixed(2)} * clamp(inkFar * 0.0021, 0.018, 0.75) / inkScale;`);
  };
  material.customProgramCacheKey = () => `ink${width}`;
  return material;
}

/** Wraps a lit material so the sundial's band recolours it wherever the shadow falls. */
function shadeWith(bandUniforms, bandGlsl) {
  return (material, key, extra = {}, uniforms = {}) => {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, bandUniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vWorldAt;\n${extra.vertexHead ?? ''}`)
        .replace('#include <project_vertex>', `#include <project_vertex>
          vec4 worldAt = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            worldAt = instanceMatrix * worldAt;
          #endif
          vWorldAt = (modelMatrix * worldAt).xyz; ${extra.vertexBody ?? ''}`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vWorldAt;\n${bandGlsl}\n${extra.fragmentHead ?? ''}`)
        .replace('#include <map_fragment>', `#include <map_fragment>\n${extra.fragmentBody ?? ''}`)
        .replace('#include <fog_fragment>', 'gl_FragColor.rgb = paintShadow(gl_FragColor.rgb, vWorldAt);\n#include <fog_fragment>');
    };
    material.customProgramCacheKey = () => key;
    return material;
  };
}

function groundMaterial(canvas) {
  const map = new THREE.CanvasTexture(canvas);
  map.anisotropy = 8;
  return new THREE.MeshLambertMaterial({ map });
}

/** Cellular cracks: x = distance to the nearest cell wall, y = a stable random tone for the cell. */
export const CRACK_GLSL = `
vec2 cellPoint(vec2 c) { return fract(sin(vec2(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)))) * 4375.85); }
vec2 cracks(vec2 p) {
  vec2 cell = floor(p), f = fract(p); float near = 9.0, next = 9.0, tone = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 o = vec2(float(i), float(j)), q = cellPoint(cell + o);
    float d = length(o + q - f);
    if (d < near) { next = near; near = d; tone = q.x; } else next = min(next, d);
  }
  return vec2(next - near, tone);
}
`;

const GROUND_SHADER = {
  vertexHead: 'attribute float aDepth; varying float vDepth; varying vec3 vUpness;',
  vertexBody: 'vDepth = aDepth; vUpness = normal;',
  fragmentHead: `uniform sampler2D uBrush; varying float vDepth; varying vec3 vUpness;\n${CRACK_GLSL}`,
  fragmentBody: `
    float brush = texture2D(uBrush, vWorldAt.xz * 0.075).r * 0.6 + texture2D(uBrush, vWorldAt.zx * 0.021).r * 0.4;
    diffuseColor.rgb *= 0.80 + 0.36 * brush;
    float steep = smoothstep(0.86, 0.70, normalize(vUpness).y);
    float layer = vWorldAt.y * 0.36 + 0.5 * sin(vWorldAt.x * 0.045) + 0.4 * sin(vWorldAt.z * 0.06);
    float seam = fract(layer), which = mod(floor(layer), 4.0);
    vec3 rock = which < 1.0 ? vec3(0.80, 0.36, 0.20) : which < 2.0 ? vec3(0.95, 0.62, 0.34) : which < 3.0 ? vec3(0.64, 0.25, 0.19) : vec3(0.88, 0.47, 0.25);
    float blur = clamp(fwidth(layer) * 2.2, 0.0, 1.0);
    rock = mix(rock * mix(0.55, 1.0, smoothstep(0.0, 0.12, seam)), vec3(0.83, 0.44, 0.25), blur);
    rock *= 0.90 + 0.2 * texture2D(uBrush, vec2((vWorldAt.x + vWorldAt.z) * 0.05, vWorldAt.y * 0.02)).r;
    diffuseColor.rgb = mix(diffuseColor.rgb, rock, steep);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.45, 0.12), smoothstep(1.5, 8.0, vDepth) * 0.6);
    float shade = smoothstep(0.0, 6.0, bandDepth(vWorldAt.xz)); // ground the shadow lies on is rimed with frost, like the glass it leads to
    vec2 rime = cracks(vWorldAt.xz * 0.1);
    float wide = min(0.2, fwidth(rime.x)), vein = 1.0 - smoothstep(0.035, 0.05 + 1.5 * wide, rime.x);
    float frost = shade * (1.0 - steep) * (1.0 - smoothstep(50.0, 170.0, 1.0 / gl_FragCoord.w));
    diffuseColor.rgb *= 1.0 + (rime.y - 0.35) * 0.5 * frost;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 1.1, 1.25), vein * 0.42 * frost);`,
};

/** Tiling dry-brush grain: pebbles, pen flecks and long wind strokes. */
function brushTexture() {
  const size = 512, canvas = document.createElement('canvas'), g = canvas.getContext('2d');
  canvas.width = canvas.height = size;
  g.fillStyle = '#909090';
  g.fillRect(0, 0, size, size);
  let s = 9;
  const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const wrapped = (draw) => { for (const ox of [0, -size]) for (const oy of [0, -size]) { g.save(); g.translate(ox, oy); draw(); g.restore(); } };
  for (let i = 0; i < 260; i++) {
    const x = random() * size, y = random() * size, l = 30 + random() * 110, tone = random() < 0.5 ? 'rgba(255,255,255,.28)' : 'rgba(40,40,40,.20)', w = 1 + random() * 5;
    wrapped(() => { g.strokeStyle = tone; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y + 9, x + l, y - 3); g.stroke(); });
  }
  for (let i = 0; i < 420; i++) {
    const x = random() * size, y = random() * size, r = 0.7 + random() * 2.6;
    wrapped(() => { g.fillStyle = 'rgba(30,30,30,.5)'; g.beginPath(); g.ellipse(x, y + r * 0.5, r * 1.3, r, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.ellipse(x, y, r, r * 0.7, 0, 0, 7); g.fill(); });
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}
