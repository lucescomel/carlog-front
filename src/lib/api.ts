const BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

type Json = any;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${BASE}${path}`, {
        headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
        ...init,
    });
    if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status} ${res.statusText} - ${text}`);
    }
    return (await res.json()) as T;
}

// Collections Hydra -> tableau simple
export function unwrapHydra<T>(x: Json): T[] {
    if (x && Array.isArray(x['hydra:member'])) return x['hydra:member'] as T[];
    if (Array.isArray(x)) return x as T[];
    return [];
}

export const api = {
    get: <T>(p: string) => request<T>(p),
    
    post: <T>(p: string, body: any) =>
        request<T>(p, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        }),
    
    put: <T>(p: string, body: any) =>
        request<T>(p, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        }),
    
    // 👇 IMPORTANT : header spécifique pour PATCH
    patch: <T>(p: string, body: any) =>
        request<T>(p, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/merge-patch+json' },
            body: JSON.stringify(body),
        }),
    
    delete: (p: string) => request<void>(p, { method: 'DELETE' }),
};