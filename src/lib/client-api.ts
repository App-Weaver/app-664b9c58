import { hasHubApiBackend } from "@/lib/hub-bridge";
import { playerToken } from "@/lib/stores";

export class RequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  if (!hasHubApiBackend()) throw new RequestError("This needs a connection to the online version.", 0, "offline");
  let res: Response;
  try {
    res = await fetch(path, {
      method: init.method ?? (init.body === undefined ? "GET" : "POST"),
      headers: { "Content-Type": "application/json", "X-Player-Token": playerToken() },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: init.signal,
      cache: "no-store",
    });
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw new RequestError("You appear to be offline. Check your connection and try again.", 0, "offline");
  }
  const data = (await res.json().catch(() => null)) as { error?: string; message?: string } | null;
  if (!res.ok || !data) {
    throw new RequestError(data?.message ?? "Something went wrong. Try again.", res.status, data?.error ?? "error");
  }
  return data as T;
}

export const errorText = (e: unknown) => (e instanceof RequestError ? e.message : "Something went wrong. Try again.");
