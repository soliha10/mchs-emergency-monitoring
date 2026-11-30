/**
 * Simple wind-driven fire spread for the demo: an ellipse that grows from the ignition point and
 * drifts downwind. "Fire time" runs faster than the clock so the spread is visible on screen.
 */
import { ellipse, polyArea, type XY } from "@/lib/geo";
import type { Candidate } from "./model";
import { siteModel } from "./model";

export const FIRE_SPEED = 3; // fire seconds per simulated second
export const FIRE_START = 180; // the fire burned ~3 fire-minutes before the call

export interface FireState {
  center: XY;
  a: number;
  b: number;
  rot: number;
  perimeter: XY[];
  areaHa: number;
  head: XY;
}

export function fireState(t: number): FireState {
  const { fire } = siteModel("fire");
  const tt = Math.min(t, 1200);
  const a = 45 + 0.4 * tt;
  const b = 28 + 0.17 * tt;
  const rot = fire!.wind;
  const shift = 0.55 * (a - 45);
  const center: XY = [fire!.origin[0] + Math.cos(rot) * shift, fire!.origin[1] + Math.sin(rot) * shift];
  const perimeter = ellipse(center, a, b, rot, 48);
  return { center, a, b, rot, perimeter, areaHa: polyArea(perimeter) / 10_000, head: [center[0] + Math.cos(rot) * a, center[1] + Math.sin(rot) * a] };
}

/** What the simulated detector can find on the fire: the head, a flank, the smoke column, the burn scar. */
export function fireCandidates(t: number): Candidate[] {
  const f = fireState(t);
  const flank: XY = [f.center[0] - Math.sin(f.rot) * f.b, f.center[1] + Math.cos(f.rot) * f.b];
  return [
    { id: "fire-head", kind: "FIRE", p: f.head, z: 3, radius: 28, confidence: 0.93, mode: "both", maxDistance: 1800, truth: true },
    { id: "fire-flank", kind: "FIRE", p: flank, z: 3, radius: 22, confidence: 0.86, mode: "both", maxDistance: 1500, truth: true },
    { id: "smoke", kind: "SMOKE", p: [f.center[0] + 60, f.center[1] + 60], z: 140, radius: 70, confidence: 0.9, mode: "rgb", maxDistance: 2600, truth: true },
    { id: "heat", kind: "HEAT", p: f.center, z: 1, radius: Math.min(f.a, 120), confidence: 0.88, mode: "thermal", maxDistance: 1800, truth: true },
  ];
}
