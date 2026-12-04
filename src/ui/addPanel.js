// Object creation panel: placement mode, orbit options and the three types.
import { CREATORS } from '../objects/bodyFactory.js';

export class AddPanel {
  constructor(element, store, { onCreate }) {
    this.element = element;
    this.store = store;
    const $ = (s) => element.querySelector(s);
    this.primary = $('#primary');
    this.eccentricity = $('#eccentricity');
    this.apsis = $('#apsis');
    const orbitOptions = $('#orbit-options');
    const output = $('#eccentricity-value');
    this.mode = 'orbit';
    for (const input of element.querySelectorAll('input[name="mode"]')) {
      input.addEventListener('change', () => {
        this.mode = input.value;
        orbitOptions.hidden = this.mode !== 'orbit';
      });
    }
    const describe = () => {
      const e = Number(this.eccentricity.value);
      output.textContent = e === 0 ? '0 (circle)' : e.toFixed(2);
      this.apsis.disabled = e === 0;
    };
    this.eccentricity.addEventListener('input', describe);
    describe();

    const types = $('#types');
    this.buttons = new Map();
    let group = null;
    for (const [kind, { label, group: heading }] of Object.entries(CREATORS)) {
      if (heading !== group) {
        group = heading;
        const title = document.createElement('div');
        title.className = 'type-group';
        title.textContent = heading;
        types.append(title);
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `type type-${kind}`;
      button.textContent = heading === 'Planets' ? `Add ${label}` : label;
      button.addEventListener('click', () => onCreate(kind));
      types.append(button);
      this.buttons.set(kind, button);
    }
    store.subscribe((event) => {
      this.refreshPrimaries();
      // Nothing to orbit in an empty universe.
      if (event === 'remove' && store.bodies.length === 0) this.setMode('still');
    });
    this.refreshPrimaries();
  }

  setMode(mode) {
    const input = this.element.querySelector(`input[name="mode"][value="${mode}"]`);
    input.checked = true;
    input.dispatchEvent(new Event('change'));
  }

  refreshPrimaries() {
    const previous = this.primary.value;
    this.primary.replaceChildren(new Option('Automatic (strongest pull)', ''));
    for (const body of this.store.bodies) this.primary.add(new Option(body.name, body.id));
    this.primary.value = previous;
    if (this.primary.selectedIndex < 0) this.primary.value = '';
  }

  get options() {
    return {
      mode: this.mode,
      primary: this.store.bodies.find((b) => String(b.id) === this.primary.value) ?? null,
      eccentricity: Number(this.eccentricity.value),
      apsis: this.apsis.value,
    };
  }

  setActive(kind) {
    for (const [k, button] of this.buttons) button.classList.toggle('active', k === kind);
  }

  show(visible) {
    if (visible) this.refreshPrimaries();
    this.element.hidden = !visible;
  }
}
