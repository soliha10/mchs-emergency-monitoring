/**
 * Live video from a drone: the simulated gimbal feed (RGB / thermal), telemetry HUD and the boxes of the
 * simulated detector. New boxes are registered as AI detections (with a frame snapshot) that wait for
 * the operator's confirmation.
 */
import { Radio, VideoOff } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { DRONES } from "@/data/region";
import { useFormat, useT, type TKey } from "@/i18n";
import { cn } from "@/lib/cn";
import { distance, fmtCoord, fromLocal } from "@/lib/geo";
import { dronePose, siteOf, useDroneFeed } from "@/sim/pose";
import { SiteFeed, type FeedMode, type FrameInfo, type Palette } from "@/sites/SiteFeed";
import { useShallow } from "zustand/react/shallow";
import { useApp } from "@/store/app";
import { DETECTION_TONE } from "./domain";
import { Segmented } from "./ui";

export function VideoPanel({ droneId, compact, initialMode = "rgb", controls = true, className }: { droneId: string | null | undefined; compact?: boolean; initialMode?: FeedMode | "split"; controls?: boolean; className?: string }) {
  const t = useT();
  const [mode, setMode] = useState<FeedMode | "split">(initialMode);
  useEffect(() => setMode(initialMode), [initialMode]);
  const [palette, setPalette] = useState<Palette>("white");
  const [zoom, setZoom] = useState(1);
  const drone = useApp((s) => s.drones.find((d) => d.id === droneId));
  const inc = useApp((s) => s.incidents.find((i) => i.id === drone?.incidentId));
  const site = siteOf(inc);
  const live = drone?.status === "FLYING" && site;

  return (
    <div className={cn("relative overflow-hidden rounded-lg border border-border bg-black", className)}>
      {live ? (
        mode === "split" ? (
          <div className="grid h-full grid-cols-2 gap-px bg-border">
            <Feed droneId={droneId!} mode="rgb" palette={palette} zoom={zoom} compact={compact} />
            <Feed droneId={droneId!} mode="thermal" palette={palette} zoom={zoom} compact={compact} detect={false} />
          </div>
        ) : (
          <Feed droneId={droneId!} mode={mode} palette={palette} zoom={zoom} compact={compact} />
        )
      ) : (
        <div className="flex h-full min-h-48 flex-col items-center justify-center gap-2 text-sm text-subtle">
          <VideoOff className="size-6" />
          {droneId ? t("video.noSignal", { drone: DRONES.find((d) => d.id === droneId)?.name ?? "" }) : t("video.noDrone")}
        </div>
      )}
      {live && controls && (
        <div className="absolute right-2 top-9 flex flex-col items-end gap-1.5">
          <Segmented
            value={mode}
            onChange={setMode}
            className="bg-black/60"
            options={[
              { value: "rgb", label: "RGB" },
              { value: "thermal", label: t("video.thermal") },
              ...(compact ? [] : [{ value: "split" as const, label: t("video.split") }]),
            ]}
          />
          {mode !== "rgb" && (
            <Segmented
              value={palette}
              onChange={setPalette}
              className="bg-black/60"
              options={[
                { value: "white", label: "White-hot" },
                { value: "iron", label: "Ironbow" },
              ]}
            />
          )}
          {!compact && (
            <Segmented
              value={String(zoom)}
              onChange={(v) => setZoom(Number(v))}
              className="bg-black/60"
              options={[1, 2, 4].map((z) => ({ value: String(z), label: `${z}×` }))}
            />
          )}
        </div>
      )}
    </div>
  );
}

/** The evidence frame as a small JPEG (~15 KB), so it can be kept with the detection across reloads. */
function thumbnail(src: HTMLCanvasElement, width = 320): string {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = Math.round((src.height / Math.max(1, src.width)) * width);
  c.getContext("2d")?.drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.7);
}

function Feed({ droneId, mode, palette, zoom, compact, detect = true }: { droneId: string; mode: FeedMode; palette: Palette; zoom: number; compact?: boolean; detect?: boolean }) {
  const t = useT();
  const f = useFormat();
  const { pose, fireT } = useDroneFeed(droneId);
  const [info, setInfo] = useState<FrameInfo | null>(null);
  const drone = useApp((s) => s.drones.find((d) => d.id === droneId))!;
  const inc = useApp((s) => s.incidents.find((i) => i.id === drone.incidentId));
  const detections = useApp(useShallow((s) => s.detections.filter((d) => d.incidentId === drone.incidentId)));
  const site = siteOf(inc)!;
  const name = DRONES.find((d) => d.id === droneId)!.name;
  const seen = useRef(new Set<string>());

  const onFrame = useCallback(
    (fi: FrameInfo, canvas: HTMLCanvasElement) => {
      setInfo(fi);
      if (!detect) return;
      const st = useApp.getState();
      const d = st.drones.find((x) => x.id === droneId);
      const incident = st.incidents.find((i) => i.id === d?.incidentId);
      const s = siteOf(incident);
      if (!d || d.phase !== "ON_SCENE" || !incident || !s) return;
      for (const b of fi.boxes) {
        const key = incident.id + b.cand.id;
        if (seen.current.has(key) || st.detections.some((x) => x.incidentId === incident.id && x.candId === b.cand.id)) continue;
        seen.current.add(key);
        st.detect({ incidentId: incident.id, candId: b.cand.id, kind: b.cand.kind, confidence: b.cand.confidence, at: fromLocal(s.center, b.cand.p), snapshot: thumbnail(canvas), droneId });
      }
    },
    [droneId, detect],
  );

  const p = pose.current ?? dronePose(drone, inc);
  const distKm = distance(p.lngLat, site.center) / 1000;
  const status = (candId: string) => detections.find((d) => d.candId === candId)?.status;

  return (
    <div className="relative h-full min-h-48">
      <SiteFeed kind={site.kind} mode={mode} palette={palette} pose={pose} fireT={fireT} zoom={zoom} onFrame={onFrame} />
      <div className="pointer-events-none absolute inset-0 font-mono text-[10px] text-white" style={{ textShadow: "0 0 3px #000" }}>
        {info?.boxes.map((b) => {
          const st = status(b.cand.id);
          if (st === "REJECTED") return null;
          const color = DETECTION_TONE[b.cand.kind];
          return (
            <div key={b.cand.id} className="absolute" style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%`, border: `2px ${st === "CONFIRMED" ? "solid" : "dashed"} ${color}` }}>
              {!compact || st !== "CONFIRMED" ? (
                <div className="absolute -top-[18px] left-0 whitespace-nowrap px-1 py-0.5 text-[10px] font-semibold" style={{ background: color, color: "#000" }}>
                  {t(`det.${b.cand.kind}` as TKey)} {f.num(b.cand.confidence, 2)} · {st === "CONFIRMED" ? t("video.confirmed") : t("video.toCheck")}
                </div>
              ) : null}
            </div>
          );
        })}
        <div className="absolute left-2 top-2 flex items-center gap-1.5 rounded bg-black/55 px-1.5 py-0.5">
          <Radio className="size-3 animate-pulse text-red-400" />
          LIVE · {name} · {mode === "rgb" ? "RGB" : t("video.thermal").toUpperCase()}
        </div>
        {!compact && <div className="absolute right-2 top-2 rounded bg-black/55 px-1.5 py-0.5">{f.time(new Date().toISOString())}</div>}
        {mode === "thermal" && info && (
          <>
            <div className="absolute left-1/2 top-1/2 size-7 -translate-x-1/2 -translate-y-1/2 border border-white/70" />
            <div className="absolute left-1/2 top-1/2 ml-5 -translate-y-1/2 rounded bg-black/55 px-1 py-0.5">{f.num(info.spotTemp, 1)} °C</div>
            {!compact && (
              <div className="absolute bottom-8 right-2 flex items-center gap-1 rounded bg-black/55 px-1.5 py-0.5">
                <span className="h-2 w-16 rounded-sm" style={{ background: palette === "white" ? "linear-gradient(90deg,#111,#fff)" : "linear-gradient(90deg,#00000d,#5a0580,#d92640,#fa8c0d,#ffe033,#fff)" }} />
                {t("video.agc")}
              </div>
            )}
          </>
        )}
        <div className="absolute inset-x-2 bottom-2 flex flex-wrap gap-x-3 gap-y-0.5 rounded bg-black/55 px-1.5 py-0.5">
          <span>{t(`phase.${drone.phase ?? "TRANSIT"}` as TKey)}</span>
          <span>ALT {Math.round(info?.aglReal ?? p.agl)} m</span>
          {!compact && <span>HDG {String(Math.round(((90 - (p.heading * 180) / Math.PI) % 360 + 360) % 360)).padStart(3, "0")}°</span>}
          <span>{drone.phase === "TRANSIT" ? `${t("video.toSite")} ${f.num(distKm, 1)} km` : `BAT ${Math.round(drone.battery)}%`}</span>
          {!compact && <span>{fmtCoord(p.lngLat)}</span>}
          {zoom > 1 && <span>ZOOM {zoom}×</span>}
        </div>
      </div>
    </div>
  );
}
