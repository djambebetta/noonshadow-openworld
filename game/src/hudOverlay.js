// A light HUD of parchment pills: the task, the route call and its price, how you travel, your Noonlight, and what E does here.
import { clock } from './fieldKit.js';
import { SHRINE_HOLD } from './mirrorTasks.js';
import { NOON, signed } from './noonlight.js';
import { travelTime } from './worldAtlas.js';

const PARTS = ['task', 'cut', 'ridge', 'shrine', 'hook', 'routes', 'travel-modes', 'noonlight', 'prompt', 'notice'];

export class HudOverlay {
  constructor(tasks, shadow, noonlight) {
    this.tasks = tasks;
    this.shadow = shadow;
    this.noonlight = noonlight;
    this.parts = Object.fromEntries(PARTS.map((id) => [id, document.getElementById(id)]));
    this.noticeLeft = 0;
    this.written = {};
  }

  write(id, html) { if (this.written[id] !== html) { this.parts[id].innerHTML = html; this.written[id] = html; } }

  update(dt, { traveller, mounted, speed, stamina, offer, canBoard, lift, skiffAway }) {
    const goal = this.tasks.target, metres = goal ? Math.round(Math.hypot(goal.x - traveller.x, goal.z - traveller.z)) : 0;
    this.writeTask(goal, metres);
    this.writeRoutes();
    this.parts.routes.hidden = !goal || metres < 14;
    const chip = (on, text) => `<b class="chip ${on ? 'on' : ''}">${text}</b>`, light = Math.floor(this.noonlight.amount);
    this.write('travel-modes', mounted
      ? chip(false, '<kbd>E</kbd>ON FOOT') + chip(true, `SAND-SKIFF ${Math.round(speed * 3.6)} km/h`)
      : chip(true, stamina < 0.15 ? 'OUT OF BREATH' : 'ON FOOT') + chip(false, canBoard ? '<kbd>E</kbd>SAND-SKIFF' : `SAND-SKIFF ${Math.round(skiffAway)} m`));
    this.write('noonlight', `NOONLIGHT <i class="gauge ${lift ? 'charged' : ''}"><i style="width:${light}%"></i></i> <b>${light}</b>`);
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

  /** Each call in seven words at most: its time, the Noonlight it brings or takes, and the one thing to watch. */
  writeRoutes() {
    const { cut, ridge, shrine } = this.tasks.routes, opening = this.tasks.planner.opening, taking = this.tasks.taking;
    const line = (key, name, figure, route, stakes) => `<kbd>${key}</kbd><b>${name}</b><q>${figure}</q><em>${route ? `· ${signed(route.light)}` : ''}</em><small>${stakes}</small>`;
    this.write('cut', cut ? line(1, 'SHADOW CUT', travelTime(cut.length), cut, `melts in <u>${clock(cut.secondsLeft)}</u>`)
      : line(1, 'SHADOW CUT', '', null, opening ? `opens in ~${clock(opening.seconds)}` : 'no shortcut yet'));
    this.write('ridge', ridge ? line(2, 'RIDGE DETOUR', travelTime(ridge.length), ridge, 'never melts') : line(2, 'RIDGE DETOUR', '', null, 'no land route'));
    if (shrine) this.write('shrine', line(3, 'VIA SHRINE', `+0:${SHRINE_HOLD} sun`, shrine, shrine.wait > 0 ? `opens <u>${clock(shrine.wait)}</u>` : 'open now'));
    this.parts.shrine.hidden = !shrine;
    for (const key of ['cut', 'ridge', 'shrine']) this.parts[key].classList.toggle('chosen', taking === key);
  }

  cue(offer) {
    if (!offer) return '';
    if (offer.kind === 'mirror') {
      const done = Math.round(offer.mirror.progress * 100), number = this.tasks.litCount + 1;
      if (offer.shaded) return '<b>MIRROR IN SHADE</b> wait for the shadow to pass';
      return offer.short ? `<b>MIRROR NEEDS ${NOON.mirror} NOONLIGHT</b> · stand in the sun` : `<kbd>E</kbd> ALIGN MIRROR ${number} <span class="dial"><i style="width:${done}%"></i></span> <b>${done}%</b>`;
    }
    if (offer.kind === 'shrine') return offer.sealed ? '<b>SHRINE SEALED</b> opens when the shadow touches it' : '<kbd>E</kbd> OPEN SHADOW-SHRINE';
    return '<kbd>E</kbd> LIGHT CAIRN';
  }

  /** A Sunroad that shortens the way on gets the headline: SUNROAD FUSED · Viaduct Arch 0:42 → 0:17. */
  announce({ text, detail, shortcut }, seconds = 3.8) {
    this.write('notice', shortcut ? `<strong>${text} <i>· ${shortcut.to}</i> ${shortcut.without} → ${shortcut.now}</strong>` : `<b>${text}</b>${detail ? `<span>${detail}</span>` : ''}`);
    this.parts.notice.classList.toggle('headline', Boolean(shortcut));
    this.noticeLeft = seconds;
    this.parts.notice.hidden = false;
  }

  fadeHook() { this.parts.hook.classList.add('gone'); }
}
