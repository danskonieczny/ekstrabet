import type { Session, User } from "../types";
import { api, ApiError } from "../lib/api";

let cached: Session | null = null;

export const authService = {
    async login(username: string, password: string): Promise<{ session: Session | null; error: string | null }> {
        try {
            const { user } = await api<{ user: User }>("/api/auth/login", {
                method: "POST",
                body: JSON.stringify({ username: username.trim(), password }),
            });
            cached = { user };
            return { session: cached, error: null };
        } catch (e) {
            const error = e instanceof ApiError ? e.message : "Brak połączenia z serwerem";
            return { session: null, error };
        }
    },

    async logout(): Promise<void> {
        cached = null;
        try {
            await api("/api/auth/logout", { method: "POST" });
        } catch {
            // wylogowanie lokalne i tak się wykonało
        }
    },

    async restoreSession(): Promise<Session | null> {
        try {
            const { user } = await api<{ user: User }>("/api/auth/me");
            cached = { user };
        } catch {
            cached = null;
        }
        return cached;
    },

    getSession(): Session | null {
        return cached;
    },
};