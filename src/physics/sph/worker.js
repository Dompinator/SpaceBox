// Runs the particle simulation off the main thread so the view stays smooth.
import { SphHost } from './host.js';

const host = new SphHost();

self.onmessage = ({ data }) => {
  try {
    self.postMessage({ ...host.handle(data), generation: data.generation });
  } catch (error) {
    self.postMessage({ type: 'error', message: String(error?.stack ?? error), generation: data.generation });
  }
};
