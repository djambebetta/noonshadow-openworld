// Keyboard and mouse, turned into intentions: steer, boost, fly, interact, choose a route, look around, pin the map.
export class InputControls {
  constructor(surface) {
    this.held = new Set();
    this.pressed = new Set();
    this.listeners = {};
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (GAME_KEYS.has(e.code)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.held.add(e.code);
      this.emit('gesture');
    });
    window.addEventListener('keyup', (e) => this.held.delete(e.code));
    window.addEventListener('blur', () => this.held.clear());

    let dragging = false;
    surface.addEventListener('contextmenu', (e) => e.preventDefault());
    surface.addEventListener('pointerdown', (e) => { dragging = true; surface.setPointerCapture(e.pointerId); this.emit('gesture'); });
    surface.addEventListener('pointermove', (e) => { if (dragging) this.emit('look', e.movementX, e.movementY); });
    for (const end of ['pointerup', 'pointercancel']) surface.addEventListener(end, () => { dragging = false; });
    document.getElementById('atlas-map').addEventListener('click', (e) => this.emit('pin', e));
    document.getElementById('atlas-close').addEventListener('click', () => this.emit('atlas'));
    document.getElementById('minimap').addEventListener('click', () => this.emit('atlas'));
    document.getElementById('cut').addEventListener('click', () => this.emit('route', 1));
    document.getElementById('ridge').addEventListener('click', () => this.emit('route', 2));
    document.getElementById('sky').addEventListener('click', () => this.emit('route', 3));
    document.getElementById('journey-report').addEventListener('click', (e) => { if (e.target.closest('#again')) this.emit('restart'); });
  }

  on(name, handler) { this.listeners[name] = handler; return this; }
  emit(name, ...args) { this.listeners[name]?.(...args); }
  down(...codes) { return codes.some((c) => this.held.has(c)); }
  /** True once per key press; endFrame() forgets presses nobody asked about. */
  tapped(code) { return this.pressed.delete(code); }
  endFrame() { this.pressed.clear(); }

  get control() {
    return {
      throttle: (this.down('KeyW', 'ArrowUp') ? 1 : 0) - (this.down('KeyS', 'ArrowDown') ? 1 : 0),
      steer: (this.down('KeyD', 'ArrowRight') ? 1 : 0) - (this.down('KeyA', 'ArrowLeft') ? 1 : 0),
      boost: this.down('ShiftLeft', 'ShiftRight'),
      brake: this.down('Space'),
      jump: this.down('Space'),
      work: this.down('KeyE', 'Space'),
    };
  }
}

const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyE', 'KeyF', 'KeyM', 'KeyR', 'KeyN', 'Digit1', 'Digit2', 'Digit3']);
