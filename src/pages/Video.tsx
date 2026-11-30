/** Video monitoring: the live feed of a selected drone (RGB, thermal or split) and its incident's AI queue. */
import { useNavigate, useSearchParams } from "react-router-dom";
import { DetectionItem } from "@/components/DetectionItem";
import { DroneBadge } from "@/components/domain";
import { Button, Card, Field } from "@/components/ui";
import { VideoPanel } from "@/components/VideoPanel";
import { DRONES } from "@/data/region";
import type { FeedMode } from "@/sites/SiteFeed";
import { useFormat, useL, useT } from "@/i18n";
import { cn } from "@/lib/cn";
import { distance, fmtCoord } from "@/lib/geo";
import { dronePose } from "@/sim/pose";
import { useShallow } from "zustand/react/shallow";
import { useApp } from "@/store/app";

export function Video() {
  const t = useT();
  const l = useL();
  const f = useFormat();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const drones = useApp((s) => s.drones);
  const flying = drones.filter((d) => d.status === "FLYING");
  const id = params.get("drone") ?? flying[0]?.id ?? null;
  const mode = (params.get("mode") as FeedMode | "split" | null) ?? "rgb";
  const drone = drones.find((d) => d.id === id);
  const inc = useApp((s) => s.incidents.find((i) => i.id === drone?.incidentId));
  const detections = useApp(useShallow((s) => s.detections.filter((d) => d.incidentId === drone?.incidentId)));
  const pose = drone ? dronePose(drone, inc) : null;

  return (
    <div className="flex h-full">
      <aside className="w-64 shrink-0 overflow-y-auto border-r border-border bg-surface">
        <div className="border-b border-border p-4">
          <h1 className="text-lg font-semibold">{t("video.title")}</h1>
          <p className="mt-1 text-xs text-muted">{t("video.subtitle")}</p>
        </div>
        {drones.map((d) => (
          <button key={d.id} onClick={() => setParams({ drone: d.id })} className={cn("flex w-full items-center justify-between border-b border-border/60 px-4 py-3 text-left hover:bg-surface-2", d.id === id && "bg-surface-2")}>
            <span className="font-mono text-sm font-semibold">{DRONES.find((x) => x.id === d.id)!.name}</span>
            <DroneBadge s={d.status} />
          </button>
        ))}
      </aside>
      <div className="grid min-w-0 flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 xl:grid-cols-[1fr_360px]">
        <VideoPanel droneId={id} initialMode={mode} className="h-[calc(100vh-7.5rem)] min-h-[420px]" />
        <div className="space-y-4">
          <Card title={t("video.telemetry")}>
            <div className="px-4 py-2">
              {drone && pose ? (
                <>
                  <Field label={t("fleet.status")}><DroneBadge s={drone.status} /></Field>
                  <Field label={t("video.task")}>{inc ? <button className="text-blue-300 hover:underline" onClick={() => nav(`/incidents?id=${inc.id}`)}>{inc.code}</button> : t("common.dash")}</Field>
                  {inc && <Field label={t("inc.place")}><span className="block max-w-[200px] text-right">{l(inc.place)}</span></Field>}
                  <Field label={t("video.alt")}>{Math.round(pose.agl)} m</Field>
                  <Field label={t("video.coords")}><span className="font-mono text-[11px]">{fmtCoord(pose.lngLat)}</span></Field>
                  {inc && <Field label={t("video.dist")}>{f.num(distance(pose.lngLat, inc.at) / 1000, 2)} km</Field>}
                  <Field label={t("fleet.battery")}>{Math.round(drone.battery)}%</Field>
                  <Field label={t("video.link")}>{drone.status === "FLYING" ? t("video.linkOk") : t("common.dash")}</Field>
                </>
              ) : (
                <p className="py-2 text-sm text-subtle">{t("video.noDrone")}</p>
              )}
            </div>
          </Card>
          <Card title={t("video.ai")}>
            <div className="space-y-2 p-3">
              {detections.length === 0 ? <p className="text-sm text-subtle">{t("inc.aiWait")}</p> : detections.map((d) => <DetectionItem key={d.id} d={d} />)}
              <p className="text-[11px] text-subtle">{t("ai.disclaimer")}</p>
            </div>
          </Card>
          {inc && <Button className="w-full" onClick={() => nav(`/incidents?id=${inc.id}`)}>{t("dash.card")}</Button>}
        </div>
      </div>
    </div>
  );
}
