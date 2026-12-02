// The list of bodies, with add/remove notifications.
export class BodyStore {
  constructor() {
    this.bodies = [];
    this.listeners = new Set();
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  add(body) {
    this.bodies.push(body);
    this.emit('add', body);
    return body;
  }

  remove(body) {
    const i = this.bodies.indexOf(body);
    if (i < 0) return;
    this.bodies.splice(i, 1);
    this.emit('remove', body);
  }

  clear() {
    for (const body of [...this.bodies]) this.remove(body);
  }

  emit(event, body) {
    for (const listener of this.listeners) listener(event, body);
  }
}
