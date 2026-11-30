import { create } from "zustand";
import type { TKey } from "@/i18n";

export interface Caption {
  step: number;
  title: TKey;
  text: TKey;
}

/** What the demo follows right now; the live line of the caption is derived from it and the store. */
export interface Focus {
  incId?: string;
  droneId?: string;
  mode?: "rgb" | "thermal";
}

interface DemoState {
  running: boolean;
  caption: Caption | null;
  focus: Focus | null;
  start: () => void;
  stop: () => void;
  set: (p: Partial<Pick<DemoState, "caption" | "focus">>) => void;
}

export const useDemo = create<DemoState>((set) => ({
  running: false,
  caption: null,
  focus: null,
  start: () => set({ running: true, caption: null, focus: null }),
  stop: () => set({ running: false, caption: null, focus: null }),
  set: (p) => set(p),
}));

export const DEMO_STEPS = 6;
