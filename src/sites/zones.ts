/** Map geometry derived from the site models: flood extent, search area, preliminary access route. */
import { fromLocal, polyArea, type LngLat, type XY } from "@/lib/geo";
import { searchPath } from "@/sim/flight";
import { siteModel } from "./model";

let flood: XY[] | null = null;
/** Flood extent: rays from the flooded centre until the ground rises above the water level. */
export function floodPolygon(): XY[] {
  if (flood) return flood;
  const m = siteModel("flood");
  const c: XY = [-100, -40];
  const pts: XY[] = [];
  for (let a = 0; a < 360; a += 5) {
    const r = (a * Math.PI) / 180;
    let d = 0;
    while (d < 1150 && m.heightAt(c[0] + Math.cos(r) * d, c[1] + Math.sin(r) * d) < m.water!.level) d += 8;
    pts.push([c[0] + Math.cos(r) * d, c[1] + Math.sin(r) * d]);
  }
  flood = pts;
  return pts;
}
export const floodAreaHa = () => polyArea(floodPolygon()) / 10_000;

export function searchArea(): XY[] {
  const p = searchPath();
  const xs = p.map((q) => q[0]);
  const ys = p.map((q) => q[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs) - 60, Math.max(...xs) + 60, Math.min(...ys) - 60, Math.max(...ys) + 60];
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}

/** Preliminary access route to the flooded village from the north road (for the operator to check). */
export const ACCESS_ROUTE: XY[] = [[-1150, 900], [-900, 700], [-700, 520], [-640, 420], [-520, 360], [-300, 330]];

export const toLngLats = (center: LngLat, pts: XY[]) => pts.map((p) => fromLocal(center, p));
