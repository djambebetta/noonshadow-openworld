// Name tags that float over the landmarks in view: what each one is, how far off, and what it holds for you.
import { SHRINE_HOLD } from './mirrorTasks.js';

const HEIGHTS = { gate: 63, observatory: 53, windmill: 71, amphitheater: 43 };
const ARCADE = { nearer: 0.74, height: 26 }; // the viaduct's tag hangs on its own masonry
const REACH = 600, MOST = 2, STEM = 16, STRAY = 36; // two tags at a time, never far from what they name

export class LandmarkTags {
  constructor(landmarks, tasks, shadow) {
    this.tasks = tasks;
    this.shadow = shadow;
    this.host = document.getElementById('tags');
    this.point = new THREE.Vector3();
    const { tip, mirrors } = landmarks, arcade = mirrors.find((m) => m.id === 'viaduct').site;
    this.tip = tip;
    this.places = [
      { kind: 'sundial', at: new THREE.Vector3(tip.x, tip.y - 6, tip.z) },
      ...mirrors.map((mirror) => ({ kind: 'mirror', mirror, at: mirror.id === 'viaduct' ? new THREE.Vector3(arcade.x * ARCADE.nearer, mirror.y + ARCADE.height, arcade.z * ARCADE.nearer) : new THREE.Vector3(mirror.site.x, mirror.y + HEIGHTS[mirror.id], mirror.site.z) })),
      ...tasks.shrines.map((shrine) => ({ kind: 'shrine', shrine, at: new THREE.Vector3(shrine.x, shrine.y + 8, shrine.z) })),
    ];
    for (const place of this.places) {
      place.tag = document.createElement('div');
      place.tag.className = `tag ${place.kind} ${place.mirror?.id === 'viaduct' ? 'viaduct' : ''}`;
      place.tag.hidden = true;
      this.host.append(place.tag);
    }
  }

  update(camera, traveller, skiff) {
    const w = window.innerWidth, h = window.innerHeight, shown = [];
    const taken = [...this.panelsInTheWay(), ...this.subjectsInTheWay(camera, traveller, skiff)];
    for (const place of this.places) {
      const metres = Math.hypot(place.at.x - traveller.x, place.at.z - traveller.z), spot = this.point.copy(place.at).project(camera);
      place.x = (spot.x + 1) * 0.5 * w;
      place.y = (1 - spot.y) * 0.5 * h;
      place.rank = this.rank(place, metres);
      place.metres = metres;
      const inView = spot.z < 1 && place.x > 20 && place.x < w - 20 && place.y > -h * 0.6 && place.y < h * 0.8;
      if (inView && metres < REACH && place.rank < 9e3) shown.push(place); else place.tag.hidden = true;
    }
    let count = 0;
    const sundial = this.sundialInTheWay(camera, traveller);
    for (const place of shown.sort((a, b) => a.rank - b.rank)) {
      this.write(place);
      const { width, height } = place.size, beside = place.kind === 'sundial', hung = place.mirror?.id === 'viaduct'; // the Sundial's tip stays clear for its beams
      const left = Math.max(10, Math.min(w - width - 10, beside ? place.x - width - 34 : place.x - width / 2));
      const box = this.clearSpot(place.metres > sundial.metres && !beside ? [...taken, sundial.box] : taken, left, Math.max(10, beside || hung ? place.y - height / 2 : place.y - height - STEM), width, height);
      place.tag.hidden = !box || count >= MOST;
      if (place.tag.hidden) continue;
      count += 1;
      taken.push(box);
      place.tag.style.transform = `translate(${Math.round(box.left)}px, ${Math.round(box.top)}px)`;
      place.tag.style.setProperty('--stem', `${Math.round(Math.max(12, Math.min(width - 12, place.x - box.left)))}px`);
    }
  }

  /** The next mirror first, then the Sundial, a waiting shrine, and the rest by distance. */
  rank(place, metres) {
    if (place.kind === 'sundial') return 1;
    if (place.kind === 'mirror') return this.tasks.target?.mirror === place.mirror ? 0 : 10 + metres;
    const { known, opened } = place.shrine;
    return known && !opened && metres < 240 ? (this.shadow.unlocksShrine(place.shrine) ? 2 : 300 + metres) : 9e3;
  }

  /** Slides a tag clear of any panel or earlier tag, giving up if it strays too far from its landmark. */
  clearSpot(taken, left, top, width, height) {
    const start = top;
    for (let tries = 0; tries < 5 && top - start < STRAY; tries++) {
      const hit = taken.find((b) => left < b.right + 6 && left + width > b.left - 6 && top < b.bottom + 6 && top + height > b.top - 6);
      if (!hit) return { left, top, right: left + width, bottom: top + height };
      top = hit.bottom + 8;
    }
    return null;
  }

  /** The Sundial's silhouette, so nothing standing behind it can hang a name on it. */
  sundialInTheWay(camera, traveller) {
    const { x, y, z } = this.tip, top = this.point.set(x, y, z).project(camera), cx = (top.x + 1) * 0.5 * window.innerWidth, high = (1 - top.y) * 0.5 * window.innerHeight, ahead = top.z < 1;
    const low = (1 - this.point.set(x, y - 110, z).project(camera).y) * 0.5 * window.innerHeight, half = Math.abs(low - high) * 0.34;
    return { metres: Math.hypot(x - traveller.x, z - traveller.z), box: ahead ? { left: cx - half, right: cx + half, top: high, bottom: low } : { left: -9, right: -9, top: -9, bottom: -9 } };
  }

  panelsInTheWay() {
    return ['task', 'routes', 'hook', 'atlas', 'atlas-headline', 'minimap', 'journey-report'].map((id) => document.getElementById(id).getBoundingClientRect()).filter((r) => r.width > 0)
      .map(({ left, top, right, bottom }) => ({ left, top, right, bottom }));
  }

  /** The skiff, and any dial within arm's reach, stay in plain sight. */
  subjectsInTheWay(camera, traveller, skiff) {
    const pixels = window.innerHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));
    const box = (x, y, z, metres) => {
      const reach = (pixels * metres) / Math.max(1, camera.position.distanceTo(this.point.set(x, y, z))), at = this.point.project(camera);
      if (at.z > 1) return [];
      const cx = (at.x + 1) * 0.5 * window.innerWidth, cy = (1 - at.y) * 0.5 * window.innerHeight;
      return [{ left: cx - reach, right: cx + reach, top: cy - reach, bottom: cy + reach }];
    };
    const dials = this.tasks.mirrors.filter((m) => Math.hypot(m.x - traveller.x, m.z - traveller.z) < 12);
    return [...box(skiff.x, skiff.y + 5, skiff.z, 4.6), ...dials.flatMap((m) => box(m.x, m.y + 5.6, m.z, 3))];
  }

  write(place) {
    const { mirror, shrine } = place, far = `${Math.round(place.metres / 5) * 5} m`, next = mirror && this.tasks.target?.mirror === mirror;
    place.tag.classList.toggle('next', Boolean(next));
    place.tag.classList.toggle('lit', Boolean(mirror?.lit));
    const text = place.kind === 'sundial' ? `<b>Great Sundial</b><span>casts the bridge</span>`
      : mirror ? `<b>${mirror.name}</b><span>${far} · ${mirror.lit ? 'mirror lit' : next ? 'next mirror' : 'unlit'}</span>`
        : `<b>Via Shrine ${shrine.index + 1}</b><span>${this.shadow.unlocksShrine(shrine) ? `open now, sun +0:${SHRINE_HOLD}` : 'sealed in sunlight'}</span>`;
    if (text === place.text) return;
    place.text = text;
    place.tag.innerHTML = text;
    place.tag.hidden = false;
    place.size = { width: place.tag.offsetWidth, height: place.tag.offsetHeight };
  }
}
