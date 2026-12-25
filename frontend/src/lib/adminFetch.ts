/**
 * Thin fetch wrapper for /api/admin/* proxy routes.
 * Automatically sets Content-Type and forwards admin-token when provided.
 */

interface ValidationIssue { loc: (string | number)[]; msg: string }

/** message ist der Statuscode, detail die lesbare Begründung des Backends. */
export class AdminError extends Error {
  detail: string;

  constructor(status: number, body: { detail?: string | ValidationIssue[] } | null) {
    super(String(status));
    const detail = body?.detail;
    this.detail = Array.isArray(detail)
      ? detail.map((d) => `${d.loc.slice(1).join(".")}: ${d.msg}`).join("\n")
      : detail ?? String(status);
  }
}

export async function adminGet<T>(path: string): Promise<T> {
  const cleanPath = path.replace(/^\/?(admin\/)?/, "");
  const res = await fetch(`/api/admin/${cleanPath}`);
  if (!res.ok) throw new Error(String(res.status));
  return res.json() as Promise<T>;
}

export async function adminMutate<T>(
  path: string,
  method: "POST" | "PATCH" | "DELETE" | "PUT",
  options: { body?: unknown; adminToken?: string } = {}
): Promise<T | undefined> {
  const cleanPath = path.replace(/^\/?(admin\/)?/, "");
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "x-studynexus-client": "true", // CSRF protection required by middleware
  };
  if (options.adminToken) headers["x-admin-token"] = options.adminToken;

  const res = await fetch(`/api/admin/${cleanPath}`, {
    method,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (res.status === 204) return undefined;
  if (!res.ok) throw new AdminError(res.status, await res.json().catch(() => null));
  return res.json() as Promise<T>;
}
