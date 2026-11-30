/** Reports and archive: closed incidents of the last 90 days (synthetic) and the current shift. */
import { Printer } from "lucide-react";
import { useMemo } from "react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button, Card, Kpi, PageHeader } from "@/components/ui";
import { historicIncidents } from "@/data/region";
import type { IncidentType } from "@/data/types";
import { useFormat, useT, type TKey } from "@/i18n";
import { useApp } from "@/store/app";

const TYPES: IncidentType[] = ["FIRE", "FLOOD", "SAR", "ROAD", "GAS", "COLLAPSE"];

export function Reports() {
  const t = useT();
  const f = useFormat();
  const hist = useMemo(() => historicIncidents(), []);
  const incidents = useApp((s) => s.incidents);
  const detections = useApp((s) => s.detections);
  const byType = TYPES.map((ty) => ({ name: t(`type.${ty}` as TKey), n: hist.filter((h) => h.type === ty).length }));
  const weeks = Array.from({ length: 13 }, (_, i) => {
    const end = Date.parse("2026-11-29T12:00:00Z") - i * 7 * 86_400_000;
    return { name: f.date(new Date(end - 6 * 86_400_000).toISOString()).slice(0, 6), n: hist.filter((h) => Date.parse(h.reportedAt) <= end && Date.parse(h.reportedAt) > end - 7 * 86_400_000).length };
  }).reverse();
  const withDrone = hist.filter((h) => h.droneUsed).length;
  const reviewed = detections.filter((d) => d.status !== "PENDING");
  return (
    <div className="p-6">
      <PageHeader
        title={t("rep.title")}
        subtitle={t("rep.subtitle")}
        actions={
          <Button onClick={() => window.print()}>
            <Printer className="size-4" />
            {t("rep.pdf")}
          </Button>
        }
      />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={t("rep.total")} value={hist.length} hint={t("rep.totalHint")} />
        <Kpi label={t("rep.withDrone")} value={withDrone} hint={t("rep.withDroneHint")} />
        <Kpi label={t("rep.shift")} value={incidents.length} hint={t("rep.shiftHint")} />
        <Kpi label={t("rep.reviewed")} value={`${reviewed.filter((d) => d.status === "CONFIRMED").length} / ${reviewed.length}`} hint={t("rep.reviewedHint")} tone="ai" />
      </div>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Card title={t("rep.byType")}>
          <div className="h-64 p-3">
            <ResponsiveContainer>
              <BarChart data={byType} layout="vertical" margin={{ left: 10, right: 16 }}>
                <XAxis type="number" allowDecimals={false} stroke="#5e6b80" fontSize={11} />
                <YAxis type="category" dataKey="name" width={130} stroke="#8d9ab0" fontSize={11} />
                <Tooltip cursor={{ fill: "rgba(255,255,255,0.04)" }} contentStyle={{ background: "#131b28", border: "1px solid #2d3b51", fontSize: 12 }} />
                <Bar dataKey="n" fill="#f97316" radius={[0, 4, 4, 0]} name={t("rep.count")} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title={t("rep.byWeek")}>
          <div className="h-64 p-3">
            <ResponsiveContainer>
              <BarChart data={weeks} margin={{ right: 10 }}>
                <XAxis dataKey="name" stroke="#5e6b80" fontSize={10} />
                <YAxis allowDecimals={false} stroke="#5e6b80" fontSize={11} />
                <Tooltip cursor={{ fill: "rgba(255,255,255,0.04)" }} contentStyle={{ background: "#131b28", border: "1px solid #2d3b51", fontSize: 12 }} />
                <Bar dataKey="n" fill="#2f6fed" radius={[4, 4, 0, 0]} name={t("rep.count")} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
      <p className="mt-4 text-[11px] text-subtle">{t("rep.note")}</p>
    </div>
  );
}
