export class ApiError extends Error {
    constructor(public status: number, message: string) {
        super(message);
    }
}

export async function api<T>(url: string, options: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = {};
    if (options.body) headers["Content-Type"] = "application/json";

    const res = await fetch(url, { ...options, headers: { ...headers, ...(options.headers as object) } });
    if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new ApiError(res.status, body.error ?? "Błąd serwera");
    }
    return res.json() as Promise<T>;
}