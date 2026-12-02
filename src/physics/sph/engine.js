// Smoothed-particle hydrodynamics with self-gravity (Monaghan 1992), using
// direct-sum gravity, a uniform-grid neighbour search and leapfrog integration.
// Pure computation: no DOM, no Three.js, so it runs in a Web Worker or in Node.

import { G } from '../../config/constants.js';
import { equationOfState } from './eos.js';

const VISCOSITY_ALPHA = 1.0;
const VISCOSITY_BETA = 2.0;

const DOUBLES = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'ax', 'ay', 'az', 'u', 'du', 'mass', 'h', 'h0', 'K',
  'rho', 'p', 'cs', 'div', 'curl', 'balsara', 'wx', 'wy', 'wz', 'wu', 'uStart', 'signal'];

export class SphSystem {
  x = null;
  y = null;
  z = null;
  vx = null;
  vy = null;
  vz = null;
  ax = null;
  ay = null;
  az = null;
  u = null;
  du = null;
  mass = null;
  h = null;
  h0 = null;
  K = null;
  rho = null;
  p = null;
  cs = null;
  div = null;
  curl = null;
  balsara = null;
  wx = null;
  wy = null;
  wz = null;
  wu = null;
  uStart = null;
  signal = null;
  material = null;
  source = null;
  id = null;

  constructor() {
    this.n = 0;
    this.capacity = 0;
    this.pairs = new Int32Array(1 << 16);
    this.geometry = new Float64Array(1 << 17);   // dx, dy, dz, r for each pair
    this.pairCount = 0;
    this.externals = [];
    this.courant = 0.22;
    this.absorbed = [];
    this.reserve(256);
  }

  reserve(n) {
    if (n <= this.capacity) return;
    const capacity = Math.max(n, this.capacity * 2);
    for (const name of DOUBLES) {
      const next = new Float64Array(capacity);
      if (this[name]) next.set(this[name]);
      this[name] = next;
    }
    for (const [name, Type] of [['material', Uint8Array], ['source', Int32Array], ['id', Int32Array]]) {
      const next = new Type(capacity);
      if (this[name]) next.set(this[name]);
      this[name] = next;
    }
    this.capacity = capacity;
  }

  /** Append particles, offset by a bulk position, velocity and rigid spin. */
  add(particles, { position = [0, 0, 0], velocity = [0, 0, 0], spin = [0, 0, 0], source = 0, ids = 0 } = {}) {
    this.reserve(this.n + particles.length);
    for (const [k, p] of particles.entries()) {
      const i = this.n++;
      this.x[i] = position[0] + p.x;
      this.y[i] = position[1] + p.y;
      this.z[i] = position[2] + p.z;
      this.vx[i] = velocity[0] + (p.vx ?? 0) + spin[1] * p.z - spin[2] * p.y;
      this.vy[i] = velocity[1] + (p.vy ?? 0) + spin[2] * p.x - spin[0] * p.z;
      this.vz[i] = velocity[2] + (p.vz ?? 0) + spin[0] * p.y - spin[1] * p.x;
      this.mass[i] = p.mass;
      this.u[i] = p.u;
      this.uStart[i] = p.uStart ?? p.u;
      this.h[i] = p.h;
      this.h0[i] = p.h0 ?? p.h;
      this.K[i] = p.K;
      this.material[i] = p.material;
      this.source[i] = source;
      this.id[i] = ids + k;
      this.rho[i] = 0;
    }
    this.ready = false;
  }

  remove(i) {
    const last = --this.n;
    if (i !== last) {
      for (const name of DOUBLES) this[name][i] = this[name][last];
      this.material[i] = this.material[last];
      this.source[i] = this.source[last];
      this.id[i] = this.id[last];
    }
  }

  // Each interacting pair once. A pair is found by the member with the larger
  // smoothing length, whose search radius covers the symmetrised kernel.
  findPairs() {
    const { n, x, y, z, h, h0 } = this;
    let typical = 0;
    for (let i = 0; i < n; i++) typical += h0[i];
    const inverse = n / (2 * typical);
    let size = 1024;
    while (size < 4 * n) size *= 2;
    if (!this.head || this.head.length < size) this.head = new Int32Array(size);
    if (!this.next || this.next.length < n) {
      this.next = new Int32Array(this.capacity);
      this.cx = new Int32Array(this.capacity);
      this.cy = new Int32Array(this.capacity);
      this.cz = new Int32Array(this.capacity);
    }
    const { head, next, cx, cy, cz } = this;
    const mask = head.length - 1;
    head.fill(-1);
    // Cell coordinates are relative to one particle so they stay small integers.
    const ox = x[0], oy = y[0], oz = z[0];
    for (let i = 0; i < n; i++) {
      cx[i] = Math.floor((x[i] - ox) * inverse);
      cy[i] = Math.floor((y[i] - oy) * inverse);
      cz[i] = Math.floor((z[i] - oz) * inverse);
      const k = (Math.imul(cx[i], 73856093) ^ Math.imul(cy[i], 19349663) ^ Math.imul(cz[i], 83492791)) & mask;
      next[i] = head[k];
      head[k] = i;
    }
    let count = 0;
    let { pairs, geometry } = this;
    for (let i = 0; i < n; i++) {
      const hi = h[i], xi = x[i], yi = y[i], zi = z[i];
      const support = 2 * hi * inverse;
      const fx = (xi - ox) * inverse, fy = (yi - oy) * inverse, fz = (zi - oz) * inverse;
      const a1 = Math.floor(fx + support), b1 = Math.floor(fy + support), c1 = Math.floor(fz + support);
      for (let a = Math.floor(fx - support); a <= a1; a++) {
        for (let b = Math.floor(fy - support); b <= b1; b++) {
          for (let c = Math.floor(fz - support); c <= c1; c++) {
            const k = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) & mask;
            for (let j = head[k]; j >= 0; j = next[j]) {
              const hj = h[j];
              if (hj > hi || (hj === hi && j <= i)) continue;
              const dx = xi - x[j], dy = yi - y[j], dz = zi - z[j];
              const r2 = dx * dx + dy * dy + dz * dz;
              const s = hi + hj;
              // The cell test rejects hash collisions, which would repeat pairs.
              if (r2 >= s * s || cx[j] !== a || cy[j] !== b || cz[j] !== c) continue;
              if (count + 2 > pairs.length) {
                const grownPairs = new Int32Array(pairs.length * 2);
                grownPairs.set(pairs);
                pairs = this.pairs = grownPairs;
                const grownGeometry = new Float64Array(pairs.length * 2);
                grownGeometry.set(geometry);
                geometry = this.geometry = grownGeometry;
              }
              const g = 2 * count;
              geometry[g] = dx; geometry[g + 1] = dy; geometry[g + 2] = dz; geometry[g + 3] = Math.sqrt(r2);
              pairs[count++] = i;
              pairs[count++] = j;
            }
          }
        }
      }
    }
    this.pairCount = count;
  }

  density() {
    const { n, h, mass, rho, pairs, geometry } = this;
    for (let i = 0; i < n; i++) rho[i] = mass[i] / (Math.PI * h[i] ** 3);
    for (let k = 0; k < this.pairCount; k += 2) {
      const i = pairs[k], j = pairs[k + 1];
      const hh = (h[i] + h[j]) / 2;
      const q = geometry[2 * k + 3] / hh;
      if (q >= 2) continue;
      const shape = q < 1 ? 1 - 1.5 * q * q + 0.75 * q * q * q : 0.25 * (2 - q) ** 3;
      const w = shape / (Math.PI * hh * hh * hh);
      rho[i] += mass[j] * w;
      rho[j] += mass[i] * w;
    }
  }

  /** Accelerations and heating rates from the current state. */
  forces(vx, vy, vz, u) {
    const { n, h, mass, rho, p, cs, ax, ay, az, du, div, curl, balsara, wx, wy, wz, signal, pairs, geometry, material, K } = this;
    const eos = [0, 0];
    for (let i = 0; i < n; i++) {
      equationOfState(material[i], rho[i], u[i], K[i], eos);
      p[i] = eos[0];
      cs[i] = eos[1];
      ax[i] = ay[i] = az[i] = du[i] = div[i] = wx[i] = wy[i] = wz[i] = 0;
      signal[i] = cs[i];
    }
    this.gravity();

    // Velocity divergence and curl for the Balsara viscosity limiter.
    for (let k = 0; k < this.pairCount; k += 2) {
      const i = pairs[k], j = pairs[k + 1];
      const dx = geometry[2 * k], dy = geometry[2 * k + 1], dz = geometry[2 * k + 2], r = geometry[2 * k + 3];
      const hh = (h[i] + h[j]) / 2;
      const q = r / hh;
      if (q >= 2 || r === 0) continue;
      const slope = q < 1 ? -3 * q + 2.25 * q * q : -0.75 * (2 - q) ** 2;
      const g = slope / (Math.PI * hh ** 4 * r);
      const dvx = vx[i] - vx[j], dvy = vy[i] - vy[j], dvz = vz[i] - vz[j];
      const vr = (dvx * dx + dvy * dy + dvz * dz) * g;
      const rx = (dvy * dz - dvz * dy) * g, ry = (dvz * dx - dvx * dz) * g, rz = (dvx * dy - dvy * dx) * g;
      div[i] -= mass[j] * vr;
      div[j] -= mass[i] * vr;
      wx[i] += mass[j] * rx; wy[i] += mass[j] * ry; wz[i] += mass[j] * rz;
      wx[j] += mass[i] * rx; wy[j] += mass[i] * ry; wz[j] += mass[i] * rz;
    }
    for (let i = 0; i < n; i++) {
      const d = Math.abs(div[i] / rho[i]);
      const c = Math.hypot(wx[i], wy[i], wz[i]) / rho[i];
      balsara[i] = d / (d + c + (1e-4 * cs[i]) / h[i] + 1e-30);
      curl[i] = c;
    }

    // Pressure and artificial viscosity (which is what turns impact speed into heat).
    for (let k = 0; k < this.pairCount; k += 2) {
      const i = pairs[k], j = pairs[k + 1];
      const dx = geometry[2 * k], dy = geometry[2 * k + 1], dz = geometry[2 * k + 2], r = geometry[2 * k + 3];
      const hh = (h[i] + h[j]) / 2;
      const q = r / hh;
      if (q >= 2 || r === 0) continue;
      const slope = q < 1 ? -3 * q + 2.25 * q * q : -0.75 * (2 - q) ** 2;
      const g = slope / (Math.PI * hh ** 4 * r);
      const dvx = vx[i] - vx[j], dvy = vy[i] - vy[j], dvz = vz[i] - vz[j];
      const vdotr = dvx * dx + dvy * dy + dvz * dz;
      let visc = 0;
      if (vdotr < 0) {
        const mu = (hh * vdotr) / (r * r + 0.01 * hh * hh);
        const c = (cs[i] + cs[j]) / 2;
        const limiter = (balsara[i] + balsara[j]) / 2;
        visc = ((-VISCOSITY_ALPHA * c * mu + VISCOSITY_BETA * mu * mu) / ((rho[i] + rho[j]) / 2)) * limiter;
        const v = c - 2 * mu;
        if (v > signal[i]) signal[i] = v;
        if (v > signal[j]) signal[j] = v;
      }
      const pi = p[i] / (rho[i] * rho[i]), pj = p[j] / (rho[j] * rho[j]);
      const f = (pi + pj + visc) * g;
      ax[i] -= mass[j] * f * dx; ay[i] -= mass[j] * f * dy; az[i] -= mass[j] * f * dz;
      ax[j] += mass[i] * f * dx; ay[j] += mass[i] * f * dy; az[j] += mass[i] * f * dz;
      const work = vdotr * g;
      du[i] += mass[j] * (pi + visc / 2) * work;
      du[j] += mass[i] * (pj + visc / 2) * work;
    }
  }

  gravity() {
    // The tree is an approximation (about 0.5% force error) that pays off with many particles.
    if (this.n > 1500) this.treeGravity();
    else this.directGravity();
    this.externalGravity();
  }

  directGravity() {
    const { n, x, y, z, h, mass, ax, ay, az } = this;
    for (let i = 0; i < n; i++) {
      const xi = x[i], yi = y[i], zi = z[i], mi = mass[i];
      const soft = 0.2 * h[i] * h[i];
      let gx = 0, gy = 0, gz = 0;
      for (let j = i + 1; j < n; j++) {
        const dx = x[j] - xi, dy = y[j] - yi, dz = z[j] - zi;
        const r2 = dx * dx + dy * dy + dz * dz + soft + 0.2 * h[j] * h[j];
        const k = G / (r2 * Math.sqrt(r2));
        const kj = k * mass[j], ki = k * mi;
        gx += kj * dx; gy += kj * dy; gz += kj * dz;
        ax[j] -= ki * dx; ay[j] -= ki * dy; az[j] -= ki * dz;
      }
      ax[i] += gx; ay[i] += gy; az[i] += gz;
    }
  }

  // Stars and other bodies that are not made of particles.
  externalGravity() {
    const { n, x, y, z, ax, ay, az, externals } = this;
    for (const e of externals) {
      for (let i = 0; i < n; i++) {
        const dx = e.position[0] - x[i], dy = e.position[1] - y[i], dz = e.position[2] - z[i];
        const d = Math.max(Math.hypot(dx, dy, dz), e.radius);
        const k = (G * e.mass) / (d * d * d);
        ax[i] += k * dx; ay[i] += k * dy; az[i] += k * dz;
      }
    }
  }

  growTree(capacity) {
    const grow = (old, Type, per = 1) => {
      const next = new Type(capacity * per);
      if (old) next.set(old);
      return next;
    };
    this.tChild = grow(this.tChild, Int32Array, 8);
    this.tLeaf = grow(this.tLeaf, Int32Array);
    this.tHas = grow(this.tHas, Uint8Array);
    this.tParent = grow(this.tParent, Int32Array);
    for (const name of ['tM', 'tX', 'tY', 'tZ', 'tS', 'tCx', 'tCy', 'tCz', 'tHalf']) this[name] = grow(this[name], Float64Array);
    this.treeCapacity = capacity;
  }

  // Barnes-Hut octree with monopoles. Softening matches the direct sum.
  treeGravity() {
    const { n, x, y, z, h, mass, ax, ay, az } = this;
    if (!this.treeCapacity || this.treeCapacity < 3 * n) this.growTree(Math.max(4 * n, 256));
    let lx = Infinity, ly = Infinity, lz = Infinity, hx = -Infinity, hy = -Infinity, hz = -Infinity;
    for (let i = 0; i < n; i++) {
      lx = Math.min(lx, x[i]); hx = Math.max(hx, x[i]);
      ly = Math.min(ly, y[i]); hy = Math.max(hy, y[i]);
      lz = Math.min(lz, z[i]); hz = Math.max(hz, z[i]);
    }
    let count = 0;
    const newNode = (cx, cy, cz, half, parent) => {
      if (count === this.treeCapacity) this.growTree(this.treeCapacity * 2);
      const id = count++;
      this.tChild.fill(-1, id * 8, id * 8 + 8);
      this.tLeaf[id] = -1; this.tHas[id] = 0; this.tParent[id] = parent;
      this.tM[id] = this.tX[id] = this.tY[id] = this.tZ[id] = this.tS[id] = 0;
      this.tCx[id] = cx; this.tCy[id] = cy; this.tCz[id] = cz; this.tHalf[id] = half;
      return id;
    };
    const octant = (node, px, py, pz) => (px > this.tCx[node] ? 1 : 0) | (py > this.tCy[node] ? 2 : 0) | (pz > this.tCz[node] ? 4 : 0);
    const child = (node, oct) => {
      let c = this.tChild[node * 8 + oct];
      if (c < 0) {
        const q = this.tHalf[node] / 2;
        c = newNode(this.tCx[node] + (oct & 1 ? q : -q), this.tCy[node] + (oct & 2 ? q : -q), this.tCz[node] + (oct & 4 ? q : -q), q, node);
        this.tChild[node * 8 + oct] = c;
      }
      return c;
    };
    newNode((lx + hx) / 2, (ly + hy) / 2, (lz + hz) / 2, 0.5 * Math.max(hx - lx, hy - ly, hz - lz) * 1.0001 + 1e-6, -1);
    for (let i = 0; i < n; i++) {
      let node = 0;
      for (let depth = 0; depth < 60; depth++) {
        if (!this.tHas[node]) {
          if (this.tLeaf[node] < 0) { this.tLeaf[node] = i; break; }
          const j = this.tLeaf[node];
          this.tLeaf[node] = -1;
          this.tHas[node] = 1;
          this.tLeaf[child(node, octant(node, x[j], y[j], z[j]))] = j;
        }
        node = child(node, octant(node, x[i], y[i], z[i]));
      }
    }
    // Children always have larger indices than their parents.
    for (let node = count - 1; node >= 0; node--) {
      const j = this.tLeaf[node];
      if (j >= 0) {
        const m = mass[j];
        this.tM[node] = m; this.tX[node] = m * x[j]; this.tY[node] = m * y[j]; this.tZ[node] = m * z[j]; this.tS[node] = m * 0.2 * h[j] * h[j];
      }
      const parent = this.tParent[node];
      if (parent >= 0) {
        this.tM[parent] += this.tM[node]; this.tX[parent] += this.tX[node]; this.tY[parent] += this.tY[node];
        this.tZ[parent] += this.tZ[node]; this.tS[parent] += this.tS[node];
      }
      const m = this.tM[node];
      if (m > 0) { this.tX[node] /= m; this.tY[node] /= m; this.tZ[node] /= m; this.tS[node] /= m; }
    }
    const { tChild, tLeaf, tHas, tM, tX, tY, tZ, tS, tHalf } = this;
    const stack = new Int32Array(512);
    for (let i = 0; i < n; i++) {
      const xi = x[i], yi = y[i], zi = z[i];
      const soft = 0.2 * h[i] * h[i];
      let gx = 0, gy = 0, gz = 0;
      let sp = 0;
      stack[sp++] = 0;
      while (sp > 0) {
        const node = stack[--sp];
        const dx = tX[node] - xi, dy = tY[node] - yi, dz = tZ[node] - zi;
        const r2 = dx * dx + dy * dy + dz * dz;
        if (!tHas[node]) {
          if (tLeaf[node] === i || tLeaf[node] < 0) continue;
        } else if (4 * tHalf[node] * tHalf[node] >= 0.25 * r2) {
          for (let o = 0; o < 8; o++) { const c = tChild[node * 8 + o]; if (c >= 0) stack[sp++] = c; }
          continue;
        }
        const r2s = r2 + soft + tS[node];
        const k = (G * tM[node]) / (r2s * Math.sqrt(r2s));
        gx += k * dx; gy += k * dy; gz += k * dz;
      }
      ax[i] += gx; ay[i] += gy; az[i] += gz;
    }
  }

  prepare() {
    this.findPairs();
    this.density();
    this.updateSmoothing();
    this.findPairs();
    this.density();
    this.forces(this.vx, this.vy, this.vz, this.u);
    this.ready = true;
  }

  updateSmoothing() {
    const { n, h, h0, mass, rho } = this;
    for (let i = 0; i < n; i++) {
      const target = 1.3 * Math.cbrt(mass[i] / rho[i]);
      h[i] = Math.min(2.2 * h0[i], Math.max(0.6 * h0[i], 0.7 * h[i] + 0.3 * target));
    }
  }

  timeStep() {
    let dt = Infinity;
    for (let i = 0; i < this.n; i++) {
      dt = Math.min(dt, this.h[i] / this.signal[i]);
      const a = Math.hypot(this.ax[i], this.ay[i], this.az[i]);
      if (a > 0) dt = Math.min(dt, Math.sqrt(this.h[i] / a));
    }
    return this.courant * dt;
  }

  /** One leapfrog step of at most `maxDt` seconds. Returns the step taken. */
  step(maxDt = Infinity) {
    if (this.n === 0) return maxDt;
    if (!this.ready) this.prepare();
    const dt = Math.min(maxDt, this.timeStep());
    const half = dt / 2;
    const { n, x, y, z, vx, vy, vz, ax, ay, az, u, du } = this;
    const px = new Float64Array(n), py = new Float64Array(n), pz = new Float64Array(n), pu = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      vx[i] += ax[i] * half; vy[i] += ay[i] * half; vz[i] += az[i] * half;
      u[i] = Math.max(0, u[i] + du[i] * half);
      x[i] += vx[i] * dt; y[i] += vy[i] * dt; z[i] += vz[i] * dt;
      // Predicted values at the end of the step, for velocity-dependent terms.
      px[i] = vx[i] + ax[i] * half; py[i] = vy[i] + ay[i] * half; pz[i] = vz[i] + az[i] * half;
      pu[i] = Math.max(0, u[i] + du[i] * half);
    }
    for (const e of this.externals) for (let k = 0; k < 3; k++) e.position[k] += e.velocity[k] * dt;
    this.findPairs();
    this.density();
    this.updateSmoothing();
    this.forces(px, py, pz, pu);
    for (let i = 0; i < n; i++) {
      vx[i] += ax[i] * half; vy[i] += ay[i] * half; vz[i] += az[i] * half;
      u[i] = Math.max(0, u[i] + du[i] * half);
    }
    this.absorb();
    return dt;
  }

  /** Particles that fall inside a non-particle body (a star) join it. */
  absorb() {
    for (const e of this.externals) {
      if (!e.absorbs) continue;
      for (let i = this.n - 1; i >= 0; i--) {
        if (Math.hypot(this.x[i] - e.position[0], this.y[i] - e.position[1], this.z[i] - e.position[2]) >= e.radius) continue;
        const m = this.mass[i];
        this.absorbed.push({ target: e.id, mass: m, momentum: [m * this.vx[i], m * this.vy[i], m * this.vz[i]], material: this.material[i] });
        this.remove(i);
        this.ready = false;
      }
    }
  }

  centreOfMass() {
    let m = 0;
    const position = [0, 0, 0], velocity = [0, 0, 0];
    for (let i = 0; i < this.n; i++) {
      const w = this.mass[i];
      m += w;
      position[0] += w * this.x[i]; position[1] += w * this.y[i]; position[2] += w * this.z[i];
      velocity[0] += w * this.vx[i]; velocity[1] += w * this.vy[i]; velocity[2] += w * this.vz[i];
    }
    for (let k = 0; k < 3; k++) { position[k] /= m || 1; velocity[k] /= m || 1; }
    return { mass: m, position, velocity };
  }

  /** Kinetic + internal + gravitational energy (diagnostic, used by tests). */
  energy() {
    let total = 0;
    for (let i = 0; i < this.n; i++) {
      total += this.mass[i] * (0.5 * (this.vx[i] ** 2 + this.vy[i] ** 2 + this.vz[i] ** 2) + this.u[i]);
      for (let j = i + 1; j < this.n; j++) {
        const r2 = (this.x[i] - this.x[j]) ** 2 + (this.y[i] - this.y[j]) ** 2 + (this.z[i] - this.z[j]) ** 2;
        total -= (G * this.mass[i] * this.mass[j]) / Math.sqrt(r2 + 0.2 * this.h[i] ** 2 + 0.2 * this.h[j] ** 2);
      }
    }
    return total;
  }
}

/**
 * Settle a freshly built body into equilibrium by itself, damping motion and
 * holding its internal energy fixed. Returns relaxed particles.
 */
export function relax(particles, steps = 120) {
  const system = new SphSystem();
  system.add(particles);
  for (let s = 0; s < steps; s++) {
    system.step();
    for (let i = 0; i < system.n; i++) {
      system.vx[i] *= 0.85; system.vy[i] *= 0.85; system.vz[i] *= 0.85;
      system.u[i] = system.uStart[i];
    }
  }
  const c = system.centreOfMass();
  return particles.map((p, i) => ({
    ...p,
    x: system.x[i] - c.position[0],
    y: system.y[i] - c.position[1],
    z: system.z[i] - c.position[2],
    h: system.h[i],
    h0: system.h0[i],
  }));
}
