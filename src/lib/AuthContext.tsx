import React, { createContext, useContext, useState, ReactNode } from 'react';

interface AuthContextType {
    token: string | null;
    isAuthenticated: boolean;
    email: string | null;
    login: (token: string) => void;
    logout: () => void;
}

/** Décode le payload d'un JWT sans vérification de signature (côté client). */
function parseJwtPayload(token: string): Record<string, unknown> | null {
    try {
        const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
        return JSON.parse(atob(base64));
    } catch {
        return null;
    }
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
    const [token, setToken] = useState<string | null>(localStorage.getItem('auth_token'));

    const email: string | null = token
        ? ((parseJwtPayload(token)?.email as string) ?? null)
        : null;

    const login = (newToken: string) => {
        setToken(newToken);
        localStorage.setItem('auth_token', newToken);
    };

    const logout = () => {
        setToken(null);
        localStorage.removeItem('auth_token');
    };

    const isAuthenticated = !!token;

    return (
        <AuthContext.Provider value={{ token, isAuthenticated, email, login, logout }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
}
