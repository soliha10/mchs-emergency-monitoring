/**
 * DJI Matrice 4T flight patterns (simulated): transit from the crew's base, then an on-scene pattern
 * per incident kind (orbit over a fire or a flood, a search grid in the mountains, an orbit over a find).
 */
import { distance, fromLocal, headingTo, lerpLngLat, toLocal, type LngLat, type XY } from "@/lib/geo";
import type { SiteKind } from "@/data/types";
import { fireState } from "@/sites/fire";
import { siteModel } from "@/sites/model";

export const CRUISE = 17; // m/s, transit speed (the aircraft's own maximum is higher)
export const SPEEDUP = 75; // transit runs faster than real time so the demo stays short
export const SEARCH_SPEED = 15;
/** Search grid height above ground (m): low enough for a thermal signature of one person to stand out. */
export const SEARCH_AGL = 50;
/** Hover over found people: radius and height of the circle (m). */
const FOUND_RADIUS = 20;
const FOUND_AGL = 16;
export const SCENE_SPEED = 3; // on-scene patterns run 3x faster than real time

export interface Pose {
  p: XY; // local to the site
  lngLat: LngLat;
  agl: number;
  heading: number;
  /** Where the gimbal looks (local x, y and absolute height), or null for "forward and down". */
  look: [number, number, number] | null;
  /** Gimbal zoom the drone applies by itself (1 = wide); the operator's zoom multiplies it. */
  zoom?: number;
}

/** The search grid of the night scenario: west-east rows from the north, 140 m apart, along the gorge. */
const SEARCH_ROWS = [180, 40, -100, -240, -380];
const SEARCH_X: [number, number] = [-450, 760];
export function searchPath(): XY[] {
  const pts: XY[] = [];
  SEARCH_ROWS.forEach((y, i) => {
    const row: XY[] = [[SEARCH_X[0], y], [SEARCH_X[1], y]];
    pts.push(...(i % 2 ? row.reverse() : row));
  });
  return pts;
}

function alongPath(path: XY[], d: number): { p: XY; heading: number } {
  let rest = d;
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1];
    const [bx, by] = path[i];
    const seg = Math.hypot(bx - ax, by - ay);
    if (rest <= seg || i === path.length - 1) {
      const t = Math.min(1, rest / seg);
      return { p: [ax + (bx - ax) * t, ay + (by - ay) * t], heading: Math.atan2(by - ay, bx - ax) };
    }
    rest -= seg;
  }
  return { p: path[0], heading: 0 };
}

export function onScenePose(kind: SiteKind, center: LngLat, sceneT: number, opts: { fireT?: number; found?: boolean; foundT?: number }): Pose {
  const m = siteModel(kind);
  let p: XY;
  let heading: number;
  let agl: number;
  let look: [number, number, number] | null;
  let zoom: number | undefined;
  const orbit = (c: XY, r: number, w: number, a0 = 0) => {
    const a = a0 + sceneT * w;
    p = [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r];
    heading = a + Math.PI / 2;
  };
  if (kind === "fire") {
    const f = fireState(opts.fireT ?? 0);
    orbit(f.center, Math.max(320, f.a * 1.5), 0.045, -Math.PI / 2);
    agl = 190;
    look = [f.center[0], f.center[1], m.heightAt(f.center[0], f.center[1])];
  } else if (kind === "flood") {
    orbit([-60, 70], 520, 0.04, -Math.PI / 2);
    agl = 160;
    look = [-60, 70, m.water!.level];
  } else {
    const person = m.people[0].p;
    if (opts.found) {
      // a low, slow circle over the hikers with the gimbal zoomed in, so the people are clearly readable
      orbit(person, FOUND_RADIUS, 0.07, 0);
      agl = FOUND_AGL;
      look = [person[0], person[1], m.heightAt(person[0], person[1]) + 0.7]; // the spot meter sits on the seated hiker
      zoom = 2;
    } else {
      // From the arrival point (the site centre) straight to the first row, then along the grid.
      const path = [[0, 0] as XY, ...searchPath()];
      ({ p, heading } = alongPath(path, sceneT * SEARCH_SPEED));
      agl = SEARCH_AGL;
      look = null;
    }
  }
  return { p: p!, lngLat: fromLocal(center, p!), agl: agl!, heading: heading!, look: look!, zoom };
}

export function transitPose(from: LngLat, to: LngLat, t: number, site: LngLat | null): Pose {
  const lngLat = lerpLngLat(from, to, t);
  const total = distance(from, to);
  const d = t * total;
  const agl = Math.min(120, 20 + d * 0.2, 20 + (total - d) * 0.2);
  return { p: site ? toLocal(site, lngLat) : [0, 0], lngLat, agl, heading: headingTo(from, to), look: null };
}
