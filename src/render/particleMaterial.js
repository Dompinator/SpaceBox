// One shading rule for every particle drawn: each is lit as a point on a smooth
// ball, so overlapping particles read as a continuous round surface.
/** Where the light comes from, and how much unlit sides get. */
export function setLight(sun, ambient, towardsStar) {
  if (towardsStar) { sun.value.set(...towardsStar); ambient.value = 0.05; }
  else { sun.value.set(0.7, 0.4, 0.6).normalize(); ambient.value = 0.1; }
}

