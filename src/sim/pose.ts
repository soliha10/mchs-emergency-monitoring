import { useEffect, useRef } from "react";
import { DRONES, SITES } from "@/data/region";
import type { SiteKind } from "@/data/types";
import { SCENE_SPEED, onScenePose, transitPose, type Pose } from "@/sim/flight";
import { siteModel } from "@/sites/model";
import { useApp, type DroneState, type Incident } from "@/store/app";

export function siteOf(inc: Incident | undefined) {
  return inc?.siteId ? SITES.find((s) => s.id === inc.siteId) : undefined;
}

/** Pose of a drone from the store state (optionally with time extrapolated since the last tick). */
export function dronePose(d: DroneState, inc: Incident | undefined, extra = 0): Pose {
  const def = DRONES.find((x) => x.id === d.id)!;
  const site = siteOf(inc);
  if (d.status !== "FLYING" || !d.from || !d.to) return { ...transitPose(def.base, def.base, 0, site?.center ?? null), agl: 0 };
  if (d.phase === "ON_SCENE" && site) {
    return onScenePose(site.kind, site.center, (d.sceneT + extra) * SCENE_SPEED, { fireT: inc?.fireT, found: !!inc?.foundAt });
  }
  const pose = transitPose(d.from, d.to, d.t, site?.center ?? null);
  // En route the gimbal looks ahead at the incident site, so the feed shows the approach.
  if (site && d.phase === "TRANSIT") pose.look = [0, 0, siteModel(site.kind).heightAt(0, 0)];
  return pose;
}

/**
 * Refs with the pose of a drone and the fire clock, refreshed every animation frame and extrapolated
 * between store ticks so the camera moves smoothly.
 */
export function useDroneFeed(droneId: string | undefined) {
  const pose = useRef<Pose | null>(null);
  const fireT = useRef(0);
  const kindRef = useRef<SiteKind | null>(null);
  useEffect(() => {
    if (!droneId) return;
    let raf = 0;
    let lastScene = -1;
    let lastAt = performance.now();
    const loop = (now: number) => {
      const st = useApp.getState();
      const d = st.drones.find((x) => x.id === droneId);
      const inc = st.incidents.find((i) => i.id === d?.incidentId);
      if (d) {
        if (d.sceneT !== lastScene) {
          lastScene = d.sceneT;
          lastAt = now;
        }
        const extra = d.phase === "ON_SCENE" ? (Math.min(250, now - lastAt) / 1000) * st.timeScale : 0;
        pose.current = dronePose(d, inc, extra);
        fireT.current = inc?.fireT ?? 0;
        kindRef.current = siteOf(inc)?.kind ?? null;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [droneId]);
  return { pose, fireT, kindRef };
}
