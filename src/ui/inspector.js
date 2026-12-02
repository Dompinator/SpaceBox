// Right-hand properties sidebar. Values refresh while the simulation runs.
import * as fmt from './format.js';
import { TYPE_LABELS } from '../objects/bodyFactory.js';
import { findPrimaries, orbitalElements } from '../physics/orbits.js';
import { cross, scale, length, distance } from '../physics/vec3.js';

const vector = (v, f) => `x ${f(v[0])}\ny ${f(v[1])}\nz ${f(v[2])}`;

const SECTIONS = [
  ['Body', [['type', 'Type'], ['radius', 'Radius'], ['mass', 'Mass'], ['density', 'Density'], ['temperature', 'Temperature'], ['composition', 'Composition']]],
  ['Motion', [['speed', 'Speed'], ['velocity', 'Velocity'], ['position', 'Position'], ['primary', 'Orbiting'], ['separation', 'Distance'], ['relative', 'Relative speed'], ['eccentricity', 'Eccentricity'], ['period', 'Period']]],
  ['Rotation', [['rotation', 'Day length'], ['tilt', 'Axial tilt'], ['angle', 'Current angle'], ['spin', 'Spin ang. momentum'], ['orbital', 'Orbital ang. momentum']]],
];

export class Inspector {
  constructor(element, store, { onFocus, onDelete, onToggleHold, onImpact, onClose }) {
    this.element = element;
    this.store = store;
    this.body = null;
    this.fields = {};
    const $ = (selector) => element.querySelector(selector);
    this.name = $('#inspector-name');
    this.hold = $('#inspector-hold');
    const list = $('#inspector-values');
    for (const [title, rows] of SECTIONS) {
      const heading = document.createElement('h3');
      heading.textContent = title;
      const dl = document.createElement('dl');
      for (const [key, label] of rows) {
        const dt = document.createElement('dt');
        dt.textContent = label;
        const dd = document.createElement('dd');
        dl.append(dt, dd);
        this.fields[key] = { dt, dd };
      }
      list.append(heading, dl);
    }
    this.name.addEventListener('input', () => { if (this.body) this.body.name = this.name.value.trim() || 'Unnamed'; });
    $('#inspector-close').addEventListener('click', () => { this.close(); onClose?.(); });
    $('#inspector-focus').addEventListener('click', () => onFocus(this.body));
    $('#inspector-delete').addEventListener('click', () => onDelete(this.body));
    this.hold.addEventListener('click', () => { onToggleHold(this.body); this.update(); });
    this.impact = $('#impact');
    this.target = $('#impact-target');
    const speed = $('#impact-speed');
    const angle = $('#impact-angle');
    const describe = () => {
      $('#impact-speed-value').textContent = `${Number(speed.value).toFixed(1)} × escape speed`;
      $('#impact-angle-value').textContent = angle.value === '0' ? 'head-on' : `${angle.value}°`;
    };
    speed.addEventListener('input', describe);
    angle.addEventListener('input', describe);
    describe();
    $('#impact-go').addEventListener('click', () => {
      const target = store.bodies.find((b) => String(b.id) === this.target.value);
      if (target) onImpact(this.body, target, Number(speed.value), Number(angle.value));
    });
    store.subscribe((event, body) => {
      if (event === 'remove' && body === this.body) this.close();
      else this.refreshTargets();
    });
  }

  open(body) {
    this.body = body;
    this.name.value = body.name;
    this.element.hidden = false;
    this.refreshTargets();
    this.update();
  }

  close() {
    this.body = null;
    this.element.hidden = true;
  }

  refreshTargets() {
    if (!this.body) return;
    const previous = this.target.value;
    const others = this.store.bodies.filter((b) => b !== this.body && b.type !== 'star');
    this.target.replaceChildren(...others.map((b) => new Option(b.name, b.id)));
    if (others.some((b) => String(b.id) === previous)) this.target.value = previous;
    this.impact.hidden = this.body.type === 'star' || others.length === 0;
  }

  set(key, text) {
    const field = this.fields[key];
    field.dt.hidden = field.dd.hidden = text === null;
    if (text !== null && field.dd.textContent !== text) field.dd.textContent = text;
  }

  update() {
    const b = this.body;
    if (!b) return;
    const volume = (4 / 3) * Math.PI * b.radius ** 3;
    this.set('type', TYPE_LABELS[b.type]);
    this.set('radius', fmt.radius(b.radius));
    this.set('mass', `${fmt.mass(b.mass)}\n${fmt.number(b.mass)} kg`);
    this.set('density', `${fmt.number(b.mass / volume)} kg/m³`);
    this.set('temperature', `${Math.round(b.temperature)} K (${Math.round(b.temperature - 273.15)} °C)${b.type === 'star' ? '' : b.impactHeat > 1 ? ', estimated, includes impact heat' : ', estimated'}`);
    this.set('composition', b.composition.map(([n, f]) => `${n} ${(f * 100).toFixed(f < 0.01 ? 2 : 1)}%`).join('\n'));
    this.set('speed', fmt.speed(length(b.velocity)));
    this.set('velocity', vector(b.velocity, fmt.speed));
    this.set('position', vector(b.position, fmt.distance));

    const primary = findPrimaries(this.store.bodies).get(b);
    let orbital = null;
    if (primary) {
      const el = orbitalElements(b, primary);
      this.set('primary', primary.name);
      this.set('separation', fmt.distance(distance(b.position, primary.position)));
      this.set('relative', fmt.speed(el.relativeSpeed));
      this.set('eccentricity', b.fixed ? null : el.eccentricity.toFixed(4));
      this.set('period', b.fixed ? null : fmt.duration(el.period));
      const reduced = (b.mass * primary.mass) / (b.mass + primary.mass);
      const rel = b.position.map((v, k) => v - primary.position[k]);
      const vel = b.velocity.map((v, k) => v - primary.velocity[k]);
      orbital = length(scale(cross(rel, vel), reduced));
    } else {
      this.set('primary', 'Nothing (dominant body)');
      for (const key of ['separation', 'relative', 'eccentricity', 'period']) this.set(key, null);
    }
    this.set('rotation', fmt.duration(b.rotationPeriod));
    this.set('tilt', `${((b.axialTilt * 180) / Math.PI).toFixed(1)}°`);
    this.set('angle', `${(((b.rotationAngle * 180) / Math.PI + 360) % 360).toFixed(1)}°`);
    this.set('spin', `${fmt.number(b.inertiaFactor * b.mass * b.radius ** 2 * b.spinRate)} kg·m²/s`);
    this.set('orbital', orbital === null ? null : `${fmt.number(orbital)} kg·m²/s`);
    this.hold.textContent = b.fixed ? 'Release (let gravity act)' : 'Hold still';
  }
}
