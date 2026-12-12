export interface DataSource {
    pgee: string;
    m2e: string;
    lastUpdated: string;
    isStatic: boolean;
}

// Docelowa funkcja do nadpisania gdy backend będzie gotowy
export const fetchMatches = async () => {
    const res = await fetch("/api/matches");
    if (!res.ok) throw new Error("Nie udało się pobrać meczów");
    return res.json();
};
