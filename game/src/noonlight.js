// Noonlight: the sunlight stored in your sail, 0 to 100. It gives the player a price on every route: sun fills it, shade drains it, boosts, flights and mirrors spend it.

export const NOON = { start: 60, sun: 2.5, shade: -4, boost: 12, cairn: 40, mirror: 50, flight: 40 };

export class Noonlight {
  /** `pace` is the metres a second every ride is quoted at. */
  constructor(shadow, pace) {
    this.shadow = shadow;
    this.pace = pace;
    this.reset();
  }

  reset() { this.amount = NOON.start; this.spent = 0; }
  get canAlign() { return this.amount >= NOON.mirror; }
  get canFly() { return this.amount >= NOON.flight; }
  add(light) { this.amount = Math.min(100, Math.max(0, this.amount + light)); }
  spend(light) { this.spent += Math.min(light, this.amount); this.add(-light); }

  rateAt(x, z, seconds = 0) { return this.shadow.freezes(x, z, 0, seconds) ? NOON.shade : NOON.sun; }
  tick(dt, { x, z }, boosting) { if (boosting) this.spend(NOON.boost * dt); else this.add(this.rateAt(x, z) * dt); }

  /** Signed Noonlight a ride brings in: each stretch of the path is met by the shadow where it will be by then. A logged path is priced by its own clock. A flight costs its launch, and a wing gathers nothing. */
  priceRoute({ points }) {
    const { shadow } = this;
    let seconds = 0, total = 0;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i], logged = b.clock !== undefined;
      const spell = logged ? b.clock - a.clock : Math.hypot(b.x - a.x, b.z - a.z) / (b.air || this.pace);
      const when = logged ? b.elapsed - shadow.elapsed : Math.max(0, seconds + spell / 2 - shadow.hold);
      if (!b.air) total += spell * this.rateAt((a.x + b.x) / 2, (a.z + b.z) / 2, when);
      else if (!a.air) total -= NOON.flight;
      seconds += spell;
    }
    return Math.round(total);
  }
}

/** +47 or −20, with a true minus sign. */
export const signed = (n) => `${n < 0 ? '−' : '+'}${Math.abs(n)}`;
