/** Drone fleet: DJI Matrice 4T aircraft of the regional crews, status, battery, task and telemetry. */
import { Navigation, Undo2, Video as VideoIcon } from "lucide-react";
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { DispatchDialog } from "@/components/DispatchDialog";
import { DroneBadge } from "@/components/domain";
import { Button, Card, Field, PageHeader } from "@/components/ui";
import { DRONES, UNITS } from "@/data/region";
import { useFormat, useL, useT, type TKey } from "@/i18n";
import { cn } from "@/lib/cn";
import { fmtCoord } from "@/lib/geo";
import { dronePose } from "@/sim/pose";
import { activeIncidents, useApp } from "@/store/app";

export function Fleet() {
  const t = useT();
  const l = useL();
  const f = useFormat();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const drones = useApp((s) => s.drones);
  const incidents = useApp((s) => s.incidents);
  const recall = useApp((s) => s.recall);
  const sel = drones.find((d) => d.id === params.get("drone")) ?? drones[0];
  const inc = incidents.find((i) => i.id === sel.incidentId);
  const pose = dronePose(sel, inc);
  const [assign, setAssign] = useState<string | null>(null);
  const targets = activeIncidents(incidents).filter((i) => i.siteId && !i.droneId);

  return (
    <div className="p-6">
      <PageHeader title={t("fleet.title")} subtitle={t("fleet.subtitle")} />
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_380px]">
        <Card>
          <table className="w-full text-sm">
            <thead className="text-left text-[11px] uppercase tracking-wide text-muted">
              <tr className="border-b border-border">
                <th className="px-4 py-2.5 font-medium">{t("fleet.drone")}</th>
                <th className="px-4 py-2.5 font-medium">{t("fleet.unit")}</th>
                <th className="px-4 py-2.5 font-medium">{t("fleet.status")}</th>
                <th className="px-4 py-2.5 font-medium">{t("fleet.battery")}</th>
                <th className="px-4 py-2.5 font-medium">{t("fleet.task")}</th>
                <th className="px-4 py-2.5 font-medium">{t("fleet.phase")}</th>
              </tr>
            </thead>
            <tbody>
              {drones.map((d) => {
                const def = DRONES.find((x) => x.id === d.id)!;
                const i = incidents.find((x) => x.id === d.incidentId);
                return (
                  <tr key={d.id} onClick={() => setParams({ drone: d.id })} className={cn("cursor-pointer border-b border-border/60 last:border-0 hover:bg-surface-2", d.id === sel.id && "bg-surface-2")}>
                    <td className="px-4 py-3 font-mono font-semibold">{def.name}</td>
                    <td className="px-4 py-3 text-muted">{l(UNITS.find((u) => u.id === def.unitId)!.name)}</td>
                    <td className="px-4 py-3"><DroneBadge s={d.status} /></td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-16 overflow-hidden rounded bg-surface-3">
                          <div className={cn("h-full", d.battery > 50 ? "bg-emerald-400" : d.battery > 30 ? "bg-amber-400" : "bg-red-400")} style={{ width: `${d.battery}%` }} />
                        </div>
                        <span className="tabular-nums text-xs">{Math.round(d.battery)}%</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">{i?.code ?? ""}</td>
                    <td className="px-4 py-3 text-xs text-muted">{d.phase ? t(`phase.${d.phase}` as TKey) : ""}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
        <Card title={t("fleet.card", { drone: DRONES.find((x) => x.id === sel.id)!.name })}>
          <div className="px-4 py-2">
            <Field label={t("fleet.model")}>DJI Matrice 4T · RGB + {t("video.thermal")}</Field>
            <Field label={t("fleet.status")}><DroneBadge s={sel.status} /></Field>
            <Field label={t("fleet.battery")}>{Math.round(sel.battery)}%</Field>
            <Field label={t("fleet.flightTime")}>{f.num(sel.flightS / 60, 1)} {t("unit.min")}</Field>
            <Field label={t("video.alt")}>{Math.round(pose.agl)} m</Field>
            <Field label={t("video.coords")}><span className="font-mono text-[11px]">{fmtCoord(pose.lngLat)}</span></Field>
            <Field label={t("fleet.task")}>{inc ? `${inc.code} · ${t(`type.${inc.type}` as TKey)}` : t("common.dash")}</Field>
          </div>
          <div className="flex flex-wrap gap-2 border-t border-border p-3">
            {sel.status === "FLYING" && (
              <>
                <Button size="sm" variant="primary" onClick={() => nav(`/video?drone=${sel.id}`)}>
                  <VideoIcon className="size-4" />
                  {t("dash.openVideo")}
                </Button>
                {sel.phase !== "RETURN" && (
                  <Button size="sm" onClick={() => recall(sel.id)}>
                    <Undo2 className="size-4" />
                    {t("inc.recall")}
                  </Button>
                )}
              </>
            )}
            {sel.status === "READY" &&
              targets.map((i) => (
                <Button key={i.id} size="sm" onClick={() => setAssign(i.id)}>
                  <Navigation className="size-4" />
                  {t("fleet.assign", { code: i.code })}
                </Button>
              ))}
          </div>
          <p className="px-4 pb-3 text-[11px] text-subtle">{t("fleet.note")}</p>
        </Card>
      </div>
      {assign && <DispatchDialog incidentId={assign} onClose={() => setAssign(null)} />}
    </div>
  );
}
