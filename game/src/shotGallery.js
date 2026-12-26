// Bookmarks: ?shot=cover|flight|atlas|dusk jumps the live game to a moment of one day. Three set that day's progress outright; dusk plays the whole of it.
import { OVERLOOK } from './basinSites.js';
import { polar } from './fieldKit.js';
import { CRUISE } from './mirrorTasks.js';
import { NOON } from './noonlight.js';
import { DEG } from './sundialShadow.js';

const SHOTS = {
  /** Heeled over on the sunlit bank, turning for the frozen bridge between two reaches of molten glass. */
  cover(game) {
    setSun(game, 14);
    light(game, 64, ['amphitheater', 'observatory'], [2, 3, 4, 5], 7, 5);
    carve(game, polar(17.5, 266), polar(36, 264), 20, [[0.2, 0], [1.45, 1], [0.35, 0.2]]);
    const at = game.skiff.position, aim = facing(at, { x: 0, z: 0 });
    game.camera.stage(offset(at, aim, -20, 5.6, 9.2, game), offset(at, aim, 40, 7.6, 5.4, game), 61);
  },

  /** A real take-off from the Salt Flats thermal, caught 14 m up with the molten ring still to cross. */
  flight(game) {
    const { skiff, tasks, wing, shadow } = game, thermal = tasks.thermals[7], at = skiff.position;
    setSun(game, 62);
    light(game, 88, ['amphitheater', 'observatory'], [2, 3, 4], 7, 5);
    ride(game, thermal.x, thermal.z, facing(thermal, { x: 0, z: 0 }), 0);
    tasks.choice = 3;
    game.takeWing();
    while (wing.up < 14) { wing.fly(1 / 60, 0.3, shadow); skiff.animate(0, 1 / 60); wing.animate(1 / 60); }
    game.hud.parts.hook.hidden = true; // one headline
    game.camera.stage(offset(at, skiff.heading, -15, -13, 24, game), offset(at, skiff.heading, 3, 1, 16.4, game), 60);
  },

  /** The World Atlas over a different shore: the white Salt Flats, the amphitheater's fins and the late shadow. */
  atlas(game) {
    setSun(game, 93);
    light(game, 100, ['amphitheater', 'windmill'], [2, 3, 4, 5, 6, 8], 11, 9);
    const third = game.landmarks.mirrors.find((m) => m.id === 'observatory');
    game.tasks.turnDial(third, 2.4); // the real alignment: the planner prices the third road for the headline
    third.beam.grow = 1;
    game.noonlight.amount = 72;
    const far = polar(136, 312);
    carve(game, polar(137, 234), polar(128, 262), 16, [[0.5, 0], [0.4, -1]]);
    const at = game.skiff.position, aim = facing(at, far);
    game.camera.stage(offset(at, aim, -22, 0.1, 9, game), offset(at, aim, 40, 0.1, 9, game), 60);
    const next = game.landmarks.mirrors.find((m) => m.id === 'gate');
    game.tasks.pin(next.x, next.z);
    game.atlas.toggle(true);
  },

  /** The end of a fast-forwarded run: five beams in the dusk sky over the Journey Report that run wrote. */
  dusk(game) {
    fastForward(game);
    const yaw = facing(OVERLOOK, { x: 0, z: 0 });
    ride(game, OVERLOOK.x, OVERLOOK.z, yaw - 0.9, 0);
    game.surveyor.dismount(game.skiff, game.scene, game.shadow);
    const stand = { x: OVERLOOK.x + Math.cos(yaw) * 5.5 + Math.sin(yaw), z: OVERLOOK.z - Math.sin(yaw) * 5.5 + Math.cos(yaw) };
    game.surveyor.place(stand.x, stand.z, yaw, game.shadow);
    game.mounted = false;
    game.tasks.finished.after = 0;
    game.report.open(true);
    game.camera.stage(offset(OVERLOOK, yaw, -23, -2, 8, game), offset(OVERLOOK, yaw, 60, 4, 4.5, game), 62);
  },
};

export function poseShot(game, name) { SHOTS[name]?.(game); }

const facing = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);

/** Eye or target placed ahead / to the right of a point, at a height above its ground. */
function offset(p, yaw, ahead, right, height, game) {
  return [p.x + Math.sin(yaw) * ahead - Math.cos(yaw) * right, game.terrain.brinkAt(p.x, p.z) + height, p.z + Math.cos(yaw) * ahead + Math.sin(yaw) * right];
}

function setSun(game, degrees) { game.shadow.setElapsed((degrees * DEG - game.shadow.startAngle) / game.shadow.rate); }

/** Sets the day's progress outright: the Noonlight stored, which mirrors are lit (with their Sunroads), the shrines opened, how many are found, cairns lit. */
function light(game, noonlight, mirrors, opened, found, cairns) {
  const { tasks, landmarks } = game;
  game.noonlight.amount = noonlight;
  tasks.target = null;
  for (const m of landmarks.mirrors) landmarks.setLit(m, mirrors.includes(m.id), true);
  tasks.fuseRoads();
  tasks.shrines.forEach((s, i) => { s.opened = opened.includes(i); s.known = i < found; });
  tasks.cairns.forEach((c, i) => { c.lit = i < cairns; });
}

function ride(game, x, z, heading, speed) {
  game.skiff.place(x, z, heading, game.shadow);
  game.skiff.velocity.set(Math.sin(heading) * speed, Math.cos(heading) * speed);
}

/** Really drives the skiff through [seconds, steer] stretches under full boost, so lean, tracks and dust are its own. */
function carve(game, from, toward, speed, stretches) {
  const { skiff, shadow, tasks } = game;
  ride(game, from.x, from.z, facing(from, toward), speed);
  for (const [seconds, steer] of stretches) {
    for (let i = 0; i < seconds * 60; i++) { skiff.drive(1 / 60, { throttle: 1, steer, boost: true, brake: false }, shadow, tasks.thermals); skiff.dust.update(1 / 60); }
  }
}

/** Plays a whole day at quoted ride times: the real planner picks each leg on the live clock, priceRoute moves the Noonlight and MirrorTasks logs the way. */
function fastForward({ tasks, shadow, noonlight, terrain, skiff, surveyor, wing }) {
  let at = polar(-67, 78);
  const pass = (seconds) => { for (let s = 0; s < seconds; s += 0.5) { shadow.advance(0.5); noonlight.tick(0.5, at, false); tasks.trace(0.5, at); } };
  /** Will the glass still be there when the skiff reaches it? */
  const holds = ({ points }) => {
    let seconds = -shadow.hold;
    return points.every((p, i) => {
      if (i) seconds += metres(p, points[i - 1]) / CRUISE;
      return !terrain.isOpenChasm(p.x, p.z, { freezes: (x, z, margin) => shadow.freezes(x, z, margin, Math.max(0, seconds)) });
    });
  };
  const choose = () => {
    tasks.plan(at);
    const { cut, ridge, sky } = tasks.routes, best = cut && holds(cut) ? cut : ridge;
    return sky && noonlight.canFly && sky.arrival < (best?.arrival ?? 999) ? sky : best;
  };
  const ride = (goal) => {
    tasks.pin(goal.x, goal.z);
    let route = choose();
    for (let waited = 0; !route && waited < 180; waited++) { pass(1); route = choose(); } // some places are only reached over glass
    if (!route) return;
    const fare = route.arc ? NOON.flight : 0;
    noonlight.add(noonlight.priceRoute(route) + fare);
    noonlight.spend(fare);
    wing.metresFlown += route.gone ?? 0;
    for (const p of route.points.slice(1)) {
      const seconds = metres(at, p) / (p.air ?? CRUISE);
      shadow.advance(seconds);
      tasks.trace(seconds, p, p.air);
      at = p;
      for (const s of tasks.shrines) if (metres(s, p) < 45) s.known = true;
      for (const c of tasks.cairns) if (!c.lit && metres(c, p) < 9) tasks.lightCairn(c, skiff, surveyor);
    }
  };
  for (const stop of DAY_PLAN) {
    if (typeof stop === 'number') {
      const shrine = tasks.shrines[stop];
      if (!shrine.known) continue; // never found on this run
      ride(shrine);
      while (!shadow.unlocksShrine(shrine) && shadow.secondsUntil(shrine.x, shrine.z) < 180) pass(1);
      tasks.openShrine(shrine, skiff);
    } else if (stop.startsWith('cairn')) ride(tasks.cairns[Number(stop.slice(6))]);
    else {
      const mirror = tasks.mirrors.find((m) => m.id === stop);
      ride(mirror);
      for (let waited = 0; waited < 180 && (shadow.freezes(mirror.x, mirror.z) || !noonlight.canAlign); waited++) pass(1); // short of Noonlight, stand in the sun
      for (let turns = 0; turns < 9 && !mirror.lit; turns++) { tasks.turnDial(mirror, 0.5); pass(0.5); }
      mirror.beam.grow = 1;
    }
  }
}

const DAY_PLAN = ['gate', 'observatory', 2, 3, 4, 5, 'cairn 9', 6, 7, 'cairn 10', 8, 9, 10, 'cairn 11', 'viaduct', 'amphitheater', 'cairn 12', 11, 'cairn 17', 'cairn 2', 'cairn 15', 'cairn 16', 'cairn 0', 'cairn 1', 'windmill'];
const metres = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
