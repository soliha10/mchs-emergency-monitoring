/**
 * Situation centre: GIS map with drones and incidents, incoming reports, active incidents, the fleet
 * status and the live video of the selected incident's drone.
 */
import { BellRing, ClipboardPlus, Navigation, PhoneIncoming } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { useShallow } from "zustand/react/shallow";
import { DispatchDialog } from "@/components/DispatchDialog";
import { DroneBadge, SeverityBadge, StatusBadge, TypeIcon } from "@/components/domain";
import { EventFeed } from "@/components/EventFeed";
import { Badge, Button, Card, Kpi } from "@/components/ui";
import { VideoPanel } from "@/components/VideoPanel";
import { DRONES, SITES, UNITS } from "@/data/region";
import { useFormat, useL, useT, type TKey } from "@/i18n";
import { cn } from "@/lib/cn";
import { SituationMap } from "@/map/SituationMap";
import { activeIncidents, useApp } from "@/store/app";

export function Dashboard() {
  const t = useT();
  const l = useL();
  const f = useFormat();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const reports = useApp((s) => s.reports);
  const incidents = useApp(useShallow((s) => activeIncidents(s.incidents)));
  const drones = useApp((s) => s.drones);
  const pendingAi = useApp((s) => s.detections.filter((d) => d.status === "PENDING").length);
  const openAlerts = useApp((s) => s.alerts.filter((a) => !a.ackAt).length);
  const acked = useApp((s) => s.alerts.filter((a) => a.ackAt).length);
  const registerReport = useApp((s) => s.registerReport);
  const [dispatchFor, setDispatchFor] = useState<string | null>(null);
  const selId = params.get("inc") ?? incidents.find((i) => i.droneId)?.id ?? incidents[0]?.id ?? null;
  const sel = incidents.find((i) => i.id === selId);
  const videoDrone = sel?.droneId ?? drones.find((d) => d.status === "FLYING")?.id ?? null;
  const select = (id: string) => setParams({ inc: id }, { replace: true });
  const picked = params.get("inc") ? sel : undefined;
  const overview = useMemo(
    () => [...incidents.map((i) => i.at), ...UNITS.filter((u) => u.kind === "UAV").map((u) => u.base)],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [incidents.map((i) => i.id).join()],
  );
  const pending = reports.filter((r) => !r.incidentId);
  const flying = drones.filter((d) => d.status === "FLYING").length;
  const ready = drones.filter((d) => d.status === "READY").length;
  const critical = incidents.filter((i) => i.severity === "CRITICAL").length;

  return (
    <div className="p-5">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">{t("dash.title")}</h1>
          <p className="mt-1 text-sm text-muted">{t("dash.subtitle")}</p>
        </div>
        <div className="text-right font-mono text-sm text-muted">{f.dateTime(new Date().toISOString())}</div>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi label={t("kpi.active")} value={incidents.length} hint={t("kpi.activeHint", { n: critical })} tone={critical ? "bad" : incidents.length ? "warn" : "good"} />
        <Kpi label={t("kpi.reports")} value={pending.length} hint={t("kpi.reportsHint")} tone={pending.length ? "warn" : undefined} />
        <Kpi label={t("kpi.drones")} value={`${flying} / ${ready}`} hint={t("kpi.dronesHint", { n: drones.length })} tone={ready ? "good" : "bad"} />
        <Kpi label={t("kpi.ai")} value={pendingAi} hint={t("kpi.aiHint")} tone="ai" />
        <Kpi label={t("kpi.alerts")} value={openAlerts} hint={!openAlerts && acked ? t("kpi.alertsAcked", { n: acked }) : t("kpi.alertsHint")} tone={openAlerts ? "bad" : acked ? "good" : undefined} />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_400px]">
        <div className="min-w-0 space-y-4">
          <Card className="overflow-hidden">
            <div className="relative h-[460px]">
              {/* the whole situation (all active incidents and UAV groups) until an incident is picked */}
              <SituationMap selectedIncidentId={selId} onSelectIncident={select} focus={picked ? { center: picked.at, zoom: picked.zoneConfirmed ? 13.2 : 9.4 } : null} fit={overview} />
              {picked && (
              <Button size="sm" className="absolute right-3 top-3" onClick={() => setParams({}, { replace: true })}>
                {t("map.all")}
              </Button>
            )}
            <div className="absolute left-3 top-3 flex flex-wrap gap-2 rounded-md bg-black/60 px-2.5 py-1.5 text-[11px] text-white/85">
                {[["#ef4444", "sev.CRITICAL"], ["#f97316", "sev.HIGH"], ["#eab308", "sev.MEDIUM"], ["#38bdf8", "map.uav"]].map(([c, k]) => (
                  <span key={k} className="flex items-center gap-1">
                    <span className="size-2 rounded-full" style={{ background: c }} />
                    {t(k as TKey)}
                  </span>
                ))}
              </div>
            </div>
          </Card>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_300px]">
            <Card title={t("dash.video", { drone: videoDrone ? DRONES.find((d) => d.id === videoDrone)!.name : "-" })} action={videoDrone && <Button size="sm" onClick={() => nav(`/video?drone=${videoDrone}`)}>{t("dash.openVideo")}</Button>}>
              <VideoPanel droneId={videoDrone} compact className="m-3 h-[300px]" />
            </Card>
            <Card title={t("dash.fleet")}>
              <ul className="max-h-[340px] divide-y divide-border/60 overflow-y-auto">
                {drones.map((d) => {
                  const inc = incidents.find((i) => i.id === d.incidentId);
                  return (
                    <li key={d.id}>
                      <button onClick={() => nav(`/fleet?drone=${d.id}`)} className="flex w-full items-center gap-2 px-4 py-2 text-left text-xs hover:bg-surface-2">
                        <span className="w-14 font-mono font-semibold">{DRONES.find((x) => x.id === d.id)!.name}</span>
                        <span className="flex-1 truncate text-muted">{inc ? inc.code : ""}</span>
                        <span className="tabular-nums text-muted">{Math.round(d.battery)}%</span>
                        <DroneBadge s={d.status} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </Card>
          </div>
        </div>

        <div className="space-y-4">
          <Card title={<span className="flex items-center gap-2"><PhoneIncoming className="size-3.5" />{t("dash.reports")}</span>}>
            {pending.length === 0 ? (
              <p className="p-4 text-sm text-subtle">{t("dash.noReports")}</p>
            ) : (
              <ul className="divide-y divide-border/60">
                {pending.map((r) => {
                  const s = SITES.find((x) => x.id === r.siteId)!;
                  return (
                    <li key={r.id} className="p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 text-sm font-medium">
                          <TypeIcon type={s.type} className="size-4 text-ai" />
                          {t(`type.${s.type}` as TKey)}
                        </span>
                        <span className="text-[11px] text-subtle">{f.time(r.receivedAt)}</span>
                      </div>
                      <p className="mt-1 text-xs text-muted">{l(s.place)}</p>
                      <p className="mt-1 text-xs leading-snug">{l(s.report)}</p>
                      <Button
                        size="sm"
                        variant="primary"
                        className="mt-2"
                        onClick={() => {
                          const id = registerReport(r.id);
                          if (id) {
                            select(id);
                            toast.success(t("toast.registered"));
                          }
                        }}
                      >
                        <ClipboardPlus className="size-4" />
                        {t("dash.register")}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
          <Card title={t("dash.incidents")}>
            <ul className="divide-y divide-border/60">
              {incidents.map((i) => (
                <li key={i.id}>
                  <div className={cn("cursor-pointer px-4 py-3 hover:bg-surface-2", i.id === selId && "bg-surface-2")} onClick={() => select(i.id)}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-sm font-medium">
                        <TypeIcon type={i.type} className="size-4 text-muted" />
                        <span className="font-mono text-xs text-muted">{i.code}</span>
                        {t(`type.${i.type}` as TKey)}
                      </span>
                      <SeverityBadge s={i.severity} />
                    </div>
                    <div className="mt-1 truncate text-xs text-muted">{l(i.place)}</div>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <StatusBadge s={i.status} />
                      {i.droneId && <Badge tone="info">{DRONES.find((d) => d.id === i.droneId)!.name}</Badge>}
                      {i.foundAt && <Badge tone="ok">{t("inc.foundBadge")}</Badge>}
                      <span className="flex-1" />
                      {i.status === "NEW" && i.siteId && (
                        <Button size="sm" variant="primary" onClick={(e) => (e.stopPropagation(), setDispatchFor(i.id))}>
                          <Navigation className="size-3.5" />
                          {t("inc.dispatch")}
                        </Button>
                      )}
                      <Button size="sm" onClick={(e) => (e.stopPropagation(), nav(`/incidents?id=${i.id}`))}>
                        {t("dash.card")}
                      </Button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
          <Card title={<span className="flex items-center gap-2"><BellRing className="size-3.5" />{t("dash.events")}</span>}>
            <EventFeed limit={9} />
          </Card>
        </div>
      </div>
      {dispatchFor && <DispatchDialog incidentId={dispatchFor} onClose={() => setDispatchFor(null)} onDone={() => toast.success(t("toast.dispatched"))} />}
    </div>
  );
}
