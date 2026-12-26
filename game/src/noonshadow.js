// NOONSHADOW: wires the basin together and runs it on a fixed step.
import { SundialShadow, SHADOW_BAND_GLSL, bandUniforms } from './sundialShadow.js';
import { Sailwing } from './sailwing.js';
import { NOON, Noonlight, signed } from './noonlight.js';
import { SUNROADS } from './beamRoads.js';
import { JourneyReport } from './journeyReport.js';
import { CanyonTerrain } from './canyonTerrain.js';
import { SandSkiff } from './sandSkiff.js';
import { SurveyorFoot } from './surveyorFoot.js';
import { CRUISE, MirrorTasks } from './mirrorTasks.js';
import { WorldAtlas } from './worldAtlas.js';
import { ChaseCamera } from './chaseCamera.js';
import { createPaintbox } from './paintedMaterials.js';
import { DesertAudio } from './desertAudio.js';
import { HudOverlay } from './hudOverlay.js';
import { LandmarkTags } from './landmarkTags.js';
import { InputControls } from './inputControls.js';
import { HorizonLandmarks } from './horizonLandmarks.js';
import { poseShot } from './shotGallery.js';

const FIXED_STEP = 1 / 60;
const START = { x: 28, z: -66, heading: -2.95 }; // facing the first shadow-bridge, the observatory beyond it

class Noonshadow {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.outputEncoding = THREE.LinearEncoding; // colours are painted as seen, no tone curve
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.paint = createPaintbox({ bandUniforms, bandGlsl: SHADOW_BAND_GLSL });
    this.shadow = new SundialShadow();
    this.noonlight = new Noonlight(this.shadow, CRUISE);
    this.terrain = new CanyonTerrain(this.paint);
    this.landmarks = new HorizonLandmarks(this.paint, this.terrain);
    this.skiff = new SandSkiff(this.paint, this.terrain, this.noonlight);
    this.surveyor = new SurveyorFoot(this.paint, this.terrain);
    this.wing = new Sailwing(this.paint, this.skiff, this.terrain);
    this.tasks = new MirrorTasks(this.paint, this.terrain, this.landmarks, this.shadow, this.noonlight, this.wing);
    this.camera = new ChaseCamera(this.terrain);
    this.atlas = new WorldAtlas(this.terrain, this.tasks, this.shadow);
    this.hud = new HudOverlay(this.tasks, this.shadow, this.noonlight);
    this.report = new JourneyReport({ tasks: this.tasks, shadow: this.shadow, noonlight: this.noonlight, atlas: this.atlas, signed, roads: SUNROADS });
    this.tags = new LandmarkTags(this.landmarks, this.tasks, this.shadow);
    this.audio = new DesertAudio();
    this.input = new InputControls(canvas);
    this.scene.add(this.terrain.group, this.landmarks.group, this.tasks.group, this.skiff.root, this.skiff.dust.points, this.skiff.tracks.mesh);
    this.lightTheBasin();
    this.bindControls();
    this.time = 0;
    this.owed = 0;
    this.begin();
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  get traveller() { return this.mounted ? this.skiff.position : this.surveyor.position; }
  get heading() { return this.mounted ? this.skiff.heading : this.surveyor.heading; }
  get speed() { return this.mounted ? this.skiff.speed : this.surveyor.speed; }

  lightTheBasin() {
    this.scene.fog = new THREE.FogExp2('#ffd9a6', 0.00115);
    this.skyLight = new THREE.HemisphereLight('#dff2f5', '#e9a272', 0.62);
    this.sun = new THREE.DirectionalLight('#fff0cc', 0.62);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -80, right: 80, top: 80, bottom: -80, near: 10, far: 420 });
    this.sun.shadow.bias = -0.0012;
    this.sun.shadow.normalBias = 0.35;
    this.fill = new THREE.DirectionalLight('#ffd0a8', 0.24); // bounce from the lit canyon wall behind you
    this.scene.add(this.skyLight, this.sun, this.sun.target, this.fill, this.fill.target);
  }

  begin() {
    this.shadow.setElapsed(0);
    this.tasks.reset();
    const first = this.tasks.mirrors.find((m) => m.id === 'observatory');
    this.tasks.pin(first.x, first.z);
    this.skiff.topSpeed = 23;
    this.skiff.place(START.x, START.z, START.heading, this.shadow);
    this.mounted = true;
    this.surveyor.board(this.skiff);
    this.camera.snapTo(this.skiff.position, START.heading);
    this.camera.glanceAt({ x: 0, z: 0 }); // the first sight is the Great Sundial; driving off swings the view forward
    this.safe = { x: START.x, z: START.z };
    this.atlas.toggle(false);
    this.report.close();
    this.endingShown = false;
    this.hud.announce({ text: 'Bring five beams to the Great Sundial', detail: 'WASD drive · Shift boost · Space drift · E step off · F fly from a thermal · drag to look' }, 9);
  }

  bindControls() {
    this.input
      .on('gesture', () => this.audio.unlock())
      .on('look', (dx, dy) => this.camera.peek(dx, dy))
      .on('atlas', () => this.atlas.toggle())
      .on('route', (n) => this.chooseRoute(n))
      .on('restart', () => this.begin())
      .on('pin', (event) => { const p = this.atlas.pick(event); if (p) { this.tasks.pin(p.x, p.z); this.tasks.plan(this.traveller); this.audio.mark('pin'); } });
  }

  chooseRoute(n) { this.tasks.choice = n; this.tasks.ribbon.lay(this.tasks.route); this.audio.mark('pin'); }

  handleTaps() {
    const { input } = this;
    if (input.tapped('KeyM')) this.atlas.toggle();
    if (input.tapped('Digit1')) this.chooseRoute(1);
    if (input.tapped('Digit2')) this.chooseRoute(2);
    if (input.tapped('Digit3')) this.chooseRoute(3);
    if (input.tapped('KeyN')) this.hud.announce({ text: this.audio.toggleMute() ? 'Sound off' : 'Sound on' }, 1.5);
    if (input.tapped('KeyR')) { if (this.endingShown) this.begin(); else this.recover('Back on solid ground'); }
    if (this.atlas.open || this.endingShown || this.wing.flying) return;
    if (input.tapped('KeyE')) this.interact();
    if (input.tapped('KeyF')) this.takeWing();
  }

  /** F: the thermal under the skiff throws it into the air. With the Sky Lift chosen it leaves on the planner's own bearing, else the way it is pointing. */
  takeWing() {
    const { tasks, noonlight } = this, thermal = this.mounted && this.wing.thermalUnder(tasks.thermals), { sky } = tasks.routes;
    if (!thermal || !noonlight.canFly) { this.hud.announce({ text: `The Sailwing needs a thermal and ${NOON.flight} Noonlight` }, 2); return; }
    noonlight.spend(NOON.flight);
    this.legBefore = tasks.leg.kind;
    this.wing.launch(thermal, tasks.taking === 'sky' && sky.thermal === thermal ? sky.heading : this.skiff.heading);
    this.audio.mark('thermal');
  }

  glide(dt, steer) {
    if (this.wing.fly(dt, steer, this.shadow) !== 'returned') return;
    this.tasks.leg.kind = this.legBefore;
    this.hud.announce({ text: 'Nowhere to land', detail: 'The wind set you back on your thermal' }, 2.6);
  }

  interact() {
    const offer = this.offer;
    if (offer?.kind === 'mirror') return;
    if (offer?.kind === 'shrine' && !offer.sealed) this.tasks.openShrine(offer.shrine, this.skiff);
    else if (offer?.kind === 'cairn') this.tasks.lightCairn(offer.cairn, this.skiff, this.surveyor);
    else if (this.mounted) {
      if (this.skiff.speed > 9) { this.hud.announce({ text: 'Slow down to step off' }, 1.6); return; }
      this.skiff.velocity.set(0, 0);
      this.mounted = false;
      this.surveyor.dismount(this.skiff, this.scene, this.shadow);
      this.camera.lookAhead(); // beside the skiff, not through it
    } else if (this.canBoard) { this.mounted = true; this.surveyor.board(this.skiff); }
  }

  get canBoard() { return !this.mounted && Math.hypot(this.skiff.position.x - this.surveyor.position.x, this.skiff.position.z - this.surveyor.position.z) < 6.5 && Math.abs(this.skiff.position.y - this.surveyor.position.y) < 5; }

  simulate(dt) {
    const control = this.input.control, idle = { throttle: 0, steer: 0, boost: false, brake: true, jump: false, work: false };
    const wasBoosting = this.skiff.boosting;
    this.look();
    if (!this.tasks.finished) this.shadow.advance(dt);
    const flying = this.wing.flying;
    if (flying) this.glide(dt, this.endingShown ? 0 : control.steer);
    else if (this.mounted) this.skiff.drive(dt, this.endingShown ? idle : control, this.shadow, this.tasks.thermals);
    else {
      const atDial = this.offer?.kind === 'mirror';
      this.surveyor.walk(dt, { ...control, jump: control.jump && !atDial }, this.camera.facing, this.shadow);
      const working = atDial && control.work && !this.offer.shaded && !this.offer.short;
      this.surveyor.reach += ((working ? 1 : 0) - this.surveyor.reach) * Math.min(1, dt * 9);
      if (working) { this.surveyor.heading = Math.atan2(this.offer.mirror.x - this.surveyor.position.x, this.offer.mirror.z - this.surveyor.position.z); this.tasks.turnDial(this.offer.mirror, dt); }
    }
    if (!this.tasks.finished && !flying) this.noonlight.tick(dt, this.traveller, this.mounted && this.skiff.boosting && !this.skiff.lift);
    if (this.skiff.boosting && !wasBoosting) this.audio.sailSnap();
    if (this.skiff.crashed) { this.audio.impact(); this.camera.bump(1); this.skiff.crashed = false; }
    if (this.skiff.caughtThermal) { this.skiff.caughtThermal = false; this.audio.mark('thermal'); this.hud.announce({ text: 'Thermal caught', detail: 'Boost is free for a moment, and F opens the Sailwing' }, 1.8); }
    if (!this.wing.flying) this.watchTheGlass();
    this.tasks.update(dt, this.traveller);
  }

  /** What E, or F over a thermal, would do here. Nothing in the air. */
  look() {
    if (this.wing.flying) { this.offer = null; return; }
    this.offer = this.tasks.offerAt(this.traveller, !this.mounted) ?? (this.mounted && this.wing.thermalUnder(this.tasks.thermals) ? { kind: 'thermal' } : null);
  }

  /** The bridge is only glass while shaded. Being on it when the shadow leaves drops you back to the last safe ground. */
  watchTheGlass() {
    const p = this.traveller, open = this.terrain.isOpenChasm(p.x, p.z, this.shadow);
    if (open && p.y < this.terrain.brinkAt(p.x, p.z) - 2.5) { this.recover('The shadow moved on and the glass melted'); this.audio.mark('fall'); this.camera.bump(1.4); }
    else if (!open && !this.shadow.freezes(p.x, p.z, -6) && this.terrain.heightAt(p.x, p.z) > this.terrain.brinkAt(p.x, p.z) - 0.2) { this.safe.x = p.x; this.safe.z = p.z; }
  }

  recover(message) {
    if (this.wing.flying) { this.wing.flying = false; this.safe = { ...this.wing.glide.thermal }; } // out of the air, back to the thermal
    if (this.mounted) this.skiff.place(this.safe.x, this.safe.z, this.skiff.heading, this.shadow);
    else this.surveyor.place(this.safe.x, this.safe.z, this.surveyor.heading, this.shadow, this.surveyor.position.y + 3);
    this.hud.announce({ text: message }, 2.6);
  }

  present(dt) {
    bandUniforms.uTime.value = this.time;
    const { shadow, skiff, surveyor, wing } = this, p = this.traveller;
    skiff.animate(this.time, dt);
    wing.animate(dt);
    if (wing.climbing) this.hud.announce({ headline: `SAILWING · ${wing.up} m UP` }, 0.5);
    surveyor.animate(this.time, dt, this.mounted ? skiff.speed : surveyor.speed + 5);
    this.camera.follow(dt, { position: p, heading: this.heading, speed: this.speed, mounted: this.mounted, boosting: this.mounted && skiff.boosting, flying: wing.flying }, this.time);
    this.camera.makeRoom(this.atlas.open, this.report.showing && this.landmarks.tip);
    this.landmarks.update(dt, shadow, this.camera.camera);
    this.tintForHour(p);
    for (const event of this.tasks.events.splice(0)) { this.hud.announce(event, event.shortcut ? 6 : undefined); this.audio.mark(event.kind); }
    if (this.tasks.finished && this.tasks.finished.after <= 0 && !this.endingShown) {
      this.endingShown = true;
      this.atlas.toggle(false);
      this.report.open(this.tasks.finished.won);
      this.camera.glanceAt({ x: 0, z: 0 }); // the crowned Sundial stands in the sky above the page
    }
    this.hud.update(dt, { traveller: p, mounted: this.mounted, speed: this.speed, lift: skiff.lift > 0, up: wing.flying ? wing.up : undefined, stamina: surveyor.stamina, offer: this.offer, canBoard: this.canBoard, skiffAway: Math.hypot(skiff.position.x - p.x, skiff.position.z - p.z) });
    this.tags.update(this.camera.camera, p, skiff.position);
    this.atlas.drawMinimap(p, this.heading, this.mounted);
    this.atlas.drawAtlas(p, this.heading, this.mounted);
    this.audio.update(this.time, this.speed, this.mounted && !wing.flying, skiff.drifting);
    this.renderer.render(this.scene, this.camera.camera);
  }

  tintForHour(p) {
    const dusk = this.shadow.duskAmount, { dirX, dirZ } = this.shadow, climb = 0.72 - 0.26 * dusk;
    this.sun.target.position.copy(p);
    this.sun.position.set(p.x - dirX * 170, p.y + 170 * climb, p.z - dirZ * 170);
    this.fill.target.position.copy(p);
    this.fill.position.set(p.x + dirX * 80 - dirZ * 50, p.y + 60, p.z + dirZ * 80 + dirX * 50);
    this.sun.color.set('#fff0cc').lerp(DUSK.sun, dusk);
    this.skyLight.color.set('#dff2f5').lerp(DUSK.sky, dusk);
    this.scene.fog.color.set('#ffd9a6').lerp(DUSK.air, dusk);
    this.paint.air.uAir.value.copy(this.scene.fog.color);
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.sharpness ??= Math.min(window.devicePixelRatio || 1, 1.75);
    this.renderer.setPixelRatio(this.sharpness);
    this.renderer.setSize(w, h, false);
    this.camera.camera.aspect = w / h;
    this.camera.camera.updateProjectionMatrix();
  }

  run() {
    let last = performance.now();
    const frame = (now) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      this.handleTaps();
      if (!this.atlas.open) {
        this.time += dt;
        this.owed += dt;
        while (this.owed >= FIXED_STEP) { this.simulate(FIXED_STEP); this.owed -= FIXED_STEP; }
        if (this.time > 9) this.hud.fadeHook();
      }
      this.input.endFrame();
      this.easeLoad(dt); // before drawing: a resize clears the canvas
      this.present(dt);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  /** On slow machines, trade sharpness for a steady frame rate. */
  easeLoad(dt) {
    this.pace = (this.pace ?? 0.016) * 0.97 + dt * 0.03;
    if (this.pace < 0.03 || this.time < 3 || this.sharpness <= 0.6) return;
    this.sharpness = Math.max(0.6, this.sharpness - 0.25);
    this.pace = 0.016;
    this.resize();
  }

  /** Renders one posed moment for the gallery and tells the capture script it is ready. */
  exhibit(name) {
    this.hud.noticeLeft = 0;
    poseShot(this, name);
    this.time = 4;
    this.endingShown = Boolean(this.tasks.finished);
    this.tasks.plan(this.traveller);
    let frames = 3;
    const frame = () => {
      this.time += FIXED_STEP;
      this.look();
      this.tasks.update(0, this.traveller);
      this.tasks.events.length = 0;
      this.present(FIXED_STEP);
      if (--frames > 0) requestAnimationFrame(frame);
      else window.__shotReady = true;
    };
    requestAnimationFrame(frame);
  }
}

const DUSK = { sun: new THREE.Color('#ffb070'), sky: new THREE.Color('#c9a2dc'), air: new THREE.Color('#e8867c') };

const game = new Noonshadow(document.getElementById('world'));
const shot = new URLSearchParams(location.search).get('shot');
document.body.dataset.shot = shot ?? '';
if (shot) game.exhibit(shot);
else game.run();
window.noonshadow = game;
