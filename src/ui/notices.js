// Short messages above the toolbar.
export class Notices {
  constructor(element) {
    this.element = element;
    this.timer = null;
  }

  show(text, ms = 6000) {
    clearTimeout(this.timer);
    this.element.textContent = text;
    this.element.hidden = false;
    if (ms) this.timer = setTimeout(() => this.hide(), ms);
  }

  hide() {
    clearTimeout(this.timer);
    this.element.hidden = true;
  }
}
