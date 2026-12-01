// Placing a new body: follows the pointer, previews the result and commits it.
import { createBody } from '../objects/bodyFactory.js';
import { orbitalVelocity, dominantBodyAt, hillRadius, rocheLimit, findPrimaries } from '../physics/orbits.js';
import { updateTemperatures } from '../physics/thermal.js';
import { add, sub, scale, cross, normalize, length, distance } from '../physics/vec3.js';
import { PolyLine } from '../render/lines.js';
import * as fmt from '../ui/format.js';

const SEGMENTS = 256;

export class Placement {
  constructor({ store, simulation, rig, scene, panel, notices, hud, onPlaced, onEnd }) {
    Object.assign(this, { store, simulation, rig, panel, notices, hud, onPlaced, onEnd });
    this.pending = null;
    this.pointer = null;
    this.ring = new PolyLine(SEGMENTS + 1, 0x58d0ff, 0.9);
    this.radial = new PolyLine(2, 0x8895aa, 0.7);
    scene.add(this.ring.object, this.radial.object);
  }

  get active() { return this.pending !== null; }

  start(kind) {
    this.kind = kind;
    this.pending = createBody(kind);
    this.panel.setActive(kind);
    this.notices.show('Click in space to place the body. Shift+click places several. Esc cancels.', 0);
  }

  cancel() {
    if (!this.pending) return;
    this.pending = null;
    this.pointer = null;
    this.ring.object.visible = this.radial.object.visible = false;
    this.hud.hidden = true;
    this.panel.setActive(null);
    this.notices.hide();
    this.onEnd?.();
  }

  move(x, y) { this.pointer = { x, y }; }

  /** Work out what placing at the pointer would do. */
  solve(width, height) {
    if (!this.pending || !this.pointer) return null;
    const options = this.panel.options;
    const body = this.pending;
    const bodies = this.store.bodies;
    const planeAnchor = options.mode === 'orbit' && options.primary ? options.primary : this.rig.target;
    const point = this.rig.pointOnPlane(this.pointer.x, this.pointer.y, width, height, planeAnchor?.position[1] ?? 0);
    if (!point) return { error: 'Tilt the camera to look more from above.' };

    const overlapping = bodies.find((b) => distance(point, b.position) < (b.radius + body.radius) * 1.1);
    if (overlapping) return { point, error: `Too close: this would overlap ${overlapping.name}.` };
    if (options.mode === 'still') return { point, velocity: [0, 0, 0], fixed: true, lines: [`Held still at ${fmt.distance(length(point))} from the origin`] };

    const primary = options.primary ?? dominantBodyAt(bodies, point, body.mass);
    if (!primary) return { point, error: 'Orbit mode needs a more massive body. Use Still mode instead.' };
    if (primary.mass <= body.mass) return { point, error: `${primary.name} is not more massive than the new body.` };

    const { eccentricity, apsis } = options;
    const velocity = orbitalVelocity({ primary, position: point, mass: body.mass, eccentricity, apsis });
    const r = distance(point, primary.position);
    const e = eccentricity;
    const a = apsis === 'apoapsis' ? r / (1 + e) : r / (1 - e);
    const closest = a * (1 - e);
    const lines = [
      `Orbit around ${primary.name} at ${fmt.distance(r)}`,
      `Speed relative to it: ${fmt.speed(length(sub(velocity, primary.velocity)))}`,
    ];
    if (closest < primary.radius + body.radius) return { point, error: 'This orbit would hit the primary. Move farther out or lower the eccentricity.' };
    if (closest < rocheLimit(primary, { ...body, position: point })) lines.push('Warning: passes inside the Roche limit (tidal break-up is not simulated yet).');
    if (primary.fixed) lines.push('Note: the primary is held still.');
    const parent = findPrimaries(bodies).get(primary);
    if (parent && a * (1 + e) > 0.5 * hillRadius(primary, parent)) lines.push(`Warning: so far out that ${parent.name} may pull it away.`);
    return { point, velocity, fixed: false, primary, lines, ellipse: { a, e, apsis } };
  }

  update(width, height) {
    const s = this.solve(width, height);
    this.ring.object.visible = this.radial.object.visible = false;
    this.hud.hidden = !s;
    if (!s) return;
    this.hud.style.transform = `translate(${Math.min(this.pointer.x + 18, width - 290)}px, ${Math.min(this.pointer.y + 18, height - 190)}px)`;
    const b = this.pending;
    const text = [`${b.name} · ${fmt.mass(b.mass)} · ${fmt.number(b.radius / 1000)} km`, ...(s.error ? [s.error] : s.lines)].join('\n');
    if (this.hud.textContent !== text) this.hud.textContent = text;
    this.hud.classList.toggle('error', Boolean(s.error));
    if (!s.ellipse) return;

    // Two-body prediction of the path. Other bodies will perturb the real one.
    const { a, e, apsis } = s.ellipse;
    const rel = sub(s.point, s.primary.position);
    const flat = Math.hypot(rel[0], rel[2]) > 0;
    const toPoint = normalize(flat ? rel : [1, 0, 0]);
    const periDirection = apsis === 'apoapsis' && e > 0 ? scale(toPoint, -1) : toPoint;
    const side = normalize(cross([0, 1, 0], periDirection));
    const points = [];
    for (let i = 0; i <= SEGMENTS; i++) {
      const E = (i / SEGMENTS) * Math.PI * 2;
      points.push(add(scale(periDirection, a * (Math.cos(E) - e)), scale(side, a * Math.sqrt(1 - e * e) * Math.sin(E))));
    }
    this.ring.setPoints(points);
    this.ring.place(s.primary.position, this.rig.origin);
    this.radial.setPoints([[0, 0, 0], rel]);
    this.radial.place(s.primary.position, this.rig.origin);
  }

  commit(x, y, width, height, keepGoing) {
    this.move(x, y);
    const s = this.solve(width, height);
    if (!s || s.error) { this.notices.show(s?.error ?? 'Cannot place here.', 0); return null; }
    const body = this.pending;
    body.position = [...s.point];
    body.velocity = [...s.velocity];
    body.fixed = s.fixed;
    // Temperature must be known before the surface is painted.
    updateTemperatures([...this.store.bodies, body]);
    this.store.add(body);
    this.simulation.refresh();
    if (keepGoing) this.pending = createBody(this.kind);
    else this.cancel();
    this.onPlaced?.(body);
    return body;
  }
}
