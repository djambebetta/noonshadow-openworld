// Small shared instruments: angles, clock text, canvases, and repeatable noise.
import { DEG } from './sundialShadow.js';

/** A point at a bearing and distance from the Great Sundial. */
export const polar = (degrees, r) => ({ x: Math.cos(degrees * DEG) * r, z: Math.sin(degrees * DEG) * r });

export function angleBetween(from, to) { return Math.atan2(Math.sin(to - from), Math.cos(to - from)); }

export function clock(seconds) { const s = Math.max(0, Math.round(seconds)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }

export function makeCanvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

export function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function latticeHash(i, j) { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

export function valueNoise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const top = latticeHash(i, j) * (1 - a) + latticeHash(i + 1, j) * a, low = latticeHash(i, j + 1) * (1 - a) + latticeHash(i + 1, j + 1) * a;
  return top * (1 - b) + low * b;
}

export function fbm(x, z) { return (valueNoise(x, z) + 0.5 * valueNoise(x * 2.1 + 5, z * 2.1) + 0.25 * valueNoise(x * 4.3, z * 4.3 + 8)) / 1.75; }
