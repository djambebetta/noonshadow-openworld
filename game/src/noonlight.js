// Noonlight: the sunlight stored in your sail, 0 to 100. It gives the player a price on every route: sun fills it, shade drains it, boosts and mirrors spend it.

export const NOON = { start: 60, sun: 2.5, shade: -4, boost: 12, cairn: 40, mirror: 50 };

export class Noonlight {
  /** `pace` is the metres a second every ride is quoted at. */
  constructor(shadow, pace) {
    this.shadow = shadow;
    this.pace = pace;
    this.reset();
  }

  reset() { this.amount = NOON.start; this.spent = 0; }
  get canAlign() { return this.amount >= NOON.mirror; }
  add(light) { this.amount = Math.min(100, Math.max(0, this.amount + light)); }
  spend(light) { this.spent += Math.min(light, this.amount); this.add(-light); }

  rateAt(x, z, seconds = 0) { return this.shadow.freezes(x, z, 0, seconds) ? NOON.shade : NOON.sun; }
  tick(dt, { x, z }, boosting) { if (boosting) this.spend(NOON.boost * dt); else this.add(this.rateAt(x, z) * dt); }

  /** Signed Noonlight a ride brings in: each stretch of the path is met by the shadow where it will be by then. A logged path is priced by its own clock. */
  priceRoute(route) {
    const { points, shrine } = route, { shadow } = this;
    let seconds = 0, held = shadow.hold, total = 0;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i], logged = b.clock !== undefined;
      const spell = logged ? b.clock - a.clock : Math.hypot(b.x - a.x, b.z - a.z) / this.pace;
      const when = logged ? b.elapsed - shadow.elapsed : Math.max(0, seconds + spell / 2 - held);
      total += spell * this.rateAt((a.x + b.x) / 2, (a.z + b.z) / 2, when);
      seconds += spell;
      if (shrine && b.x === shrine.x && b.z === shrine.z) { // wait in the sun for its shade, then the sun is pinned
        const wait = Math.max(0, route.wait - seconds);
        total += wait * NOON.sun;
        seconds += wait;
        held += route.holds;
      }
    }
    return Math.round(total);
  }
}

/** +47 or −20, with a true minus sign. */
export const signed = (n) => `${n < 0 ? '−' : '+'}${Math.abs(n)}`;
