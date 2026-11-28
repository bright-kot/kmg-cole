// Browser offline layer: read cache (IndexedDB) + outbox of idempotent writes replayed when online.
import { createStore, get, set } from "idb-keyval";
import { supabase } from "@/integrations/supabase/client";
import { enqueueOp, flushOps, isNetworkError, type OutboxOp, type SendResult } from "./outbox-core";

let cacheStore: ReturnType<typeof createStore> | null = null;
let queueStore: ReturnType<typeof createStore> | null = null;
function stores() {
  if (!cacheStore) cacheStore = createStore("kmg-cache", "data");
  if (!queueStore) queueStore = createStore("kmg-outbox", "ops");
  return { cacheStore, queueStore: queueStore! };
}

/** Runs fn online and caches the result; when the network fails, returns the last cached result. */
export async function cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  try {
    const data = await fn();
    void set(key, data, stores().cacheStore).catch(() => {});
    return data;
  } catch (e) {
    const old = (await get(key, stores().cacheStore).catch(() => undefined)) as T | undefined;
    if (old !== undefined) return old;
    throw e;
  }
}

/** Throws on Supabase error so cached() can fall back. */
export async function q<T>(p: PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return (data ?? ([] as unknown)) as T;
}

type Listener = (s: SyncState) => void;
export interface SyncState {
  pending: OutboxOp[];
  syncing: boolean;
  lastError: string | null;
  online: boolean;
}
let state: SyncState = { pending: [], syncing: false, lastError: null, online: true };
const listeners = new Set<Listener>();
const sentListeners = new Set<(ops: OutboxOp[]) => void>();
function emit(patch: Partial<SyncState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l(state));
}
export function subscribeSync(l: Listener) {
  listeners.add(l);
  l(state);
  return () => {
    listeners.delete(l);
  };
}
export function onSynced(l: (ops: OutboxOp[]) => void) {
  sentListeners.add(l);
  return () => {
    sentListeners.delete(l);
  };
}

async function readQueue(): Promise<OutboxOp[]> {
  return ((await get("ops", stores().queueStore)) as OutboxOp[] | undefined) ?? [];
}
async function writeQueue(ops: OutboxOp[]) {
  await set("ops", ops, stores().queueStore);
  emit({ pending: ops });
}

export async function enqueue(op: Omit<OutboxOp, "createdAt">) {
  const ops = enqueueOp(await readQueue(), { ...op, createdAt: Date.now() });
  await writeQueue(ops);
  void flush();
}

async function send(op: OutboxOp): Promise<SendResult> {
  if (typeof navigator !== "undefined" && !navigator.onLine) return "retry";
  const { error } = await supabase
    .from(op.table)
    .upsert(op.payload as never, { onConflict: op.onConflict, ignoreDuplicates: op.table !== "grades" });
  if (!error) return "ok";
  if (isNetworkError(error.message)) return "retry";
  return { reject: error.message };
}

let flushing = false;
export async function flush() {
  if (flushing) return;
  flushing = true;
  emit({ syncing: true });
  try {
    const ops = await readQueue();
    if (ops.length === 0) return;
    const res = await flushOps(ops, send);
    // Keep ops queued meanwhile (enqueue during flush): merge remaining with anything new.
    const latest = await readQueue();
    const handled = new Set([...res.sent, ...res.rejected.map((r) => r.op)].map((o) => `${o.id}:${o.createdAt}`));
    await writeQueue(latest.filter((o) => !handled.has(`${o.id}:${o.createdAt}`)));
    emit({ lastError: res.rejected[0] ? `${res.rejected[0].op.label} : ${res.rejected[0].reason}` : null });
    if (res.sent.length) sentListeners.forEach((l) => l(res.sent));
  } finally {
    flushing = false;
    emit({ syncing: false });
  }
}

let started = false;
export function startSync() {
  if (started || typeof window === "undefined") return;
  started = true;
  emit({ online: navigator.onLine });
  void readQueue().then((ops) => emit({ pending: ops }));
  window.addEventListener("online", () => {
    emit({ online: true });
    void flush();
  });
  window.addEventListener("offline", () => emit({ online: false }));
  window.setInterval(() => void flush(), 30000);
  void flush();
}
