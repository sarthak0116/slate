/** An API failure: the API's own `{"error":{"code","message"}}`, or status 0 when it was never reached. */
export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export async function apiFetch<T>(path: string, token: string, init: RequestInit = {}): Promise<T> {
  return (await apiResponse(path, token, init).then((res) => res.json())) as T;
}

/** A plain-text answer, such as an approved draft's export. */
export async function apiText(path: string, token: string): Promise<string> {
  return apiResponse(path, token).then((res) => res.text());
}

/** Sound, such as a question read aloud. */
export async function apiBlob(path: string, token: string, init: RequestInit = {}): Promise<Blob> {
  return apiResponse(path, token, init).then((res) => res.blob());
}

export async function apiDelete(path: string, token: string): Promise<void> {
  await apiResponse(path, token, { method: "DELETE" });
}

async function apiResponse(path: string, token: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);

  let res: Response;
  try {
    res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"}${path}`, { ...init, headers });
  } catch {
    throw new ApiError(0, "network", "Slate can't reach its server right now.");
  }

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const error = body?.error;
    throw new ApiError(res.status, error?.code ?? "http_error", error?.message ?? `The server answered ${res.status}.`);
  }
  return res;
}
