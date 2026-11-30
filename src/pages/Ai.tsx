import { useState } from "react";
import { DetectionItem } from "@/components/DetectionItem";
import { PageHeader, Segmented } from "@/components/ui";
import { useT } from "@/i18n";
import { useApp } from "@/store/app";

/** AI analytics: every detection of the simulated models, waiting for or reviewed by an operator. */
export function Ai() {
  const t = useT();
  const all = useApp((s) => s.detections);
  const [f, setF] = useState<"PENDING" | "ALL">("PENDING");
  const list = f === "PENDING" ? all.filter((d) => d.status === "PENDING") : all;
  return (
    <div className="p-6">
      <PageHeader
        title={t("ai.title")}
        subtitle={t("ai.subtitle")}
        actions={<Segmented value={f} onChange={setF} options={[{ value: "PENDING", label: t("ai.pending") }, { value: "ALL", label: t("common.all") }]} />}
      />
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 2xl:grid-cols-3">
        {list.map((d) => (
          <DetectionItem key={d.id} d={d} showIncident />
        ))}
      </div>
      {list.length === 0 && <p className="text-sm text-subtle">{t("ai.empty")}</p>}
      <p className="mt-4 text-[11px] text-subtle">{t("ai.disclaimer")}</p>
    </div>
  );
}
