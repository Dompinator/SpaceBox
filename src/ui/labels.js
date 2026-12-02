// Name tags and markers, so worlds drawn smaller than a pixel can still be found.
export class Labels {
  constructor(container, store, { onSelect, onFocus, onInspect }) {
    this.items = new Map();
    store.subscribe((event, body) => {
      if (event === 'remove') {
        this.items.get(body)?.element.remove();
        this.items.delete(body);
      } else add(body);
    });
    const add = (body) => {
      const element = document.createElement('div');
      element.className = `label label-${body.type}`;
      const dot = document.createElement('span');
      dot.className = 'dot';
      const text = document.createElement('button');
      text.type = 'button';
      text.addEventListener('click', () => onSelect(body));
      text.addEventListener('dblclick', () => onFocus(body));
      text.addEventListener('contextmenu', (e) => { e.preventDefault(); onInspect(body); });
      element.append(dot, text);
      container.append(element);
      this.items.set(body, { element, dot, text });
    };
    store.bodies.forEach(add);
  }

  update(rig, width, height, selected) {
    for (const [body, { element, dot, text }] of this.items) {
      const p = rig.project(body, width, height);
      element.hidden = !p.visible || p.x < -50 || p.y < -50 || p.x > width + 50 || p.y > height + 50;
      if (element.hidden) continue;
      element.style.transform = `translate(${p.x}px, ${p.y}px)`;
      element.classList.toggle('selected', body === selected);
      dot.hidden = p.radius > 3;
      text.style.left = `${Math.min(p.radius, 200) * 0.75 + 8}px`;
      text.style.top = `${Math.min(p.radius, 200) * 0.75 - 6}px`;
      const caption = body.fixed ? `${body.name} · held` : body.name;
      if (text.textContent !== caption) text.textContent = caption;
    }
  }
}
