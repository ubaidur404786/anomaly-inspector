/** The first picture on Start: which model answers for which problem, and what it learns from.
 *  One or two words each. The long texts are in datasets.ts and architecture.ts. */
import type { IconName } from "../ui/Icons";
import { datasetOf, EXPERIMENTS } from "./datasets";

export type ModelId = "reader" | "checks" | "seanet" | "rule" | "trees";
export interface Model { id: ModelId; name: string; icon: IconName; /** what it learns from */ from: string; /** what the training hands over */ gives: string }
export const MODELS: Model[] = [
  { id: "reader", name: "Twin network", icon: "net", from: "Known failures", gives: "weights" },
  { id: "checks", name: "Five checks", icon: "checks", from: "Normal data", gives: "limits" },
  { id: "seanet", name: "SEA-Net", icon: "pulse", from: "Other people", gives: "weights" },
  { id: "rule", name: "One rule", icon: "gauge", from: "Normal weeks", gives: "limit" },
  { id: "trees", name: "XGBoost", icon: "tree", from: "Labelled signals", gives: "trees" },
];
const OF: Record<string, ModelId> = { shad: "reader", heart: "checks", kpi: "checks", metro: "rule", nab: "checks", rats: "trees" };
/** SEA-Net only judges people it has never seen. */
export const modelOf = (set: string, one: string | null) => MODELS.find((m) => m.id === (one && EXPERIMENTS.includes(one) ? "seanet" : OF[set]))!;

/** The problem shown first in each dataset. null: we may not show a sample. */
export const FIRST_OF: Record<string, string | null> = { shad: "storage slow", heart: "heart medium", kpi: null, metro: "compressor 1", nab: "cloud server", rats: "example traffic" };
/** Where to go when somebody chooses a grey model. */
export const EXAMPLE: Record<ModelId, string> = { reader: "storage slow", checks: "cloud server", seanet: "new patient", rule: "compressor 1", trees: "example traffic" };
export const setOf = (one: string) => datasetOf(one).id;
