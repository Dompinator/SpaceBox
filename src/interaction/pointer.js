// Pointer and keyboard input on the 3D view. A click is a press that did not
// drag, so camera movement never selects or places anything by accident.
export function bindPointer(element, rig, store, handlers) {
  let down = null;
  let longPress = null;
  const local = (e) => {
    const r = element.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const pick = (x, y) => {
    let best = null;
    for (const body of store.bodies) {
      const p = rig.project(body, element.clientWidth, element.clientHeight);
      if (!p.visible || Math.hypot(p.x - x, p.y - y) > Math.max(p.radius, 12)) continue;
      if (!best || p.distance < best.distance) best = { body, distance: p.distance };
    }
    return best?.body ?? null;
  };

  element.addEventListener('contextmenu', (e) => e.preventDefault());
  element.addEventListener('pointerdown', (e) => {
    clearTimeout(longPress);
    // A second finger turns the gesture into a camera move.
    if (!e.isPrimary) { down = null; return; }
    down = { ...local(e), button: e.button };
    handlers.move(down.x, down.y);
    if (e.pointerType === 'touch' && !handlers.isPlacing()) {
      longPress = setTimeout(() => {
        const body = down && pick(down.x, down.y);
        if (body) handlers.inspect(body);
        down = null;
      }, 550);
    }
  });
  element.addEventListener('pointermove', (e) => {
    const p = local(e);
    handlers.move(p.x, p.y);
    if (down && Math.hypot(p.x - down.x, p.y - down.y) > 6) { down = null; clearTimeout(longPress); }
  });
  element.addEventListener('pointercancel', () => { down = null; clearTimeout(longPress); });
  element.addEventListener('pointerup', (e) => {
    clearTimeout(longPress);
    if (!down) return;
    const { x, y, button } = down;
    down = null;
    if (button === 2) {
      if (handlers.isPlacing()) handlers.cancel();
      else { const body = pick(x, y); if (body) handlers.inspect(body); }
    } else if (button === 0) {
      if (handlers.isPlacing()) handlers.place(x, y, e.shiftKey);
      else handlers.select(pick(x, y));
    }
  });
  element.addEventListener('dblclick', (e) => {
    if (handlers.isPlacing()) return;
    const p = local(e);
    const body = pick(p.x, p.y);
    if (body) handlers.focus(body);
  });
  window.addEventListener('keydown', (e) => {
    if (e.target.closest?.('input, select, textarea')) return;
    if (e.key === 'Escape') handlers.escape();
    else if (e.key === ' ' && !e.target.closest?.('button')) { e.preventDefault(); handlers.togglePlay(); }
    else if (e.key.toLowerCase() === 'f') handlers.focusSelected();
  });
}
