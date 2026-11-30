/**
 * Incident journal and the incident card: what, when, where; the drone reconnaissance with the AI
 * detections for the operator; zones on the map; units, alerts and their acknowledgement; history.
 */
import { Archive, BellRing, Eye, Navigation, Undo2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { DetectionItem } from "@/components/DetectionItem";
import { DispatchDialog } from "@/components/DispatchDialog";
import { SeverityBadge, StatusBadge, TypeIcon, useUnitName } from "@/components/domain";
import { Badge, Button, Card, Field, Segmented } from "@/components/ui";
import { VideoPanel } from "@/components/VideoPanel";
import { DRONES, historicIncidents } from "@/data/region";
import type { IncidentStatus } from "@/data/types";
import { useFormat, useL, useT, type TKey } from "@/i18n";
import { cn } from "@/lib/cn";
import { fmtCoord, polyArea } from "@/lib/geo";
import { SituationMap } from "@/map/SituationMap";
import { siteOf } from "@/sim/pose";
import { fireState } from "@/sites/fire";
import { floodAreaHa, searchArea } from "@/sites/zones";
import { siteModel } from "@/sites/model";
import { useShallow } from "zustand/react/shallow";
import { useApp, type Incident } from "@/store/app";

const FLOW: IncidentStatus[] = ["NEW", "RECON", "CONFIRMED", "RESPONSE", "MONITORING", "CLOSED"];

export function Incidents() {
  const t = useT();
  const l = useL();
  const f = useFormat();
  const [params, setParams] = useSearchParams();
  const incidents = useApp((s) => s.incidents);
  const [tab, setTab] = useState<"active" | "archive">("active");
  const history = useMemo(() => historicIncidents(), []);
  const list = tab === "active" ? incidents.filter((i) => i.status !== "CLOSED") : incidents.filter((i) => i.status === "CLOSED");
  const id = params.get("id") ?? list[0]?.id;
  const inc = incidents.find((i) => i.id === id);

  return (
    <div className="flex h-full">
      <aside className="flex w-80 shrink-0 flex-col border-r border-border bg-surface">
        <div className="border-b border-border p-4">
          <h1 className="text-lg font-semibold">{t("inc.title")}</h1>
          <Segmented
            className="mt-3"
            value={tab}
            onChange={setTab}
            options={[
              { value: "active", label: t("inc.active") },
              { value: "archive", label: t("inc.archive") },
            ]}
          />
        </div>
        <ul className="flex-1 overflow-y-auto">
          {list.map((i) => (
            <li key={i.id}>
              <button onClick={() => setParams({ id: i.id })} className={cn("w-full border-b border-border/60 px-4 py-3 text-left hover:bg-surface-2", i.id === id && "bg-surface-2")}>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-medium">
                    <TypeIcon type={i.type} className="size-4 text-muted" />
                    <span className="font-mono text-xs">{i.code}</span>
                  </span>
                  <SeverityBadge s={i.severity} />
                </div>
                <div className="mt-0.5 truncate text-xs text-muted">{l(i.place)}</div>
                <div className="mt-1.5 flex items-center justify-between">
                  <StatusBadge s={i.status} />
                  <span className="text-[11px] text-subtle">{f.dateTime(i.reportedAt)}</span>
                </div>
              </button>
            </li>
          ))}
          {tab === "archive" &&
            history.map((h) => (
              <li key={h.id} className="border-b border-border/60 px-4 py-3 opacity-80">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm">
                    <TypeIcon type={h.type} className="size-4 text-muted" />
                    <span className="font-mono text-xs">{h.code}</span>
                    {t(`type.${h.type}` as TKey)}
                  </span>
                  <SeverityBadge s={h.severity} />
                </div>
                <div className="mt-0.5 flex justify-between text-xs text-muted">
                  <span>{l(h.place)}</span>
                  <span>{f.date(h.reportedAt)}</span>
                </div>
              </li>
            ))}
        </ul>
      </aside>
      {inc ? <IncidentCard inc={inc} /> : <div className="p-6 text-muted">{t("inc.none")}</div>}
    </div>
  );
}

export function IncidentCard({ inc }: { inc: Incident }) {
  const t = useT();
  const l = useL();
  const f = useFormat();
  const nav = useNavigate();
  const unitName = useUnitName();
  const detections = useApp(useShallow((s) => s.detections.filter((d) => d.incidentId === inc.id)));
  const alerts = useApp(useShallow((s) => s.alerts.filter((a) => a.incidentId === inc.id)));
  const drone = useApp((s) => s.drones.find((d) => d.id === inc.droneId));
  const { alertUnits, setStatus, close, recall } = useApp.getState();
  const [dispatch, setDispatch] = useState(false);
  const site = siteOf(inc);
  const idx = FLOW.indexOf(inc.status);
  const snapshots = detections.filter((d) => d.snapshot);

  return (
    <div className="min-w-0 flex-1 overflow-y-auto p-5">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <TypeIcon type={inc.type} className="size-5 text-ai" />
        <h2 className="text-lg font-semibold">
          <span className="font-mono">{inc.code}</span> · {t(`type.${inc.type}` as TKey)}
        </h2>
        <SeverityBadge s={inc.severity} />
        <StatusBadge s={inc.status} />
        <div className="flex-1" />
        {inc.status === "NEW" && site && (
          <Button variant="primary" onClick={() => setDispatch(true)}>
            <Navigation className="size-4" />
            {t("inc.dispatch")}
          </Button>
        )}
        {(inc.status === "RECON" || inc.status === "CONFIRMED") && site && (
          <Button variant="danger" onClick={() => (alertUnits(inc.id), toast.success(t("toast.alerted")))}>
            <BellRing className="size-4" />
            {t("inc.alert")}
          </Button>
        )}
        {inc.status === "RESPONSE" && (
          <Button onClick={() => setStatus(inc.id, "MONITORING")}>
            <Eye className="size-4" />
            {t("inc.toMonitoring")}
          </Button>
        )}
        {drone?.status === "FLYING" && drone.phase !== "RETURN" && (
          <Button onClick={() => recall(drone.id)}>
            <Undo2 className="size-4" />
            {t("inc.recall")}
          </Button>
        )}
        {inc.status !== "CLOSED" && (
          <Button onClick={() => (close(inc.id), toast(t("toast.closed", { code: inc.code })))}>
            <Archive className="size-4" />
            {t("inc.close")}
          </Button>
        )}
      </div>
      <ol className="mb-4 flex flex-wrap items-center gap-1 text-xs">
        {FLOW.map((s, i) => (
          <li key={s} className="flex items-center gap-1">
            <span className={cn("rounded-full border px-2.5 py-1", i <= idx ? "border-primary/50 bg-primary-soft text-blue-200" : "border-border text-subtle")}>{t(`ist.${s}` as TKey)}</span>
            {i < FLOW.length - 1 && <span className="text-subtle">→</span>}
          </li>
        ))}
      </ol>

      <div className="grid grid-cols-1 gap-4 2xl:grid-cols-2">
        <div className="space-y-4">
          <Card className="overflow-hidden">
            <div className="h-[320px]">
              <SituationMap selectedIncidentId={inc.id} focus={{ center: inc.at, zoom: site ? 13.4 : 12 }} />
            </div>
          </Card>
          {drone?.status === "FLYING" && (
            <Card title={t("inc.video", { drone: DRONES.find((d) => d.id === drone.id)!.name })} action={<Button size="sm" onClick={() => nav(`/video?drone=${drone.id}`)}>{t("dash.openVideo")}</Button>}>
              <VideoPanel droneId={drone.id} compact className="m-3 h-[260px]" />
            </Card>
          )}
        </div>
        <div className="space-y-4">
          <Card title={t("inc.info")}>
            <div className="px-4 py-2">
              <Field label={t("inc.reported")}>{f.dateTime(inc.reportedAt)}</Field>
              <Field label={t("inc.place")}>{l(inc.place)}</Field>
              <Field label={t("inc.coords")}>
                <span className="font-mono text-xs">{fmtCoord(inc.at)}</span>
              </Field>
              <Field label={t("inc.description")}>
                <span className="block max-w-sm text-right font-normal">{l(inc.description)}</span>
              </Field>
              <Field label={t("inc.drone")}>{inc.droneId ? DRONES.find((d) => d.id === inc.droneId)!.name : t("common.dash")}</Field>
              <SceneFacts inc={inc} />
            </div>
          </Card>
          {site && (
            <Card title={t("inc.ai")}>
              <div className="space-y-2 p-3">
                {detections.length === 0 ? <p className="text-sm text-subtle">{inc.droneId ? t("inc.aiWait") : t("inc.aiNone")}</p> : detections.map((d) => <DetectionItem key={d.id} d={d} />)}
                <p className="text-[11px] text-subtle">{t("ai.disclaimer")}</p>
              </div>
            </Card>
          )}
          <Card title={t("inc.units")}>
            {alerts.length === 0 && inc.unitIds.length === 0 ? (
              <p className="p-4 text-sm text-subtle">{t("inc.noUnits")}</p>
            ) : (
              <ul className="divide-y divide-border/60 text-sm">
                {(alerts.length ? alerts.map((a) => a.unitId) : inc.unitIds).map((u) => {
                  const a = alerts.find((x) => x.unitId === u);
                  return (
                    <li key={u} className="flex items-center justify-between gap-2 px-4 py-2.5">
                      <span>{unitName(u)}</span>
                      {a ? a.ackAt ? <Badge tone="ok">{t("alert.acked", { at: f.time(a.ackAt) })}</Badge> : <Badge tone="warning">{t("alert.waiting")}</Badge> : <Badge>{t("alert.assigned")}</Badge>}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
          {snapshots.length > 0 && (
            <Card title={t("inc.materials")}>
              <div className="grid grid-cols-3 gap-2 p-3">
                {snapshots.map((d) => (
                  <figure key={d.id} className="overflow-hidden rounded border border-border">
                    <img src={d.snapshot} alt="" className="aspect-video w-full object-cover" />
                    <figcaption className="bg-black/60 px-1.5 py-0.5 text-[10px]">
                      {t(`det.${d.kind}` as TKey)} · {f.time(d.createdAt)}
                    </figcaption>
                  </figure>
                ))}
              </div>
            </Card>
          )}
          <Card title={t("inc.history")}>
            <ul className="space-y-1 p-4 text-sm">
              {inc.history.map((h, i) => (
                <li key={i} className="flex gap-3">
                  <span className="w-16 shrink-0 text-xs tabular-nums text-subtle">{f.time(h.at)}</span>
                  <span className="flex-1">
                    {t(h.key, h.params?.kind ? { ...h.params, kind: t(`det.${h.params.kind}` as TKey) } : h.params)} · <span className="text-muted">{h.actor}</span>
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
      {dispatch && <DispatchDialog incidentId={inc.id} onClose={() => setDispatch(false)} onDone={() => toast.success(t("toast.dispatched"))} />}
    </div>
  );
}

/** Scenario figures from the confirmed reconnaissance (estimates for the operator). */
function SceneFacts({ inc }: { inc: Incident }) {
  const t = useT();
  const f = useFormat();
  const site = siteOf(inc);
  if (!site || inc.status === "NEW" || (site.kind !== "sar" && !inc.zoneConfirmed)) return null;
  if (site.kind === "fire") {
    const s = fireState(inc.fireT);
    let per = 0;
    for (let i = 0; i < s.perimeter.length; i++) {
      const a = s.perimeter[i];
      const b = s.perimeter[(i + 1) % s.perimeter.length];
      per += Math.hypot(a[0] - b[0], a[1] - b[1]);
    }
    return (
      <>
        <Field label={t("fact.fireArea")}>~{f.num(s.areaHa, 1)} {t("unit.ha")}</Field>
        <Field label={t("fact.perimeter")}>~{f.num(per / 1000, 2)} km</Field>
        <Field label={t("fact.spread")}>{t("fact.spreadNE")}</Field>
      </>
    );
  }
  if (site.kind === "flood") {
    const m = siteModel("flood");
    return (
      <>
        <Field label={t("fact.floodArea")}>~{f.num(floodAreaHa(), 0)} {t("unit.ha")}</Field>
        <Field label={t("fact.roads")}>{m.candidates.filter((c) => c.kind === "FLOODED_ROAD").length}</Field>
        <Field label={t("fact.route")}>{t("fact.routePrelim")}</Field>
      </>
    );
  }
  return (
    <>
      <Field label={t("fact.searchArea")}>~{f.num(polyArea(searchArea()) / 1e6, 2)} km²</Field>
      <Field label={t("fact.found")}>{inc.foundAt ? <Badge tone="ok" className="font-mono">{fmtCoord(inc.foundAt)}</Badge> : t("fact.notFound")}</Field>
    </>
  );
}
