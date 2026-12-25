// The Great Sundial's moving shadow: the sun's arc, the band it throws across the basin, and what that band freezes.
export class SundialShadow {
  constructor({ dayLength = 720, startAngle = -84, sweep = 270 } = {}) {
    this.dayLength = dayLength;
    this.startAngle = startAngle * DEG;
    this.rate = (sweep * DEG) / dayLength;
    this.elapsed = 0;
    this.hold = 0; // seconds a Shadow-Shrine keeps the sun pinned
    this.refresh();
  }

  advance(dt) {
    if (this.hold > 0) this.hold = Math.max(0, this.hold - dt);
    else this.elapsed = Math.min(this.dayLength, this.elapsed + dt);
    this.refresh();
  }

  setElapsed(seconds) { this.elapsed = seconds; this.hold = 0; this.refresh(); }

  refresh() {
    this.angle = this.angleIn(0);
    this.dirX = Math.cos(this.angle);
    this.dirZ = Math.sin(this.angle);
    bandUniforms.uBandDir.value.set(this.dirX, this.dirZ);
  }

  angleIn(seconds) { return this.startAngle + (this.elapsed + seconds) * this.rate; }
  get secondsToDusk() { return this.dayLength - this.elapsed + this.hold; }
  /** 0 through the day, easing to 1 over the last quarter: drives sky, fog and light colour. */
  get duskAmount() { return smoothstep(0.72, 0.98, this.elapsed / this.dayLength); }
  get sunAltitude() { return (19 - 11 * this.duskAmount) * DEG; }

  /** Metres inside the shadow band (negative = in sunlight) at the shadow's position `seconds` from now. */
  depthAt(x, z, seconds = 0) {
    const a = seconds ? this.angleIn(seconds) : this.angle;
    return bandDepth(x, z, Math.cos(a), Math.sin(a));
  }

  freezes(x, z, margin = 0, seconds = 0) { return this.depthAt(x, z, seconds) > margin; }
  unlocksShrine(shrine) { return this.freezes(shrine.x, shrine.z, -1); }

  /** Seconds until the shadow is on a point, counting only from `after`; Infinity if it will not come within three minutes. */
  secondsUntil(x, z, after = 0) {
    for (let s = Math.floor(after); s < 180; s += 1) if (this.freezes(x, z, -1, s)) return s;
    return Infinity;
  }

  /** Seconds until the trailing edge leaves a point that is frozen now. */
  secondsLeftAt(x, z) {
    let s = 0;
    while (s < 180 && this.freezes(x, z, 0, s)) s += 1;
    return s + this.hold;
  }
}

export const DEG = Math.PI / 180;
export const SHADOW_REACH = 436;
export const bandUniforms = { uBandDir: { value: new THREE.Vector2(1, 0) }, uTime: { value: 0 } };

export function smoothstep(a, b, v) {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Band shape shared by physics, routes and the maps. SHADOW_BAND_GLSL is the same formula for the painted world. */
export function bandHalfWidth(along) { return 9 + 19 * smoothstep(0, 140, along); }

export function bandDepth(x, z, dirX, dirZ) {
  const along = x * dirX + z * dirZ;
  if (along < 14) return -50;
  return Math.min(bandHalfWidth(along) - Math.abs(x * dirZ - z * dirX), SHADOW_REACH - along);
}

export const SHADOW_BAND_GLSL = `
uniform vec2 uBandDir;
uniform float uTime;
float bandDepth(vec2 p) {
  float along = dot(p, uBandDir);
  float side = abs(p.x * uBandDir.y - p.y * uBandDir.x);
  float halfWidth = 9.0 + 19.0 * smoothstep(0.0, 140.0, along);
  return along < 14.0 ? -50.0 : min(halfWidth - side, ${SHADOW_REACH.toFixed(1)} - along);
}
float shadowCeiling(vec2 p) { return 112.0 * (1.0 - dot(p, uBandDir) / 470.0); }
vec3 paintShadow(vec3 colour, vec3 p) {
  float depth = bandDepth(p.xz);
  float inside = smoothstep(-0.2, 0.2, depth) * step(p.y, shadowCeiling(p.xz));
  float tone = dot(colour, vec3(0.4, 0.45, 0.15));
  vec3 indigo = mix(colour * vec3(0.36, 0.40, 0.86), tone * vec3(0.42, 0.40, 0.98), 0.42) + vec3(0.03, 0.05, 0.17);
  colour = mix(colour, indigo, inside);
  float rim = exp(-abs(depth - 0.7) * 1.1) * step(p.y, shadowCeiling(p.xz));
  return mix(colour, vec3(0.20, 0.93, 0.88), rim * 0.8);
}
`;
