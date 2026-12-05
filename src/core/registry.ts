import data from "../../providers.json";
import { loadLocalKeys } from "./env";

/** Free limits: requests (r) and tokens (t) per minute (m), hour (h) and day (d). Leave out what a provider doesn't cap. */
export type Limits = { rpm?: number; rph?: number; rpd?: number; tpm?: number; tph?: number; tpd?: number };

export type ProviderDef = {
  id: string;
  name: string;
  baseUrl: string;
  keyEnv: string;
  needsEnv?: string[];
  modelsUrl?: string;
  signup: string;
  notes?: string;
};

export type ModelDef = {
  id: string;
  provider: string;
  model: string;
  limits: Limits;
  pool?: string;
  longContext?: boolean;
  verified?: boolean;
};

export type LaneDef = { description: string; json?: boolean; tiers: string[][] };

export type Settings = {
  attemptTimeoutMs: number;
  totalBudgetMs: number;
  quotaSafety: number;
  defaultMaxTokens: number;
  userPerMinute: number;
  failStreakToPause: number;
  failStreakToAlert: number;
  laneDownToAlert: number;
  alertCooldownHours: number;
};

type Registry = {
  version: string;
  providers: ProviderDef[];
  models: ModelDef[];
  lanes: Record<string, LaneDef>;
  settings: Settings;
};

const registry = data as unknown as Registry;

export const settings = registry.settings;
export const lanes = registry.lanes;
export const models = registry.models;
export const providers = registry.providers;
export const registryVersion = registry.version;

export function getModel(id: string) {
  return models.find((m) => m.id === id);
}

export function getProvider(id: string) {
  return providers.find((p) => p.id === id);
}

/** The quota bucket a model draws from (some providers share one pool across models). */
export function poolOf(m: ModelDef) {
  return m.pool ?? m.id;
}

/** Replace {ENV_NAME} placeholders with values from the environment. */
export function fillEnv(template: string) {
  loadLocalKeys();
  return template.replace(/\{([A-Z0-9_]+)\}/g, (_, name) => process.env[name] ?? "");
}

export function providerKey(p: ProviderDef) {
  loadLocalKeys();
  return process.env[p.keyEnv]?.trim() || "";
}

/** A provider is usable only when its key (and any extra settings it needs) are present. */
export function isConfigured(p: ProviderDef) {
  loadLocalKeys();
  if (!providerKey(p)) return false;
  return (p.needsEnv ?? []).every((n) => !!process.env[n]?.trim());
}

export function baseUrlOf(p: ProviderDef) {
  return fillEnv(p.baseUrl).replace(/\/$/, "");
}
