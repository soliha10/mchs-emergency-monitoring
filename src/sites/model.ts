/**
 * Procedural 3D models of the three incident sites, used to render the drone video feeds
 * (RGB and thermal). Local frame: x east, y north, metres; the reported point is the origin.
 * Temperatures are plausible scene values for the simulated thermal camera, not measurements.
 */
import { fbm } from "@/lib/noise";
import { mulberry32 } from "@/lib/rng";
import type { XY } from "@/lib/geo";
import type { DetectionKind, SiteKind } from "@/data/types";

export const SITE_SIZE = 2400;

export interface Tree {
  p: XY;
  r: number;
  h: number;
  temp: number;
}
export interface House {
  p: XY;
  w: number;
  d: number;
  h: number;
  rot: number;
  roof: string;
  temp: number;
}
export interface Candidate {
  id: string;
  kind: DetectionKind;
  /** Local position; z is height above ground. */
  p: XY;
  z: number;
  radius: number;
  confidence: number;
  /** In which camera mode the simulated model "sees" it. */
  mode: "rgb" | "thermal" | "both";
  maxDistance: number;
  /** Ground truth for the demo: false candidates are expected to be rejected by the operator. */
  truth: boolean;
}

export interface SiteModel {
  kind: SiteKind;
  night: boolean;
  heightAt: (x: number, y: number) => number;
  groundTemp: (x: number, y: number) => number;
  groundColor: (x: number, y: number) => [number, number, number];
  trees: Tree[];
  houses: House[];
  roads: XY[][];
  water?: { level: number; river: (x: number) => number; width: number };
  bridge?: { a: XY; b: XY; gap: number };
  /** People on site: jacket colour for RGB; `rot` faces them (rad); `lamp` = a lit head torch at night. */
  people: { p: XY; temp: number; sitting: boolean; jacket?: string; rot?: number; waving?: boolean; lamp?: boolean }[];
  animals: { p: XY; temp: number }[];
  fire?: { origin: XY; wind: number };
  candidates: Candidate[];
  thermalRange: [number, number];
}

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (e0: number, e1: number, v: number) => {
  const t = clamp((v - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const mix = (a: [number, number, number], b: [number, number, number], t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hex = (h: string): [number, number, number] => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

function distToPolyline([x, y]: XY, line: XY[]) {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1];
    const [bx, by] = line[i];
    const dx = bx - ax;
    const dy = by - ay;
    const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1));
    best = Math.min(best, Math.hypot(x - ax - dx * t, y - ay - dy * t));
  }
  return best;
}

const cache = new Map<SiteKind, SiteModel>();
export function siteModel(kind: SiteKind): SiteModel {
  if (!cache.has(kind)) cache.set(kind, kind === "fire" ? fireSite() : kind === "flood" ? floodSite() : sarSite());
  return cache.get(kind)!;
}

// --- 1. wildfire in the foothills ---------------------------------------------------------------

function fireSite(): SiteModel {
  const rng = mulberry32(101);
  const road: XY[] = [[-1200, -620], [-700, -480], [-300, -420], [100, -520], [500, -460], [900, -300], [1200, -260]];
  const heightAt = (x: number, y: number) => 1200 + 190 * fbm(x / 1300 + 3, y / 1300, 11) + 45 * fbm(x / 300, y / 300, 12) + y * 0.08 - 0.6 * Math.max(0, 6 - distToPolyline([x, y], road));
  const trees: Tree[] = [];
  for (let i = 0; i < 1400; i++) {
    const p: XY = [(rng() - 0.5) * SITE_SIZE, (rng() - 0.5) * SITE_SIZE];
    const shrubby = fbm(p[0] / 300, p[1] / 300, 13);
    if (shrubby < 0.55 || distToPolyline(p, road) < 12) continue;
    trees.push({ p, r: 2 + rng() * 2.5, h: 3 + rng() * 4, temp: 27 + rng() * 3 });
  }
  const houses: House[] = [];
  for (let i = 0; i < 14; i++) {
    const p: XY = [-900 + (i % 5) * 45 + rng() * 10, -700 + Math.floor(i / 5) * 55 + rng() * 10];
    houses.push({ p, w: 10 + rng() * 4, d: 8 + rng() * 4, h: 4, rot: 0.1, roof: rng() < 0.5 ? "#9b4a3c" : "#7d8790", temp: 38 });
  }
  return {
    kind: "fire",
    night: false,
    heightAt,
    groundTemp: (x, y) => 31 + 6 * fbm(x / 160, y / 160, 14),
    groundColor: (x, y) => {
      const n = fbm(x / 140, y / 140, 15);
      const m = fbm(x / 35, y / 35, 16);
      let c = mix(hex("#bba56d"), hex("#968a58"), n);
      c = mix(c, hex("#a8996c"), m * 0.35);
      c = mix(c, hex("#6d7444"), 0.45 * smooth(0.52, 0.68, fbm(x / 300, y / 300, 13)));
      const d = distToPolyline([x, y], road);
      if (d < 5) c = mix(hex("#b9ad94"), c, d / 5);
      c = mix(c, hex("#8c8577"), 0.6 * smooth(0.74, 0.84, m)); // rocks
      return c;
    },
    trees,
    houses,
    roads: [road],
    people: [],
    animals: [],
    fire: { origin: [40, -40], wind: Math.PI / 4 }, // spreads to the north-east
    candidates: [], // the fire candidates follow the fire front (see fire.ts)
    thermalRange: [24, 140], // camera auto-gain: ground in the low range, the fire saturates
  };
}

// --- 2. flood at a river village -----------------------------------------------------------------

function floodSite(): SiteModel {
  const rng = mulberry32(202);
  const river = (x: number) => -120 + 140 * Math.sin(x / 650) + 40 * Math.sin(x / 170);
  const roadMain: XY[] = [[-1200, 420], [-400, 380], [200, 340], [700, 300], [1200, 330]];
  const roadBridge: XY[] = [[180, 345], [190, 120], [200, river(200) + 60], [210, river(210) - 60], [230, -700], [260, -1200]];
  const streets: XY[][] = [0, 1, 2, 3].map((k) => [[-650, 10 + k * 90], [520, -20 + k * 90]] as XY[]);
  const heightAt = (x: number, y: number) => {
    const d = Math.abs(y - river(x));
    let h = 251 + 2.4 * smooth(40, 650, d) + 0.5 * fbm(x / 120, y / 120, 21) + Math.max(0, y) * 0.004;
    if (d < 35) h -= 4.2 * (1 - (d / 35) ** 2);
    if (distToPolyline([x, y], roadMain) < 6) h += 0.6;
    return h;
  };
  const houses: House[] = [];
  for (let k = 0; k < 4; k++)
    for (let i = 0; i < 22; i++) {
      const x = -620 + i * 52 + rng() * 6;
      const y = 10 + k * 90 + (k % 2 ? 26 : -26) - 0.026 * (x + 650);
      if (rng() < 0.12) continue;
      houses.push({ p: [x, y], w: 11 + rng() * 4, d: 9 + rng() * 3, h: 3.8, rot: -0.026, roof: ["#9b4a3c", "#7d8790", "#6a7f96", "#b8b2a6"][Math.floor(rng() * 4)], temp: 21 + rng() * 2 });
    }
  const trees: Tree[] = [];
  for (const hs of houses) if (rng() < 0.8) trees.push({ p: [hs.p[0] + 14, hs.p[1] + 8], r: 2.5 + rng() * 2, h: 7 + rng() * 5, temp: 17 });
  for (let x = -1200; x < 1200; x += 9 + rng() * 6) {
    trees.push({ p: [x, river(x) + 45 + rng() * 10], r: 2.4 + rng() * 1.5, h: 10 + rng() * 6, temp: 16 });
    if (rng() < 0.6) trees.push({ p: [x, river(x) - 45 - rng() * 10], r: 2.4 + rng() * 1.5, h: 10 + rng() * 6, temp: 16 });
  }
  const level = 252.5; // the river is out of its banks: low yards and the lower streets are under water
  const flooded = (p: XY) => heightAt(p[0], p[1]) < level - 0.15;
  // Flooded road sections: points along the main road and the village streets under shallow water (not the river bed).
  const along = (l: XY[]) => l.flatMap((p, i) => (i ? [0.25, 0.5, 0.75, 1].map((k) => [l[i - 1][0] + (p[0] - l[i - 1][0]) * k, l[i - 1][1] + (p[1] - l[i - 1][1]) * k] as XY) : [p]));
  const roadPts = [roadMain, ...streets].flatMap(along).filter((p) => flooded(p) && heightAt(p[0], p[1]) > level - 1.5)
    .sort((a, b) => Math.hypot(a[0] + 60, a[1] - 70) - Math.hypot(b[0] + 60, b[1] - 70)); // nearest to the village centre first
  return {
    kind: "flood",
    night: false,
    heightAt,
    groundTemp: (x, y) => 17 + 3 * fbm(x / 200, y / 200, 22),
    groundColor: (x, y) => {
      const n = fbm(x / 90, y / 90, 23);
      let c = mix(hex("#7f9a55"), hex("#a59b6b"), n);
      if (y > -10 && y < 360 && x > -680 && x < 560) c = mix(c, hex("#a39a82"), 0.45); // village yards
      for (const s of [roadMain, roadBridge, ...streets]) {
        const d = distToPolyline([x, y], s);
        if (d < 4.5) c = mix(s === roadMain ? hex("#5f6163") : hex("#a49c8c"), c, d / 4.5);
      }
      const dr = Math.abs(y - river(x));
      if (dr < 50) c = mix(hex("#8b7d62"), c, smooth(30, 50, dr));
      return c;
    },
    trees,
    houses,
    roads: [roadMain, roadBridge, ...streets],
    water: { level, river, width: 70 },
    bridge: { a: [200, river(200) + 48], b: [210, river(210) - 48], gap: 14 },
    people: [],
    animals: [],
    candidates: [
      { id: "flood-zone", kind: "FLOOD_ZONE", p: [-100, -40], z: 0, radius: 260, confidence: 0.91, mode: "both", maxDistance: 1600, truth: true },
      { id: "bridge", kind: "BRIDGE", p: [205, river(205)], z: 4, radius: 22, confidence: 0.83, mode: "rgb", maxDistance: 700, truth: true },
      ...roadPts.slice(0, 2).map((p, i) => ({ id: `road-${i}`, kind: "FLOODED_ROAD" as const, p, z: 0, radius: 30, confidence: 0.78 - i * 0.06, mode: "rgb" as const, maxDistance: 700, truth: true })),
    ],
    thermalRange: [8, 30],
  };
}

// --- 3. night search and rescue in a mountain gorge ------------------------------------------------

function sarSite(): SiteModel {
  const rng = mulberry32(303);
  const trail: XY[] = [[-1200, -40], [-800, 20], [-450, -30], [-100, 60], [250, 10], [600, 120], [1000, 80], [1200, 160]];
  const heightAt = (x: number, y: number) => {
    const valley = 1500 + 0.08 * x;
    const ridge = 420 * smooth(80, 900, Math.abs(y - 40 * Math.sin(x / 300))) + 160 * fbm(x / 500, y / 500, 31) + 40 * fbm(x / 120, y / 120, 32);
    return valley + ridge;
  };
  const trees: Tree[] = [];
  for (let i = 0; i < 900; i++) {
    const p: XY = [(rng() - 0.5) * SITE_SIZE, (rng() - 0.5) * 900];
    if (fbm(p[0] / 200, p[1] / 200, 33) < 0.5) continue;
    trees.push({ p, r: 2 + rng() * 2, h: 4 + rng() * 5, temp: 3 + rng() });
  }
  const person: XY = [540, 150];
  return {
    kind: "sar",
    night: true,
    heightAt,
    groundTemp: (x, y) => {
      // rocks and scree keep the day's heat; the trail and grass cool faster
      const rock = smooth(0.55, 0.75, fbm(x / 35, y / 35, 35));
      return 3.5 + 3 * fbm(x / 90, y / 90, 34) + 2 * rock - (distToPolyline([x, y], trail) < 1.6 ? 1 : 0);
    },
    groundColor: (x, y) => {
      const n = fbm(x / 120, y / 120, 36);
      let c = mix(hex("#7d7465"), hex("#5f6a4a"), smooth(0.45, 0.6, fbm(x / 260, y / 260, 37)));
      c = mix(c, hex("#9a9284"), n * 0.4);
      const d = distToPolyline([x, y], trail);
      if (d < 1.6) c = mix(hex("#b3a88f"), c, d / 1.6);
      return c;
    },
    trees,
    houses: [{ p: [-330, 262], w: 6, d: 5, h: 2.6, rot: 0.4, roof: "#6b6255", temp: 14 }], // shepherd hut
    roads: [trail],
    // two lost hikers: one sits on a rock (tired), the other stands next to him and waves at the drone
    people: [
      { p: person, temp: 31, sitting: true, jacket: "#e8622a", rot: 0.6, lamp: true },
      { p: [person[0] + 2.2, person[1] - 1.4], temp: 32, sitting: false, jacket: "#d42f3c", rot: -0.9, waving: true, lamp: true },
    ],
    animals: [
      { p: [-312, 244], temp: 35 },
      { p: [-300, 238], temp: 35 },
      { p: [-317, 230], temp: 34 },
    ],
    candidates: [
      { id: "person", kind: "PERSON", p: [person[0] + 1.1, person[1] - 0.7], z: 0.8, radius: 2.4, // both hikers
        confidence: 0.87, mode: "thermal", maxDistance: 420, truth: true },
      { id: "animals", kind: "PERSON", p: [-310, 238], z: 0.6, radius: 10, confidence: 0.58, mode: "thermal", maxDistance: 420, truth: false },
    ],
    thermalRange: [1, 13], // auto-gain on a cold night: warm bodies saturate to white
  };
}
