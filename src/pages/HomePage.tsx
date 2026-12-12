import { useState, useEffect } from "react";
import MatchList from "../components/MatchList";
import BetModal from "../components/BetModal";
import LeagueTabs from "../components/LeagueTabs";
import RankingTable from "../components/RankingTable";
import { fetchMatches } from "../data/dataSource";
import { api } from "../lib/api";
import type { Match, League, User, Bet } from "../types";
import { canUseNitro } from "../utils/nitro";


interface HomePageProps {
    currentUser: User;
}


type BetMap = Record<string, { home: number; away: number; isNitro: boolean }>;
type ApiBet = { matchId: string; predictedHome: number; predictedAway: number; isNitro: boolean };


export default function HomePage({ currentUser }: HomePageProps) {
    const userId = currentUser.id;
    const [matches, setMatches] = useState<Match[]>([]);
    const [bets, setBets] = useState<BetMap>({});
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [selectedMatch, setSelectedMatch] = useState<Match | null>(null);
    const [activeLeague, setActiveLeague] = useState<League | "Wszystkie">("Wszystkie");


    useEffect(() => {
        Promise.all([fetchMatches(), api<ApiBet[]>("/api/bets/me")])
            .then(([m, b]) => {
                setMatches(m);
                setBets(
                    Object.fromEntries(
                        b.map((x) => [x.matchId, { home: x.predictedHome, away: x.predictedAway, isNitro: x.isNitro }]),
                    ),
                );
            })
            .catch((e) => setError(e instanceof Error ? e.message : "Nie udało się pobrać danych"))
            .finally(() => setLoading(false));
    }, []);


    const handleBet = (matchId: string) => {
        const match = matches.find((m) => m.id === matchId);
        if (match) setSelectedMatch(match);
    };


    const handleClearBet = async (matchId: string) => {
        const previous = bets;
        setBets((prev) => {
            const next = { ...prev };
            delete next[matchId];
            return next;
        });
        try {
            await api(`/api/bets/${matchId}`, { method: "DELETE" });
            setError("");
        } catch (e) {
            setBets(previous);
            setError(e instanceof Error ? e.message : "Nie udało się usunąć typu");
        }
    };


    const handleConfirm = async (matchId: string, homeScore: number, awayScore: number, isNitro: boolean) => {
        const previous = bets;
        setBets((prev) => ({ ...prev, [matchId]: { home: homeScore, away: awayScore, isNitro } }));
        try {
            await api(`/api/bets/${matchId}`, {
                method: "PUT",
                body: JSON.stringify({ home: homeScore, away: awayScore, isNitro }),
            });
            setError("");
        } catch (e) {
            setBets(previous);
            setError(e instanceof Error ? e.message : "Nie udało się zapisać typu");
        }
    };


    const filteredMatches = activeLeague === "Wszystkie" ? matches : matches.filter((m) => m.league === activeLeague);


    const upcomingRounds = filteredMatches.filter((m) => !m.isFinished).map((m) => m.round);
    const nextRound = upcomingRounds.length > 0 ? Math.min(...upcomingRounds) : 0;


    const visibleMatches = filteredMatches
        .filter((m) => m.isFinished || m.round <= nextRound + 1)
        .sort((a, b) => {
            const dateDiff = new Date(a.date).getTime() - new Date(b.date).getTime();
            if (dateDiff !== 0) return dateDiff;
            if (a.league === b.league) return 0;
            if (a.league === "PGE Ekstraliga") return -1;
            return 1;
        });


    // NOWE: mecze bez ustalonych drużyn nie wchodzą do licznika typowań
    const totalUpcoming = matches.filter((m) => !m.isFinished && m.teamsKnown !== false).length;
    const betsCount = Object.keys(bets).length;


    const betsForNitroCheck: Bet[] = Object.entries(bets).map(([matchId, bet], i) => ({
        id: i + 1,
        matchId,
        userId,
        predictedHome: bet.home,
        predictedAway: bet.away,
        isNitro: bet.isNitro,
    }));


    if (loading) {
        return <div className="text-center py-16 text-zinc-400 dark:text-zinc-500 text-sm">Ładowanie…</div>;
    }


    return (
        <>
            <div className="mb-6">
                <h1 className="text-2xl font-bold tracking-tight mb-1 text-zinc-900 dark:text-white">Typowania</h1>
                <p className="text-zinc-500 dark:text-zinc-400 text-sm">
                    Oddanych typowań: <span className="text-zinc-900 dark:text-white font-medium">{betsCount}</span> / {totalUpcoming}
                </p>
            </div>


            {error && (
                <div className="mb-4 rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-500">{error}</div>
            )}


            <LeagueTabs activeLeague={activeLeague} onChange={setActiveLeague} />


            {nextRound > 0 && (
                <div className="mb-6 flex items-center gap-2">
                    <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 uppercase tracking-widest">
                        Najbliższa runda:
                    </span>
                    <span className="text-xs font-semibold text-zinc-900 dark:text-white bg-zinc-100 dark:bg-zinc-800 px-2.5 py-1 rounded-full">
                        Runda {nextRound}
                    </span>
                </div>
            )}


            <div className="flex flex-col lg:flex-row gap-8">
                <div className="flex-1">
                    {visibleMatches.length === 0 ? (
                        <div className="text-center py-16 text-zinc-400 dark:text-zinc-500 text-sm">Brak meczów do wyświetlenia</div>
                    ) : (
                        <MatchList matches={visibleMatches} onBet={handleBet} onClearBet={handleClearBet} bets={bets} />
                    )}
                </div>


                <div className="lg:w-72 shrink-0">
                    <RankingTable />
                </div>
            </div>


            {selectedMatch && (
                <BetModal
                    match={selectedMatch}
                    userId={userId}
                    canUseNitro={canUseNitro(userId, selectedMatch, betsForNitroCheck, matches)}
                    existingIsNitro={bets[selectedMatch.id]?.isNitro ?? false}
                    onClose={() => setSelectedMatch(null)}
                    onConfirm={handleConfirm}
                />
            )}
        </>
    );
}