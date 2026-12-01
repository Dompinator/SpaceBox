// Bottom toolbar: Add button and simulation controls.
import { PHYSICS_PRESETS, TIME_RATES } from '../config/settings.js';
import { duration } from './format.js';

export class Toolbar {
  constructor(root, simulation, { onToggleAdd, onReset }) {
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
    this.play.addEventListener('click', () => this.toggle());
    $('reset').addEventListener('click', onReset);
    this.add.addEventListener('click', onToggleAdd);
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
    this.clock.textContent = `${sim.time === 0 ? 'Day 0' : `Day ${(sim.time / 86400).toFixed(1)}`}${slow}`;
  }
}
