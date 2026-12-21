import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Who is this request for?
 *
 * Local (default): one session, "local", backed by data/messmate.db.
 * Hosted (public link): every visitor gets their own session, chosen by an httpOnly cookie set in
 * src/proxy.ts. Everything mutable (database, mock cart, MCP client) lives in the session's bag, so
 * two people can never see or change each other's demo.
 */
export const SESSION_COOKIE = "mm_sid";
export const LOCAL_SESSION = "local";
const MAX_SESSIONS = 300;
const SID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Render sets RENDER=true itself, so the public build is locked down even if MESSMATE_HOSTED is forgotten. */
export function isHosted(): boolean {
  return process.env.MESSMATE_HOSTED === "true" || process.env.RENDER === "true";
}
export function isValidSessionId(id: string | undefined | null): id is string {
  return typeof id === "string" && SID_RE.test(id);
}

interface Slot { value: unknown; dispose?: () => void }
type Bag = Map<string, Slot>;
const g = globalThis as unknown as { __mmAls?: AsyncLocalStorage<string>; __mmSessions?: Map<string, Bag> };
const als = (g.__mmAls ??= new AsyncLocalStorage<string>());
const sessions = (g.__mmSessions ??= new Map<string, Bag>());

export function runInSession<T>(id: string, fn: () => T): T {
  return als.run(id, fn);
}

export function currentSessionId(): string {
  const id = als.getStore();
  if (id) return id;
  // Fail closed: a hosted request that skipped withSession() must not land in shared state.
  if (isHosted()) throw new Error("No visitor session for this request");
  return LOCAL_SESSION;
}

function bagFor(id: string): Bag {
  const bag = sessions.get(id) ?? new Map<string, Slot>();
  // Re-insert so Map order is least-recently-used first.
  sessions.delete(id);
  sessions.set(id, bag);
  while (sessions.size > MAX_SESSIONS) {
    const oldest = sessions.keys().next().value as string;
    for (const s of sessions.get(oldest)!.values()) s.dispose?.();
    sessions.delete(oldest);
  }
  return bag;
}

/** Get (or create) a value that belongs to the current visitor. */
export function sessionValue<T>(key: string, init: () => T, dispose?: (v: T) => void): T {
  const bag = bagFor(currentSessionId());
  const hit = bag.get(key);
  if (hit) return hit.value as T;
  const value = init();
  bag.set(key, { value, dispose: dispose ? () => dispose(value) : undefined });
  return value;
}
