// Bottom toolbar: Add button and simulation controls.
import { PHYSICS_PRESETS, GRAPHICS_PRESETS, TIME_RATES } from '../config/settings.js';
import { duration } from './format.js';

export class Toolbar {
  constructor(root, simulation, { graphics, onGraphics, onToggleAdd, onNewUniverse }) {
    const $ = (id) => root.querySelector(`#${id}`);
    this.simulation = simulation;
    this.play = $('play');
    this.clock = $('clock');
    this.add = $('add-button');
    const rate = $('rate');
    for (const { label, value } of TIME_RATES) rate.add(new Option(label, value));
    rate.value = simulation.rate;
    rate.addEventListener('change', () => { simulation.rate = Number(rate.value); });
    const accuracy = $('accuracy');
    for (const [key, preset] of Object.entries(PHYSICS_PRESETS)) accuracy.add(new Option(preset.label, key));
    accuracy.value = 'standard';
    accuracy.addEventListener('change', () => { simulation.preset = PHYSICS_PRESETS[accuracy.value]; });
    const quality = $('graphics');
    for (const [key, preset] of Object.entries(GRAPHICS_PRESETS)) {
      quality.add(new Option(`${preset.label} · ${preset.particles.toLocaleString('en-US')} particles`, key));
    }
    quality.value = graphics;
    quality.addEventListener('change', () => onGraphics(quality.value));
    this.play.addEventListener('click', () => this.toggle());
    $('new-universe').addEventListener('click', onNewUniverse);
    this.rate = rate;
    this.add.addEventListener('click', onToggleAdd);
  }

  setRate(value) {
    this.rate.value = value;
    this.simulation.rate = value;
  }

  toggle() {
    this.simulation.running = !this.simulation.running;
    this.update();
  }

  update() {
    const sim = this.simulation;
    this.play.textContent = sim.running ? 'Pause' : 'Play';
    this.play.setAttribute('aria-pressed', String(sim.running));
    const slow = sim.limited ? ` (running at ${duration(sim.achievedRate)} per second)` : '';
    const day = sim.time === 0 ? 'Day 0' : `Day ${(sim.time / 86400).toFixed(sim.time < 864000 ? 2 : 1)}`;
    this.clock.textContent = `${day}${slow}`;
  }
}
