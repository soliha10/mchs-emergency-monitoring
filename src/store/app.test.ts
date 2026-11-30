import { ACCOUNTS, DEMO_LOGIN, DEMO_PASSWORD } from "@/data/accounts";
import { fromLocal } from "@/lib/geo";
import { SITES } from "@/data/region";
import { useApp } from "./app";

const run = (s: number) => {
  for (let i = 0; i < s * 10; i++) useApp.getState().tick(0.1);
};

describe("emergency workflow", () => {
  beforeEach(() => {
    useApp.getState().reset();
    useApp.getState().login(DEMO_LOGIN, ACCOUNTS[0].email, DEMO_PASSWORD);
  });

  it("goes from a report to an acknowledged alert, with the operator in the loop", () => {
    const app = useApp.getState();
    const incId = app.registerReport("r1")!;
    expect(useApp.getState().incidents.find((i) => i.id === incId)?.status).toBe("NEW");
    const s = app.suggestDrone(incId)!;
    expect(s.droneId).toBe("d1"); // the eastern group is the nearest to the fire
    app.dispatch(incId, s.droneId);
    run(30);
    expect(useApp.getState().drones.find((d) => d.id === s.droneId)?.phase).toBe("ON_SCENE");

    const site = SITES.find((x) => x.id === "S-FIRE")!;
    useApp.getState().detect({ incidentId: incId, candId: "fire-head", kind: "FIRE", confidence: 0.93, at: fromLocal(site.center, [0, 0]) });
    useApp.getState().detect({ incidentId: incId, candId: "fire-head", kind: "FIRE", confidence: 0.93, at: site.center }); // no duplicates
    const det = useApp.getState().detections.filter((d) => d.incidentId === incId);
    expect(det).toHaveLength(1);
    expect(det[0].status).toBe("PENDING");
    expect(useApp.getState().incidents.find((i) => i.id === incId)?.zoneConfirmed).toBe(false);

    useApp.getState().review(det[0].id, "CONFIRMED");
    const inc = useApp.getState().incidents.find((i) => i.id === incId)!;
    expect(inc.status).toBe("CONFIRMED");
    expect(inc.severity).toBe("CRITICAL");
    expect(inc.zoneConfirmed).toBe(true);

    useApp.getState().alertUnits(incId);
    expect(useApp.getState().alerts.filter((a) => a.incidentId === incId && !a.ackAt)).toHaveLength(2);
    run(15);
    expect(useApp.getState().alerts.filter((a) => a.incidentId === incId).every((a) => a.ackAt)).toBe(true);
  });

  it("does not change the incident when the operator rejects a detection", () => {
    const incId = useApp.getState().registerReport("r3")!;
    useApp.getState().detect({ incidentId: incId, candId: "animals", kind: "PERSON", confidence: 0.58, at: [70, 41] });
    const d = useApp.getState().detections[0];
    useApp.getState().review(d.id, "REJECTED");
    const inc = useApp.getState().incidents.find((i) => i.id === incId)!;
    expect(inc.foundAt).toBeUndefined();
    expect(inc.status).toBe("NEW");
  });

  it("returns the drone to base and charges it after closing", () => {
    const incId = useApp.getState().registerReport("r2")!;
    useApp.getState().dispatch(incId, "d6");
    run(10);
    useApp.getState().close(incId);
    run(20);
    const d = useApp.getState().drones.find((x) => x.id === "d6")!;
    expect(d.status === "READY" || d.status === "CHARGING").toBe(true);
    expect(d.incidentId).toBeUndefined();
  });
});
