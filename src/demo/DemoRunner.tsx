/**
 * Demo mode (~2 min): plays the storyboard on live screens. Problem → the situation centre → how it
 * works → fire → flood → search and rescue → the unified platform. It uses the same store actions as
 * an operator; every AI box is still confirmed or rejected explicitly, as the storyboard requires.
 * Each screen is held long enough to read, flights run close to the on-screen time scale, and the
 * caption carries a live line ("Now: ...") derived from the store every 0.5 s.
 */
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ACCOUNTS } from "@/data/accounts";
import type { DetectionKind } from "@/data/types";
import { useFormat, useT, type TKey } from "@/i18n";
import { distance, fmtCoord } from "@/lib/geo";
import { CRUISE } from "@/sim/flight";
import { activeIncidents, droneDef, useApp } from "@/store/app";
import { DEMO_STEPS, useDemo, type Focus } from "./demo";

class Cancelled extends Error {}

export function DemoRunner() {
  const running = useDemo((s) => s.running);
  const nav = useNavigate();
  useEffect(() => {
    if (!running) return;
    let cancelled = false;
    const app = () => useApp.getState();
    const check = () => {
      if (cancelled || !useDemo.getState().running) throw new Cancelled();
    };
    const wait = async (ms: number) => {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        check();
        await new Promise((r) => setTimeout(r, 50));
      }
    };
    const waitFor = async (pred: () => boolean, ms: number) => {
      const end = Date.now() + ms;
      while (!pred() && Date.now() < end) await wait(100);
      return pred();
    };
    const cap = (step: number, title: TKey, text: TKey) => useDemo.getState().set({ caption: { step, title, text } });
    const focus = (f: Focus | null) => useDemo.getState().set({ focus: f });
    const scale = (v: number) => app().setTimeScale(v);

    /**
     * Register the report (map with the new incident), task the nearest drone at time scale `ts` (route on
     * the map for `mapMs`), then follow the transit on the video page until the drone is on scene.
     */
    const respond = async (reportId: string, mode: "rgb" | "thermal", ts: number, mapMs: number) => {
      const incId = app().registerReport(reportId)!;
      focus({ incId });
      nav(`/?inc=${incId}`);
      await wait(4500);
      const s = app().suggestDrone(incId)!;
      scale(ts);
      app().dispatch(incId, s.droneId);
      focus({ incId, droneId: s.droneId });
      await wait(mapMs);
      nav(`/video?drone=${s.droneId}&mode=${mode}`);
      focus({ incId, droneId: s.droneId, mode });
      await waitFor(() => app().drones.find((d) => d.id === s.droneId)?.phase === "ON_SCENE", 30_000);
      return { incId, droneId: s.droneId };
    };
    /** Wait for an AI candidate, keep its box on screen for `hold` ms, then the operator decides. */
    const review = async (incId: string, kinds: DetectionKind[], o: { hold: number; timeout?: number; result?: "CONFIRMED" | "REJECTED"; candId?: string }) => {
      const find = () => app().detections.find((d) => d.incidentId === incId && d.status === "PENDING" && kinds.includes(d.kind) && (!o.candId || d.candId === o.candId));
      if (!(await waitFor(() => !!find(), o.timeout ?? 8000))) return;
      await wait(o.hold);
      const d = find();
      if (d) app().review(d.id, o.result ?? "CONFIRMED");
    };

    (async () => {
      try {
        app().reset();
        useApp.setState({ user: ACCOUNTS[1] });
        scale(1);

        cap(0, "demo.t0", "demo.c0");
        focus(null);
        nav("/");
        await wait(6000);

        // How it works on the fire report: card, drone task and route, the transit on video, an AI mark.
        cap(1, "demo.t1", "demo.c1");
        const fire = await respond("r1", "rgb", 1.25, 4000);
        await review(fire.incId, ["SMOKE"], { hold: 4000 });
        await wait(1000);

        cap(2, "demo.t2", "demo.c2");
        nav(`/video?drone=${fire.droneId}&mode=thermal`);
        focus({ ...fire, mode: "thermal" });
        await review(fire.incId, ["FIRE"], { hold: 4500 });
        await review(fire.incId, ["FIRE"], { hold: 1500, timeout: 2000 });
        await review(fire.incId, ["HEAT"], { hold: 3000 });
        await wait(2000);
        app().alertUnits(fire.incId);
        await wait(1500);
        nav(`/incidents?id=${fire.incId}`);
        await wait(5500);

        cap(3, "demo.t3", "demo.c3");
        const flood = await respond("r2", "rgb", 1.25, 3000);
        await review(flood.incId, ["FLOOD_ZONE"], { hold: 3500 });
        await review(flood.incId, ["FLOODED_ROAD"], { hold: 3000 });
        await review(flood.incId, ["FLOODED_ROAD"], { hold: 1500, timeout: 3000 });
        await review(flood.incId, ["BRIDGE"], { hold: 3000 });
        await wait(1500);
        app().alertUnits(flood.incId);
        nav(`/incidents?id=${flood.incId}`);
        await wait(6000);

        // Night search: the grid is flown at 1.5x; the operator rejects the animals, then confirms the person.
        cap(4, "demo.t4", "demo.c4");
        const sar = await respond("r3", "thermal", 1.5, 4000);
        await review(sar.incId, ["PERSON"], { hold: 4000, timeout: 15_000, result: "REJECTED", candId: "animals" });
        const person = () => app().detections.some((d) => d.incidentId === sar.incId && d.candId === "person");
        // Safety net for a slow machine or an odd window size: speed the grid up if the find is late.
        if (!(await waitFor(person, 20_000))) {
          scale(3);
          await waitFor(person, 25_000);
          scale(1.5);
        }
        scale(1);
        await review(sar.incId, ["PERSON"], { hold: 4500, timeout: 1000, candId: "person" });
        await wait(2500);
        app().alertUnits(sar.incId);
        await wait(1500);
        nav(`/incidents?id=${sar.incId}`);
        await wait(6000);

        cap(5, "demo.t5", "demo.c5");
        focus(null);
        nav("/");
        await wait(7000);
      } catch (e) {
        if (!(e instanceof Cancelled)) console.error(e);
      } finally {
        useApp.getState().setTimeScale(1);
        if (!cancelled) useDemo.getState().stop();
      }
    })();
    return () => {
      cancelled = true;
      useApp.getState().setTimeScale(1);
    };
  }, [running]); // eslint-disable-line react-hooks/exhaustive-deps

  return <DemoCaption />;
}

type Translate = ReturnType<typeof useT>;
type Format = ReturnType<typeof useFormat>;
const RECENT_MS = 4000; // an operator decision stays on the live line this long

/** The live line: what is happening right now for the followed incident (or the whole centre). */
function liveLine(focus: Focus | null, t: Translate, f: Format): string {
  const st = useApp.getState();
  const inc = focus?.incId ? st.incidents.find((i) => i.id === focus.incId) : undefined;
  if (!inc) {
    return t("live.overview", { inc: activeIncidents(st.incidents).length, ready: st.drones.filter((d) => d.status === "READY").length, reports: st.reports.filter((r) => !r.incidentId).length });
  }
  const alerts = st.alerts.filter((a) => a.incidentId === inc.id);
  if (alerts.length) {
    const ack = alerts.filter((a) => a.ackAt).length;
    return ack === alerts.length ? t("live.acked", { n: ack }) : t("live.alerted", { n: alerts.length, ack });
  }
  const dets = st.detections.filter((d) => d.incidentId === inc.id);
  const last = dets.filter((d) => d.reviewedAt && Date.now() - Date.parse(d.reviewedAt) < RECENT_MS).sort((a, b) => Date.parse(b.reviewedAt!) - Date.parse(a.reviewedAt!))[0];
  if (last) {
    const kind = t(`det.${last.kind}` as TKey);
    if (last.status === "REJECTED") return last.candId === "animals" ? t("live.animals") : t("live.rejected", { kind });
    return last.kind === "PERSON" ? t("live.person", { coord: fmtCoord(last.at) }) : t("live.confirmed", { kind });
  }
  const pending = dets.filter((d) => d.status === "PENDING");
  if (pending.length) return t("live.pending", { n: pending.length, kinds: [...new Set(pending.map((d) => t(`det.${d.kind}` as TKey)))].join(", ") });
  const d = st.drones.find((x) => x.id === (focus?.droneId ?? inc.droneId));
  if (d?.status === "FLYING" && d.incidentId === inc.id) {
    const drone = droneDef(d.id).name;
    const cam = focus?.mode === "thermal" ? t("video.thermal") : "RGB";
    if (d.phase === "ON_SCENE") return t(inc.type === "SAR" && !inc.foundAt ? "live.search" : "live.onScene", { drone, cam });
    if (d.phase === "TRANSIT" && d.from && d.to) {
      const left = distance(d.from, d.to) * (1 - d.t);
      return t("live.transit", { drone, code: inc.code, km: f.num(left / 1000, 1), eta: Math.max(1, Math.round(left / CRUISE / 60)) });
    }
  }
  return t("live.registered", { code: inc.code });
}

function DemoCaption() {
  const t = useT();
  const f = useFormat();
  const caption = useDemo((s) => s.caption);
  const running = useDemo((s) => s.running);
  const focus = useDemo((s) => s.focus);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!running) return;
    const h = setInterval(() => setTick((n) => n + 1), 500);
    return () => clearInterval(h);
  }, [running]);
  if (!running || !caption) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-[60] flex justify-center px-6">
      <div className="w-full max-w-3xl rounded-xl border border-white/15 bg-black/80 px-5 py-3.5 text-white shadow-2xl backdrop-blur">
        <div className="mb-1 flex items-center gap-3">
          <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-sky-300">{t(caption.title)}</span>
          <span className="flex gap-1">
            {Array.from({ length: DEMO_STEPS }, (_, i) => (
              <span key={i} className={`h-1 w-5 rounded-full ${i <= caption.step ? "bg-sky-400" : "bg-white/20"}`} />
            ))}
          </span>
          <span className="ml-auto text-[11px] tabular-nums text-white/60">{t("demo.step", { n: caption.step + 1, N: DEMO_STEPS })}</span>
        </div>
        <p className="text-sm leading-snug text-white/90">{t(caption.text)}</p>
        <p className="mt-2 flex min-h-[2.6em] items-start gap-2 border-t border-white/10 pt-2 text-[13px] leading-snug">
          <span className="mt-1.5 size-2 shrink-0 animate-pulse rounded-full bg-amber-400" />
          <span className="shrink-0 font-semibold text-amber-300">{t("demo.now")}</span>
          <span className="text-white">{liveLine(focus, t, f)}</span>
        </p>
      </div>
    </div>
  );
}
