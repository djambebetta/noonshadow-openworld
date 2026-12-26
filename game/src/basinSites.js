// Where everything is: biomes, landmarks, shrines, thermals, roads, bridges, and how far any point is from the chasm.
import { polar, valueNoise } from './fieldKit.js';
import { DEG } from './sundialShadow.js';

export const HALF = 468; // metres from the Great Sundial to the edge of the map
export const BRIDGE_WIDTH = 8;
export const BIOMES = [
  { name: 'Sundial Plaza', colour: [240, 205, 146], label: [-50, 122] },
  { name: 'Glass Chasm', colour: [214, 120, 66], label: [-196, 40] },
  { name: 'Brass Ridge', colour: [226, 158, 62], label: [250, -330] },
  { name: 'Ochre Mesa', colour: [226, 124, 66], label: [-270, -300] },
  { name: 'Salt Flats', colour: [250, 233, 208], label: [-280, 300] },
  { name: 'Cinder Badlands', colour: [178, 74, 62], label: [250, 330] },
];

export const LANDMARK_SITES = [
  { id: 'gate', name: 'Basalt Gate', ...polar(48, 312), calm: 46 },
  { id: 'viaduct', name: 'Viaduct Arch', ...polar(-3, 192), calm: 40 },
  { id: 'observatory', name: 'Brass Observatory', ...polar(-48, 318), calm: 56 },
  { id: 'windmill', name: 'Windmill Cistern', ...polar(-138, 306), calm: 40 },
  { id: 'amphitheater', name: 'Salt Amphitheater', ...polar(136, 312), calm: 58 },
];
export const OVERLOOK = polar(149, 246);
export const SHRINE_SITES = [[-96, 262], [-78, 292], [-60, 268], [-36, 246], [-14, 330], [8, 128], [27, 300], [44, 236], [74, 306], [98, 252], [122, 262], [150, 342]].map(([a, r]) => polar(a, r));
export const THERMAL_SITES = [[-150, 250], [-118, 330], [-70, 338], [-24, 292], [30, 262], [66, 338], [112, 330], [160, 268], [-168, 330], [2, 372]].map(([a, r]) => polar(a, r));

/** Painted roads as polylines of [angle, radius]; the Shadow Fords run to the brink and stop there. */
export const ROADS = [
  { kind: 'road', points: [[-118, 70], [-118, 190], [-126, 262], [-138, 282]] },
  { kind: 'road', points: [[62, 70], [62, 190], [57, 260], [48, 282]] },
  { kind: 'road', points: [[-138, 282], [-122, 320], [-106, 362], [-92, 372], [-78, 366], [-62, 330], [-48, 282]] },
  { kind: 'road', points: [[-48, 282], [-34, 272], [-16, 268], [2, 282], [18, 284], [34, 276], [48, 282]] },
  { kind: 'road', points: [[48, 282], [64, 318], [80, 364], [95, 372], [110, 366], [124, 322], [136, 270]] },
  { kind: 'road', points: [[136, 270], [150, 262], [164, 330], [178, 372], [192, 366], [208, 320], [222, 282]] },
  { kind: 'ford', points: [[14, 284], [14, 218]] },
  { kind: 'ford', points: [[14, 166], [8, 120], [0, 72]] },
  { kind: 'ford', points: [[-52, 284], [-54, 218]] },
  { kind: 'ford', points: [[-54, 164], [-54, 70]] },
  { kind: 'ford', points: [[146, 262], [140, 220]] },
  { kind: 'ford', points: [[140, 164], [140, 70]] },
  { kind: 'ford', points: [[8, 120], [-3, 146]] },
].map((road) => ({ ...road, points: curveThrough(road.points.map(([a, r]) => polar(a, r))) }));

const SPOKES = [-92, 95, 178].map((a) => ({ angle: a * DEG, cos: Math.cos(a * DEG), sin: Math.sin(a * DEG) }));
const RING_HALF = 17, SPOKE_HALF = 11;
const ringRadius = (a) => 190 + 9 * Math.sin(2 * a + 0.6) + 4 * Math.sin(5 * a);

export const STONE_BRIDGES = [
  ...[-118, 62].map((a) => ({ ...polar(a, ringRadius(a * DEG)), angle: a * DEG, half: 24 })),
  ...SPOKES.map((s) => ({ x: s.cos * 372 - s.sin * spokeBend(372), z: s.sin * 372 + s.cos * spokeBend(372), angle: s.angle + Math.PI / 2, half: 18 })),
];

const STONE_COUNT = STONE_BRIDGES.length;

/** The one door for Sunroads: pass the bearing of every beam that has fused one (none after a restart) and get the crossings laid. */
export function laySunroads(bearings) {
  STONE_BRIDGES.length = STONE_COUNT;
  for (const angle of bearings) STONE_BRIDGES.push({ ...polar(angle / DEG, ringRadius(angle)), angle, half: 24, sunroad: true });
  return STONE_BRIDGES.slice(STONE_COUNT);
}

export function CAIRN_SITES() {
  const sites = [];
  for (const [road, share] of [[0, 0.3], [0, 0.85], [1, 0.3], [1, 0.8], [2, 0.3], [2, 0.75], [3, 0.12], [3, 0.4], [3, 0.72], [4, 0.25], [4, 0.75], [5, 0.2], [5, 0.5], [5, 0.85], [6, 0.7], [7, 0.45], [8, 0.6], [11, 0.4]]) {
    const pts = ROADS[road].points, i = Math.min(pts.length - 2, Math.floor(share * (pts.length - 1)));
    const a = pts[i], b = pts[i + 1], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    sites.push({ x: a.x - ((b.z - a.z) / l) * 7, z: a.z + ((b.x - a.x) / l) * 7 });
  }
  return sites;
}

function spokeBend(r) { return 9 * Math.sin(r * 0.035); }

/** Signed metres to the chasm's lip: negative over the drop. */
export function chasmDistance(x, z) {
  const r = Math.hypot(x, z), rim = ringRadius(Math.atan2(z, x));
  let d = Math.abs(r - rim) - RING_HALF - 2 * Math.sin(x * 0.09) * Math.cos(z * 0.08);
  if (r > rim) {
    for (const s of SPOKES) {
      const along = x * s.cos + z * s.sin;
      if (along > 0) d = Math.min(d, Math.abs(z * s.cos - x * s.sin - spokeBend(along)) - SPOKE_HALF);
    }
  }
  return d;
}

export function stoneBridgeAt(x, z, width = BRIDGE_WIDTH) {
  return STONE_BRIDGES.find((b) => {
    const dx = x - b.x, dz = z - b.z, c = Math.cos(b.angle), s = Math.sin(b.angle);
    return Math.abs(dx * c + dz * s) < b.half && Math.abs(dz * c - dx * s) < width;
  });
}

export function roadDistance(x, z) {
  let best = 1e9;
  for (const road of ROADS) {
    const p = road.points;
    for (let i = 0; i < p.length - 1; i++) {
      const ax = p[i].x, az = p[i].z, bx = p[i + 1].x - ax, bz = p[i + 1].z - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz)));
      const dx = x - ax - bx * t, dz = z - az - bz * t, d = dx * dx + dz * dz;
      if (d < best) best = d;
    }
  }
  return Math.sqrt(best);
}

export function biomeAt(x, z) {
  const r = Math.hypot(x, z);
  if (chasmDistance(x, z) < 9) return 'Glass Chasm';
  if (r < 185) return 'Sundial Plaza';
  const wx = x + 34 * (valueNoise(x * 0.02, z * 0.02) - 0.5), wz = z + 34 * (valueNoise(x * 0.02 + 40, z * 0.02) - 0.5);
  if (wx > 0) return wz < 30 ? 'Brass Ridge' : 'Cinder Badlands';
  return wz < 0 ? 'Ochre Mesa' : 'Salt Flats';
}

function curveThrough(points) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p.x, 0, p.z)), false, 'centripetal');
  return curve.getSpacedPoints(Math.max(4, Math.round(curve.getLength() / 14)));
}
