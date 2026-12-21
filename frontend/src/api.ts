// Typed client for the FaceMatch REST API (see backend/src/facematch/models.py).

const BASE = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");

export interface PersonSummary {
  id: number;
  name: string;
  nickname: string | null;
  status: string | null;
  faction: string | null;
  photo: string;
}

export interface Person extends PersonSummary {
  crimes: string | null;
  role: string | null;
  area: string | null;
  birth_date: string | null;
  birthplace: string | null;
  history: string | null;
  source_url: string;
  indexed: boolean;
}

export interface PersonPage {
  items: PersonSummary[];
  total: number;
  limit: number;
  offset: number;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Candidate {
  person: PersonSummary;
  distance: number;
}

export interface DetectedFace {
  box: Box;
  match: Candidate | null;
  candidates: Candidate[];
}

export interface RecognitionResult {
  faces: DetectedFace[];
  model: string;
  threshold: number;
}

export interface Stats {
  persons: number;
  indexed: number;
  model: string;
  threshold: number;
}

export class ApiError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.status = status;
  }
}

/** Absolute URL for an API path, e.g. a person's `photo`. */
export function apiUrl(path: string): string {
  return BASE + path;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(apiUrl(path), init);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError(
      "Couldn't reach the recognition service. It may be waking up: try again in a minute.",
    );
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const detail = typeof body?.detail === "string" ? body.detail : response.statusText;
    throw new ApiError(detail || `Request failed (${response.status})`, response.status);
  }
  return response.json() as Promise<T>;
}

export function getStats(): Promise<Stats> {
  return request("/api/stats");
}

export function listPersons(
  params: { q?: string; limit?: number; offset?: number },
  signal?: AbortSignal,
): Promise<PersonPage> {
  const search = new URLSearchParams();
  if (params.q) search.set("q", params.q);
  if (params.limit) search.set("limit", String(params.limit));
  if (params.offset) search.set("offset", String(params.offset));
  return request(`/api/persons?${search}`, { signal });
}

export function getPerson(id: number, signal?: AbortSignal): Promise<Person> {
  return request(`/api/persons/${id}`, { signal });
}

export function recognize(image: Blob, topK = 3): Promise<RecognitionResult> {
  const form = new FormData();
  form.append("image", image, "image.jpg");
  return request(`/api/recognize?top_k=${topK}`, { method: "POST", body: form });
}
