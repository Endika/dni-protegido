export interface Line {
  /** Normal direction in radians, in [0, π). */
  theta: number;
  /** Signed distance from the origin along the normal. */
  rho: number;
  votes: number;
}

export interface EdgeMap {
  readonly w: number;
  readonly h: number;
  readonly mag: Float32Array;
  /** Gradient orientation in [0, π), valid where `mag` is. */
  readonly dir: Float32Array;
}

const BINS = 180;
const SPREAD = 2;
const PEAK_THETA = 4;
const PEAK_RHO = 5;

class Accumulator {
  readonly rhoMax: number;
  readonly width: number;
  readonly cells: Float32Array;

  constructor(w: number, h: number) {
    this.rhoMax = Math.ceil(Math.hypot(w, h));
    this.width = 2 * this.rhoMax + 1;
    this.cells = new Float32Array(BINS * this.width);
  }

  vote(bin: number, rho: number) {
    const r = Math.round(rho);
    const [b, i] =
      bin >= BINS ? [bin - BINS, this.rhoMax - r] : [bin, this.rhoMax + r];
    this.cells[b * this.width + i]! += 1;
  }

  /** Cell value with θ wrapping around π (which mirrors ρ). */
  at(bin: number, i: number): number {
    if (bin >= 0 && bin < BINS) {
      return i >= 0 && i < this.width ? this.cells[bin * this.width + i]! : 0;
    }
    const mirrored = 2 * this.rhoMax - i;
    const wrapped = (bin + BINS) % BINS;
    return mirrored >= 0 && mirrored < this.width
      ? this.cells[wrapped * this.width + mirrored]!
      : 0;
  }
}

function accumulate(edges: EdgeMap, threshold: number): Accumulator {
  const acc = new Accumulator(edges.w, edges.h);
  const cos = Array.from({ length: 2 * BINS }, (_, b) =>
    Math.cos((b * Math.PI) / BINS),
  );
  const sin = Array.from({ length: 2 * BINS }, (_, b) =>
    Math.sin((b * Math.PI) / BINS),
  );
  for (let y = 0; y < edges.h; y++) {
    for (let x = 0; x < edges.w; x++) {
      const i = y * edges.w + x;
      if (edges.mag[i]! < threshold) continue;
      const centre = Math.round((edges.dir[i]! * BINS) / Math.PI);
      for (let d = -SPREAD; d <= SPREAD; d++) {
        const bin = (((centre + d) % (2 * BINS)) + 2 * BINS) % (2 * BINS);
        acc.vote(bin, x * cos[bin]! + y * sin[bin]!);
      }
    }
  }
  return acc;
}

function smoothed(acc: Accumulator): Float32Array {
  const out = new Float32Array(acc.cells.length);
  for (let b = 0; b < BINS; b++) {
    for (let i = 0; i < acc.width; i++) {
      out[b * acc.width + i] =
        acc.at(b, i - 1) + 2 * acc.at(b, i) + acc.at(b, i + 1);
    }
  }
  return out;
}

function isPeak(
  acc: Accumulator,
  smooth: Float32Array,
  bin: number,
  i: number,
): boolean {
  const v = smooth[bin * acc.width + i]!;
  for (let db = -PEAK_THETA; db <= PEAK_THETA; db++) {
    for (let di = -PEAK_RHO; di <= PEAK_RHO; di++) {
      if (db === 0 && di === 0) continue;
      const b = bin + db;
      let other: number;
      if (b >= 0 && b < BINS) {
        const j = i + di;
        other = j >= 0 && j < acc.width ? smooth[b * acc.width + j]! : 0;
      } else {
        const j = 2 * acc.rhoMax - (i + di);
        other =
          j >= 0 && j < acc.width
            ? smooth[((b + BINS) % BINS) * acc.width + j]!
            : 0;
      }
      if (other > v || (other === v && (db < 0 || (db === 0 && di < 0))))
        return false;
    }
  }
  return true;
}

/** Vertex of the parabola through three equally spaced samples, as an offset in [-0.5, 0.5]. */
const vertex = (before: number, at: number, after: number) => {
  const bend = before - 2 * at + after;
  return bend < 0
    ? Math.max(-0.5, Math.min(0.5, (before - after) / (2 * bend)))
    : 0;
};

/**
 * A peak located between the 1° bins: a card side photographed at a steep
 * angle sits between two of them, and one bin off is two pixels off at its ends.
 */
function subBin(
  acc: Accumulator,
  smooth: Float32Array,
  b: number,
  i: number,
): { bin: number; at: number } {
  const value = (bin: number, j: number) =>
    bin >= 0 && bin < BINS && j >= 0 && j < acc.width
      ? smooth[bin * acc.width + j]!
      : 0;
  const ridge = (bin: number) => {
    if (bin < 0 || bin >= BINS) return undefined;
    let best = i;
    for (let j = i - PEAK_RHO; j <= i + PEAK_RHO; j++)
      if (value(bin, j) > value(bin, best)) best = j;
    return { at: best, votes: value(bin, best) };
  };
  const before = ridge(b - 1);
  const after = ridge(b + 1);
  const at = i + vertex(value(b, i - 1), value(b, i), value(b, i + 1));
  if (!before || !after) return { bin: b, at };
  const d = vertex(before.votes, value(b, i), after.votes);
  const towards = d > 0 ? after.at : before.at;
  return { bin: b + d, at: at + Math.abs(d) * (towards - i) };
}

/** The strongest straight lines supported by edge pixels at least `threshold` strong. */
export function findLines(
  edges: EdgeMap,
  threshold: number,
  limit: number,
  minVotes: number,
): Line[] {
  const acc = accumulate(edges, threshold);
  const smooth = smoothed(acc);
  const lines: Line[] = [];
  for (let b = 0; b < BINS; b++) {
    for (let i = 0; i < acc.width; i++) {
      const votes = smooth[b * acc.width + i]!;
      if (votes < minVotes || !isPeak(acc, smooth, b, i)) continue;
      const { bin, at } = subBin(acc, smooth, b, i);
      lines.push({
        theta: (bin * Math.PI) / BINS,
        rho: at - acc.rhoMax,
        votes,
      });
    }
  }
  return lines.sort((a, b) => b.votes - a.votes).slice(0, limit);
}
