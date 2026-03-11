const BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

type Json = any;

/**
 * Erreur levée quand le serveur retourne 401.
 * Capturée dans AppContent pour déclencher logout + redirect.
 */
export class UnauthorizedError extends Error {
    constructor() {
        super('Unauthorized');
        this.name = 'UnauthorizedError';
    }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const token = localStorage.getItem('auth_token');
    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(init?.headers as Record<string, string> || {}),
    };
    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
    }

    const res = await fetch(`${BASE}${path}`, {
        headers,
        ...init,
    });

    if (res.status === 401) {
        // Token expiré ou invalide → on nettoie le localStorage
        localStorage.removeItem('auth_token');
        throw new UnauthorizedError();
    }

    if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status} ${res.statusText} - ${text}`);
    }

    // DELETE retourne souvent 204 No Content
    if (res.status === 204) return undefined as unknown as T;

    return (await res.json()) as T;
}

// Collections Hydra → tableau simple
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

    // IMPORTANT : header spécifique pour PATCH (API Platform)
    patch: <T>(p: string, body: any) =>
        request<T>(p, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/merge-patch+json' },
            body: JSON.stringify(body),
        }),

    delete: (p: string) => request<void>(p, { method: 'DELETE' }),
};
