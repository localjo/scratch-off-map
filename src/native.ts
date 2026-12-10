// Bridge to the Swift module in modules/scratch-map-native.
// In Expo Go the module is missing, so everything falls back to memory and the
// screens can still be worked on.

import { NativeModule, requireOptionalNativeModule } from "expo";

import config from "../config.json";

export type Product = { id: string; displayName: string; displayPrice: string };
export type PurchaseResult = "purchased" | "cancelled" | "pending";

/** Times are milliseconds since 1970. 0 = never. */
export type Status = {
  /** The widget works until this time: the end of the trial, or the far future once unlocked. */
  entitledUntil: number;
  /** The one-time purchase has been made. */
  owned: boolean;
  /** 0 until the free trial has been started. */
  trialEndsAt: number;
  trialDays: number;
  unlockId: string;
  trialId: string;
};

type Events = {
  onVisitedChange(event: { visited: string[] }): void;
  onEntitlementChange(event: { status: string }): void;
};

declare class ScratchMapNativeModule extends NativeModule<Events> {
  getVisited(): string[];
  setVisited(code: string, visited: boolean): void;
  getStatus(): string;
  refreshStatus(): Promise<string>;
  getProducts(ids: string[]): Promise<string>;
  purchase(id: string): Promise<PurchaseResult>;
  restore(): Promise<string>;
  debugUnlock(hours: number): void;
}

const native = requireOptionalNativeModule<ScratchMapNativeModule>("ScratchMapNative");

export const isNativeAvailable = native != null;

const memory = new Set<string>();
let memoryStatus: Status = {
  entitledUntil: 0,
  owned: false,
  trialEndsAt: 0,
  trialDays: config.trialDays,
  unlockId: `${config.bundleId}.unlock`,
  trialId: `${config.bundleId}.trial`,
};
const memoryListeners = new Set<(status: Status) => void>();

export function getVisited(): string[] {
  return native ? native.getVisited() : [...memory];
}

export function setVisited(code: string, visited: boolean): void {
  if (native) return native.setVisited(code, visited);
  if (visited) memory.add(code);
  else memory.delete(code);
}

export function getStatus(): Status {
  return native ? JSON.parse(native.getStatus()) : memoryStatus;
}

export async function refreshStatus(): Promise<Status> {
  return native ? JSON.parse(await native.refreshStatus()) : memoryStatus;
}

export async function getProducts(ids: string[]): Promise<Product[]> {
  if (!native) return [];
  const products: Product[] = JSON.parse(await native.getProducts(ids));
  return products;
}

export async function purchase(id: string): Promise<PurchaseResult> {
  if (!native) throw new Error("Purchases need a development or App Store build.");
  return native.purchase(id);
}

export async function restore(): Promise<Status> {
  if (!native) throw new Error("Purchases need a development or App Store build.");
  return JSON.parse(await native.restore());
}

/** Development builds only. */
export function debugUnlock(hours: number): void {
  if (native) return native.debugUnlock(hours);
  memoryStatus = { ...memoryStatus, entitledUntil: hours > 0 ? Date.now() + hours * 3600_000 : 0 };
  memoryListeners.forEach((listener) => listener(memoryStatus));
}

export function onVisitedChange(listener: (visited: string[]) => void): () => void {
  if (!native) return () => {};
  const subscription = native.addListener("onVisitedChange", (event) => listener(event.visited));
  return () => subscription.remove();
}

export function onStatusChange(listener: (status: Status) => void): () => void {
  if (!native) {
    memoryListeners.add(listener);
    return () => memoryListeners.delete(listener);
  }
  const subscription = native.addListener("onEntitlementChange", (event) => listener(JSON.parse(event.status)));
  return () => subscription.remove();
}
