import { fireState } from "./fire";
import { siteModel } from "./model";
import { floodAreaHa, floodPolygon } from "./zones";

describe("site models", () => {
  it("grows the fire downwind over time", () => {
    const a = fireState(200);
    const b = fireState(600);
    expect(b.areaHa).toBeGreaterThan(a.areaHa);
    expect(b.head[0]).toBeGreaterThan(a.head[0]); // north-east wind
    expect(b.head[1]).toBeGreaterThan(a.head[1]);
  });

  it("floods the low land by the river and leaves the village edge dry", () => {
    const m = siteModel("flood");
    expect(floodPolygon().length).toBeGreaterThan(30);
    expect(floodAreaHa()).toBeGreaterThan(5);
    expect(m.heightAt(-100, -40)).toBeLessThan(m.water!.level);
    expect(m.heightAt(-100, 900)).toBeGreaterThan(m.water!.level);
  });

  it("places a warm person and colder ground on the night site", () => {
    const m = siteModel("sar");
    const p = m.people[0];
    expect(p.temp).toBeGreaterThan(m.groundTemp(p.p[0], p.p[1]) + 15);
    expect(m.candidates.some((c) => !c.truth)).toBe(true); // a false candidate for the operator to reject
  });
});
