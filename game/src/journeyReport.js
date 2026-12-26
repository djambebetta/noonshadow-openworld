// The Journey Report: a parchment page that ends the day. It gives the player their own route drawn on the map, how each mirror was reached, and six numbers to beat.
import { clock } from './fieldKit.js';

const INK = '#3a1a2c';
export const LEG_COLOURS = { 'Shadow Cut': '#3df0e2', Ridge: '#ff7a1a', Sunroad: '#ffee00', 'Sky Lift': '#e05cff' };

export class JourneyReport {
  /** `atlas` lends its painted map, `noonlight` its prices, `signed` the way a price is written. */
  constructor({ tasks, shadow, noonlight, atlas, signed, roads }) {
    Object.assign(this, { tasks, shadow, noonlight, atlas, signed, roads });
    this.page = document.getElementById('journey-report');
  }

  get showing() { return !this.page.hidden; }

  open(won) {
    const { tasks: t, shadow, noonlight } = this;
    const six = [
      [clock(won ? shadow.secondsToDusk : 0), 'time to spare'], [Math.round(t.wing.metresFlown), 'metres flown'], [`${t.roads.count}/${this.roads}`, 'Sunroads fused'],
      [`${t.openedCount}/12`, 'shrines'], [`${t.cairnCount}/18`, 'cairns'], [Math.round(noonlight.spent), 'Noonlight spent'],
    ];
    this.page.innerHTML = `<div class="day"><canvas></canvas><ol>${t.journey.map((leg, i) => this.line(leg, i)).join('')}${t.mirrors.filter((m) => !m.lit).map((m) => `<li><i></i><b>${m.name}</b><span>not reached</span></li>`).join('')}</ol></div>
      <div class="tally"><h2>${won ? 'DUSK HELD' : 'SUN HAS SET'}</h2>
      <dl>${six.map(([figure, name]) => `<div><dt>${figure}</dt><dd>${name}</dd></div>`).join('')}</dl>
      <button id="again" type="button">PLAY AGAIN <kbd>R</kbd></button></div>`;
    this.page.hidden = false;
    document.body.classList.add('journey-over');
    this.drawDay(this.page.querySelector('canvas'));
  }

  close() { this.page.hidden = true; document.body.classList.remove('journey-over'); }

  /** One mirror: the ride that reached it, counted from the last mirror or shrine, how long that took and the Noonlight it brought in. */
  line({ name, kind, path, since }, i) {
    const ride = path.slice(since), took = ride[ride.length - 1].clock - ride[0].clock;
    return `<li><i style="background:${LEG_COLOURS[kind]}"></i><b>${i + 1} ${name}</b><span>${kind}</span><span>${clock(took)}</span><span>${this.signed(this.noonlight.priceRoute({ points: ride }))}</span></li>`;
  }

  /** Drawn once, as the page opens: the atlas painting with every leg in the colour of its route. */
  drawDay(canvas) {
    const size = canvas.clientWidth, dpr = Math.min(2, window.devicePixelRatio || 1), g = canvas.getContext('2d');
    canvas.width = canvas.height = Math.round(size * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const view = { size, span: 860, x: 0, z: 0 }, legs = [...this.tasks.journey, this.tasks.leg];
    this.atlas.paint(g, view, 0.6);
    for (const { path, kind } of legs) if (path.length > 1) this.atlas.traceRoute(g, view, { points: path }, LEG_COLOURS[kind], 5, INK, []);
    g.textAlign = 'center';
    this.atlas.markPlaces(g, view, 1.7, true);
  }
}
