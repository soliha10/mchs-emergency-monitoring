import { Check, X } from "lucide-react";
import { DRONES } from "@/data/region";
import type { DetectionStatus } from "@/data/types";
import { useFormat, useT, type TKey } from "@/i18n";
import { fmtCoord } from "@/lib/geo";
import { useApp, type Detection } from "@/store/app";
import { DETECTION_TONE } from "./domain";
import { Badge, Button, type Tone } from "./ui";

// Pending = AI candidate; a confirmed hazard is red, a confirmed person (found) green; a rejected one is neutral.
const DSTAT_TONE: Record<DetectionStatus | "FOUND", Tone> = { PENDING: "ai", CONFIRMED: "danger", FOUND: "ok", REJECTED: "neutral" };

/** An AI detection with its frame and the operator's decision. */
export function DetectionItem({ d, showIncident }: { d: Detection; showIncident?: boolean }) {
  const t = useT();
  const f = useFormat();
  const review = useApp((s) => s.review);
  const user = useApp((s) => s.user);
  const inc = useApp((s) => s.incidents.find((i) => i.id === d.incidentId));
  return (
    <div className="flex gap-3 rounded-md border border-border bg-surface-2 p-2.5">
      <div className="relative h-20 w-32 shrink-0 overflow-hidden rounded bg-black">
        {d.snapshot ? <img src={d.snapshot} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-[10px] text-subtle">{t("ai.noFrame")}</div>}
        <span className="absolute left-1 top-1 rounded px-1 text-[9px] font-semibold text-black" style={{ background: DETECTION_TONE[d.kind] }}>
          AI
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium">{t(`det.${d.kind}` as TKey)}</span>
          <Badge tone={DSTAT_TONE[d.status === "CONFIRMED" && d.kind === "PERSON" ? "FOUND" : d.status]}>{t(`dstat.${d.status}` as TKey)}</Badge>
        </div>
        <div className="mt-0.5 text-[11px] text-muted">
          {t("ai.conf", { v: f.num(d.confidence, 2) })} · {f.time(d.createdAt)} {d.droneId && `· ${DRONES.find((x) => x.id === d.droneId)?.name}`}
          {showIncident && inc && ` · ${inc.code}`}
        </div>
        <div className="font-mono text-[10px] text-subtle">{fmtCoord(d.at)}</div>
        {d.status === "PENDING" ? (
          <div className="mt-1.5 flex gap-1.5">
            <Button size="sm" variant="danger" disabled={!user} onClick={() => review(d.id, "CONFIRMED")}>
              <Check className="size-3.5" />
              {t("ai.confirm")}
            </Button>
            <Button size="sm" onClick={() => review(d.id, "REJECTED")}>
              <X className="size-3.5" />
              {t("ai.reject")}
            </Button>
          </div>
        ) : (
          <div className="mt-1 text-[11px] text-muted">{t("ai.reviewed", { by: d.reviewedBy ?? "", at: f.time(d.reviewedAt ?? d.createdAt) })}</div>
        )}
      </div>
    </div>
  );
}
