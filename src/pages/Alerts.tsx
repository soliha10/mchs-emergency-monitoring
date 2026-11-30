import { Card, Badge, PageHeader } from "@/components/ui";
import { useUnitName } from "@/components/domain";
import { useFormat, useT } from "@/i18n";
import { useApp } from "@/store/app";

/** Alerts to units with acknowledgement (the units' replies are simulated). */
export function Alerts() {
  const t = useT();
  const f = useFormat();
  const unitName = useUnitName();
  const alerts = useApp((s) => s.alerts);
  const incidents = useApp((s) => s.incidents);
  return (
    <div className="p-6">
      <PageHeader title={t("alerts.title")} subtitle={t("alerts.subtitle")} />
      <Card>
        <table className="w-full text-sm">
          <thead className="text-left text-[11px] uppercase tracking-wide text-muted">
            <tr className="border-b border-border">
              <th className="px-4 py-2.5 font-medium">{t("alerts.incident")}</th>
              <th className="px-4 py-2.5 font-medium">{t("alerts.unit")}</th>
              <th className="px-4 py-2.5 font-medium">{t("alerts.message")}</th>
              <th className="px-4 py-2.5 font-medium">{t("alerts.sent")}</th>
              <th className="px-4 py-2.5 font-medium">{t("alerts.ack")}</th>
            </tr>
          </thead>
          <tbody>
            {alerts.map((a) => {
              const inc = incidents.find((i) => i.id === a.incidentId);
              return (
                <tr key={a.id} className="border-b border-border/60 last:border-0">
                  <td className="px-4 py-3 font-mono text-xs">{inc?.code}</td>
                  <td className="px-4 py-3">{unitName(a.unitId)}</td>
                  <td className="px-4 py-3 text-muted">{t(a.key, { code: inc?.code ?? "" })}</td>
                  <td className="px-4 py-3 tabular-nums">{f.time(a.sentAt)}</td>
                  <td className="px-4 py-3">{a.ackAt ? <Badge tone="ok">{t("alert.acked", { at: f.time(a.ackAt) })}</Badge> : <Badge tone="warning">{t("alert.waiting")}</Badge>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {alerts.length === 0 && <p className="p-4 text-sm text-subtle">{t("alerts.empty")}</p>}
      </Card>
      <p className="mt-3 text-[11px] text-subtle">{t("alerts.note")}</p>
    </div>
  );
}
