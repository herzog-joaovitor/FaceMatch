import { vi } from "vitest";
import type { DetectedFace, Person, PersonSummary } from "./api";

// A stand-in for the API, for tests.

export const summary = (id: number, name = `Person ${id}`): PersonSummary => ({
  id,
  name,
  nickname: null,
  status: null,
  faction: null,
  photo: `/api/persons/${id}/photo`,
});

export const person = (id: number, name?: string): Person => ({
  ...summary(id, name),
  crimes: "Roubo",
  role: null,
  area: null,
  birth_date: null,
  birthplace: null,
  history: null,
  source_url: `https://list.example/${id}`,
  indexed: true,
});

export function face(name: string | null, x = 0): DetectedFace {
  const candidate = { person: summary(1, name ?? "Nobody close"), distance: name ? 0.12 : 0.6 };
  return {
    box: { x, y: 0, w: 10, h: 10 },
    match: name ? candidate : null,
    candidates: [candidate],
  };
}

export const found = (...faces: DetectedFace[]) => ({ faces, model: "m", threshold: 0.2 });

export const page = (items: PersonSummary[], total = items.length) => ({
  items,
  total,
  limit: 24,
  offset: 0,
});

type Answer = unknown | Response | Promise<unknown>;

/** Answers requests whose URL contains a key of `routes`, first match first. */
export function stubApi(routes: Record<string, (url: string, init?: RequestInit) => Answer>) {
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const route = Object.keys(routes).find((key) => url.includes(key));
    if (route === undefined) throw new TypeError(`Nothing answers ${url}`);
    const aborted = new Promise<never>((_, reject) =>
      init?.signal?.addEventListener("abort", () => reject(new DOMException("", "AbortError"))),
    );
    const answer = await Promise.race([routes[route](url, init), aborted]);
    return answer instanceof Response ? answer : Response.json(answer);
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

/** A promise to answer with later. */
export function later<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}
