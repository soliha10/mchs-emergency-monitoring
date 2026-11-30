import { Navigation } from "lucide-react";
import { useMemo, useState } from "react";
import { DRONES, UNITS } from "@/data/region";
import { useFormat, useL, useT } from "@/i18n";
import { cn } from "@/lib/cn";
import { distance } from "@/lib/geo";
import { CRUISE } from "@/sim/flight";
import { useApp } from "@/store/app";
import { DroneBadge } from "./domain";
import { Button, Modal } from "./ui";

/** "Form a drone task": the nearest ready aircraft is suggested; the operator decides. */
export function DispatchDialog({ incidentId, onClose, onDone }: { incidentId: string; onClose: () => void; onDone?: (droneId: string) => void }) {
  const t = useT();
  const l = useL();
  const f = useFormat();
  const inc = useApp((s) => s.incidents.find((i) => i.id === incidentId))!;
  const drones = useApp((s) => s.drones);
  const dispatch = useApp((s) => s.dispatch);
  const rows = useMemo(
    () =>
      drones
        .map((d) => {
          const def = DRONES.find((x) => x.id === d.id)!;
          const km = distance(def.base, inc.at) / 1000;
          return { d, def, km, eta: (km * 1000) / CRUISE / 60, ok: d.status === "READY" && d.battery >= 40 };
        })
        .sort((a, b) => Number(b.ok) - Number(a.ok) || a.km - b.km),
    [drones, inc.at],
  );
  const [sel, setSel] = useState(rows.find((r) => r.ok)?.d.id ?? null);
  return (
    <Modal open onClose={onClose} title={t("dispatch.title", { code: inc.code })}>
      <p className="mb-3 text-sm text-muted">{t("dispatch.hint")}</p>
      <ul className="max-h-80 space-y-1.5 overflow-y-auto">
        {rows.map((r, i) => (
          <li key={r.d.id}>
            <button disabled={!r.ok} onClick={() => setSel(r.d.id)} className={cn("flex w-full items-center gap-3 rounded-md border px-3 py-2 text-left text-sm disabled:opacity-45", sel === r.d.id ? "border-primary bg-primary-soft" : "border-border bg-surface-2 hover:border-border-strong")}>
              <span className="w-16 font-mono font-semibold">{r.def.name}</span>
              <span className="flex-1 text-xs text-muted">{l(UNITS.find((u) => u.id === r.def.unitId)!.name)}</span>
              <span className="text-xs tabular-nums">{f.num(r.km, 1)} km · ~{f.num(r.eta, 0)} {t("unit.min")}</span>
              <span className="text-xs tabular-nums text-muted">{Math.round(r.d.battery)}%</span>
              <DroneBadge s={r.d.status} />
              {i === 0 && r.ok && <span className="rounded bg-primary px-1.5 text-[10px] font-semibold text-white">{t("dispatch.nearest")}</span>}
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[11px] text-subtle">{t("dispatch.note")}</p>
      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={onClose}>{t("common.cancel")}</Button>
        <Button
          variant="primary"
          disabled={!sel}
          onClick={() => {
            if (!sel) return;
            dispatch(incidentId, sel);
            onDone?.(sel);
            onClose();
          }}
        >
          <Navigation className="size-4" />
          {t("dispatch.go")}
        </Button>
      </div>
    </Modal>
  );
}
