// A light HUD of parchment pills: the task, the route call and its stakes, what E does here, and the journey card.
import { clock } from './fieldKit.js';
import { SHRINE_HOLD } from './mirrorTasks.js';
import { travelTime } from './worldAtlas.js';

const PARTS = ['task', 'cut', 'ridge', 'shrine', 'hook', 'routes', 'mode', 'prompt', 'notice', 'ending'];

export class HudOverlay {
  constructor(tasks, shadow) {
    this.tasks = tasks;
    this.shadow = shadow;
    this.parts = Object.fromEntries(PARTS.map((id) => [id, document.getElementById(id)]));
    this.noticeLeft = 0;
    this.written = {};
  }

  write(id, html) { if (this.written[id] !== html) { this.parts[id].innerHTML = html; this.written[id] = html; } }

  update(dt, { traveller, mounted, speed, wind, stamina, offer, canBoard, lift, skiffAway }) {
    const goal = this.tasks.target, metres = goal ? Math.round(Math.hypot(goal.x - traveller.x, goal.z - traveller.z)) : 0;
    this.writeTask(goal, metres);
    this.writeRoutes();
    this.parts.routes.hidden = !goal || metres < 14;
    const gauge = Math.round((mounted ? wind : stamina) * 20) * 5;
    this.write('mode', mounted
      ? `<b>SAND-SKIFF</b> ${Math.round(speed * 3.6)} km/h <i class="gauge ${lift ? 'charged' : ''}"><i style="width:${gauge}%"></i></i> <kbd>E</kbd> STEP OFF <kbd>M</kbd> ATLAS`
      : `<b class="afoot">ON FOOT</b> <i class="gauge"><i style="width:${gauge}%"></i></i> ${canBoard ? '<kbd>E</kbd> BOARD SKIFF' : `SKIFF ${Math.round(skiffAway)} m`} <kbd>M</kbd> ATLAS`);
    const cue = this.cue(offer);
    this.parts.prompt.hidden = !cue;
    if (cue) this.write('prompt', cue);
    this.noticeLeft -= dt;
    this.parts.notice.hidden = this.noticeLeft <= 0;
  }

  writeTask(goal, metres) {
    const { tasks, shadow } = this, done = tasks.litCount === 5;
    const next = goal ? `NEXT: ${goal.name.toUpperCase()} <b>${metres} m</b>` : 'THE SUNDIAL IS CROWNED';
    const dusk = done ? '<b>DUSK HELD</b>' : `${shadow.hold > 0 ? 'SUN HELD, ' : ''}<b>${clock(shadow.secondsToDusk)}</b> TO DUSK`;
    this.write('task', `<b class="title">NOONSHADOW</b><span class="goal">${done ? 'ALL MIRRORS LIT' : 'ALIGN 5 SUN-MIRRORS'}</span><b class="count">${tasks.litCount}/5 LIT</b><br>
      <span class="next">${next}</span><span class="dusk">${dusk}</span>`);
  }

  /** Each call with its length and price, straight from the planner; the one being followed also spells out its stakes. */
  writeRoutes() {
    const { cut, ridge, shrine } = this.tasks.routes, opening = this.tasks.planner.opening, taking = this.tasks.taking;
    const line = (key, name, route, gain, stakes) => `<kbd>${key}</kbd><b>${name}</b><i>${route ? `${Math.round(route.length)} m` : ''}</i><em>${gain}</em><small>${stakes}</small>`;
    const many = (n, word) => (n ? [`${n} ${word}${n > 1 ? 's' : ''}`] : []);
    this.write('cut', cut ? line(1, 'SHADOW CUT', cut, `saves <q>${clock(cut.saves ?? 0)}</q>`, `bridge melts in <u>${clock(cut.secondsLeft)}</u>, ride is ${travelTime(cut.length)}`)
      : line(1, 'SHADOW CUT', null, opening ? `in ~${clock(opening.seconds)}` : '', opening ? 'the shadow is sweeping toward you' : 'no frozen glass on this side yet'));
    this.write('ridge', ridge ? line(2, 'RIDGE DETOUR', ridge, `never melts <q>${travelTime(ridge.length)}</q>`, ['solid ground all the way', ...many(ridge.thermals, 'thermal'), ...many(ridge.cairns, 'unlit cairn')].join(' · '))
      : line(2, 'RIDGE DETOUR', null, '', 'no land route'));
    if (shrine) this.write('shrine', line(3, 'VIA SHRINE', shrine, `sun +0:${SHRINE_HOLD} <q class="price">${shrine.added >= 1 ? `costs ${clock(shrine.added)}` : 'on the way'}</q>`, `${shrine.wait > 0 ? `opens in ${clock(shrine.wait)}` : 'open now'}, step off to claim it`));
    this.parts.shrine.hidden = !shrine;
    for (const key of ['cut', 'ridge', 'shrine']) this.parts[key].classList.toggle('chosen', taking === key);
  }

  cue(offer) {
    if (!offer) return '';
    if (offer.kind === 'mirror') {
      const done = Math.round(offer.mirror.progress * 100), number = this.tasks.litCount + 1;
      return offer.shaded ? '<b>MIRROR IN SHADE</b> wait for the shadow to pass' : `<kbd>E</kbd> ALIGN MIRROR ${number} <span class="dial"><i style="width:${done}%"></i></span> <b>${done}%</b>`;
    }
    if (offer.kind === 'shrine') return offer.sealed ? '<b>SHRINE SEALED</b> opens when the shadow touches it' : '<kbd>E</kbd> OPEN SHADOW-SHRINE';
    return '<kbd>E</kbd> LIGHT CAIRN';
  }

  announce(event, seconds = 3.8) {
    this.write('notice', `<b>${event.text}</b>${event.detail ? `<span>${event.detail}</span>` : ''}`);
    this.noticeLeft = seconds;
    this.parts.notice.hidden = false;
  }

  /** The journey card: how each mirror was reached, then what the choices added up to. */
  showEnding(won) {
    const t = this.tasks, saved = t.journey.reduce((sum, leg) => sum + leg.saved, 0), cuts = t.journey.filter((leg) => leg.glass).length;
    const legs = t.journey.map((leg, i) => `<li class="${leg.glass ? 'cut' : 'ridge'}"><b>${i + 1} ${leg.name}</b><span>${leg.glass ? 'Shadow Cut' : 'Ridge Detour'}${leg.glass && leg.saved ? ` <em>−${clock(leg.saved)}</em>` : ''}${leg.shrines ? ` <u>◆${leg.shrines}</u>` : ''}</span></li>`).join('');
    this.write('ending', `<h2>${won ? `DUSK HELD <em>${clock(this.shadow.secondsToDusk)} TO SPARE</em>` : `THE SUN HAS SET <em>${t.litCount}/5 MIRRORS</em>`}</h2>
      <ol>${legs}</ol>
      <p><b>${cuts}</b> Shadow Cuts saved <b>${clock(saved)}</b> · <b>${t.openedCount}/12</b> shrines held the sun <b>${clock(t.openedCount * SHRINE_HOLD)}</b> · <b>${t.cairnCount}/18</b> cairns</p>
      <button id="again" type="button">PLAY AGAIN <kbd>R</kbd></button>`);
    this.parts.ending.hidden = false;
    document.body.classList.add('journey-over');
  }

  hideEnding() { this.parts.ending.hidden = true; this.noticeLeft = 0; document.body.classList.remove('journey-over'); }
  fadeHook() { this.parts.hook.classList.add('gone'); }
}
