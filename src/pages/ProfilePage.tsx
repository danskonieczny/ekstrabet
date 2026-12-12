import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { api } from "../lib/api";
import type { User } from "../types";

interface ProfilePageProps {
    currentUser: User;
}

type HistoryItem = {
    matchId: string;
    date: string;
    league: string;
    homeTeam: string;
    awayTeam: string;
    predictedHome: number;
    predictedAway: number;
    isNitro: boolean;
    isFinished: boolean;
    homeScore: number | null;
    awayScore: number | null;
    points: number | null;
};

type Profile = { totalPoints: number; rank: number; betsCount: number; history: HistoryItem[] };

const inputCls =
    "w-full px-4 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-white";

const ProfilePage = ({ currentUser }: ProfilePageProps) => {
    const [profile, setProfile] = useState<Profile | null>(null);
    const [error, setError] = useState("");

    const [currentPassword, setCurrentPassword] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [repeatPassword, setRepeatPassword] = useState("");
    const [pwError, setPwError] = useState("");
    const [pwDone, setPwDone] = useState(false);
    const [pwBusy, setPwBusy] = useState(false);

    useEffect(() => {
        api<Profile>("/api/profile")
            .then(setProfile)
            .catch((e) => setError(e instanceof Error ? e.message : "Nie udało się pobrać profilu"));
    }, []);

    const changePassword = async (e: FormEvent) => {
        e.preventDefault();
        setPwError("");
        if (newPassword.length < 8) return setPwError("Nowe hasło musi mieć min. 8 znaków");
        if (newPassword !== repeatPassword) return setPwError("Hasła nie są takie same");

        setPwBusy(true);
        try {
            await api("/api/auth/change-password", {
                method: "POST",
                body: JSON.stringify({ currentPassword, newPassword }),
            });
            setPwDone(true);
            setTimeout(() => window.location.reload(), 1500);
        } catch (err) {
            setPwError(err instanceof Error ? err.message : "Nie udało się zmienić hasła");
        } finally {
            setPwBusy(false);
        }
    };

    const rank = profile ? `#${profile.rank}` : "–";

    return (
        <>
            <div className="flex items-center gap-5 mb-10">
                <div className="w-16 h-16 rounded-full bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center text-2xl font-bold text-zinc-900 dark:text-white">
                    {currentUser.username.charAt(0).toUpperCase()}
                </div>
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-white">{currentUser.username}</h1>
                    <p className="text-zinc-500 dark:text-zinc-400 text-sm">Miejsce w rankingu: {rank}</p>
                </div>
            </div>

            {error && <div className="mb-6 rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-500">{error}</div>}

            <div className="grid grid-cols-3 gap-4 mb-10">
                {[
                    { label: "Punkty", value: profile?.totalPoints ?? "–" },
                    { label: "Typowań", value: profile?.betsCount ?? "–" },
                    { label: "Ranking", value: rank },
                ].map((stat) => (
                    <div
                        key={stat.label}
                        className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 text-center"
                    >
                        <p className="text-2xl font-bold text-zinc-900 dark:text-white">{stat.value}</p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 uppercase tracking-widest">{stat.label}</p>
                    </div>
                ))}
            </div>

            <div className="mb-10">
                <h2 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-widest mb-4">Historia typowań</h2>
                <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden">
                    {profile && profile.history.length === 0 && (
                        <p className="text-zinc-400 dark:text-zinc-500 text-sm text-center py-8">Brak typowań</p>
                    )}
                    {profile?.history.map((item, index) => {
                        const isLast = index === profile.history.length - 1;
                        return (
                            <div
                                key={item.matchId}
                                className={`flex items-center justify-between px-5 py-4 hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors ${
                                    !isLast ? "border-b border-zinc-100 dark:border-zinc-800" : ""
                                }`}
                            >
                                <div>
                                    <p className="text-sm font-medium text-zinc-900 dark:text-white flex items-center gap-1.5">
                                        {item.isNitro && <span className="text-yellow-500">⚡</span>}
                                        {item.homeTeam} vs {item.awayTeam}
                                    </p>
                                    <p className="text-xs text-zinc-500 mt-0.5">{item.league}</p>
                                </div>
                                <div className="text-right">
                                    <p className="text-sm font-bold text-zinc-900 dark:text-white">
                                        {item.predictedHome} – {item.predictedAway}
                                    </p>
                                    {item.isFinished && item.points != null ? (
                                        <>
                                            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                                                Wynik: {item.homeScore} – {item.awayScore}
                                            </p>
                                            <p className="text-xs font-semibold mt-0.5 flex items-center justify-end gap-1">
                                                {item.isNitro && <span className="text-yellow-500">⚡</span>}
                                                <span className="text-green-600 dark:text-green-400">+{item.points} pkt</span>
                                                {item.isNitro && <span className="text-yellow-500 text-xs">(×2)</span>}
                                            </p>
                                        </>
                                    ) : (
                                        <p className="text-xs text-zinc-400 dark:text-zinc-500 mt-0.5">Oczekuje</p>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>

            <div>
                <h2 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-widest mb-4">Zmiana hasła</h2>
                <form
                    onSubmit={changePassword}
                    className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-3 max-w-md"
                >
                    <input
                        type="password"
                        placeholder="Obecne hasło"
                        autoComplete="current-password"
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        className={inputCls}
                    />
                    <input
                        type="password"
                        placeholder="Nowe hasło (min. 8 znaków)"
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className={inputCls}
                    />
                    <input
                        type="password"
                        placeholder="Powtórz nowe hasło"
                        autoComplete="new-password"
                        value={repeatPassword}
                        onChange={(e) => setRepeatPassword(e.target.value)}
                        className={inputCls}
                    />
                    {pwError && <p className="text-sm text-red-500">{pwError}</p>}
                    {pwDone && <p className="text-sm text-green-600 dark:text-green-400">Hasło zmienione. Zaloguj się ponownie…</p>}
                    <button
                        type="submit"
                        disabled={pwBusy || pwDone || !currentPassword || !newPassword || !repeatPassword}
                        className="px-5 py-2 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-black text-sm font-semibold hover:bg-zinc-700 dark:hover:bg-zinc-200 disabled:opacity-40 active:scale-95 transition-all"
                    >
                        Zmień hasło
                    </button>
                </form>
            </div>
        </>
    );
};

export default ProfilePage;