import { useEffect, useState } from "react";
import { api } from "../../lib/api";


type Season = { id: number; name: string; isActive: boolean };
type Status = "new" | "confirmed" | "time" | "date" | "teams" | "same" | "finished";
type Item = {
    round: number;
    home: string;
    away: string;
    label: string | null;
    group: string | null;
    date: string;
    timeConfirmed: boolean;
    status: Status;
    previousDate: string | null;
    previousTimeConfirmed: boolean | null;
};
type Result = {
    url: string;
    found: number;
    created: number;
    updated: number;
    changes: { confirmed: number; time: number; date: number; teams: number };
    notInSchedule: string[];
    applied: boolean;
    problems: string[];
    items: Item[];
};


const inputCls =
    "px-4 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-white";
const primaryBtn =
    "px-4 py-2 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-black text-sm font-semibold hover:bg-zinc-700 dark:hover:bg-zinc-200 disabled:opacity-40 active:scale-95 transition-all";
const ghostBtn =
    "px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 text-sm hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors disabled:opacity-40";
const card = "bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl";


const STATUS_LABEL: Record<Status, string> = {
    new: "nowy",
    confirmed: "ogłoszono godzinę",
    time: "zmiana godziny",
    date: "zmiana terminu",
    teams: "ustalono drużyny",
    same: "bez zmian",
    finished: "zakończony",
};

const STATUS_CLS: Record<Status, string> = {
    new: "text-green-600 dark:text-green-400",
    confirmed: "text-blue-500",
    time: "text-amber-500 font-semibold",
    date: "text-amber-500 font-semibold",
    teams: "text-blue-500",
    same: "text-zinc-400",
    finished: "text-zinc-400",
};

const CHANGED: Status[] = ["new", "confirmed", "time", "date", "teams"];

const fmtDate = (iso: string, timeConfirmed: boolean) => {
    const d = new Date(iso);
    const day = d.toLocaleDateString("pl-PL", { weekday: "short", day: "numeric", month: "short" });
    return timeConfirmed ? `${day} · ${d.toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" })}` : `${day} · TBA`;
};


const errMsg = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);


const AdminImportPage = () => {
    const [seasons, setSeasons] = useState<Season[]>([]);
    const [seasonId, setSeasonId] = useState("");
    const [league, setLeague] = useState<"PGEE" | "M2E">("PGEE");
    const [newSeason, setNewSeason] = useState("");
    const [result, setResult] = useState<Result | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [info, setInfo] = useState("");
    const [onlyChanges, setOnlyChanges] = useState(false);


    const loadSeasons = async (selectId?: number) => {
        const list = await api<Season[]>("/api/admin/seasons");
        setSeasons(list);
        if (selectId) setSeasonId(String(selectId));
        else setSeasonId((prev) => prev || (list[0] ? String(list[0].id) : ""));
    };


    useEffect(() => {
        loadSeasons().catch((e) => setError(errMsg(e, "Nie udało się pobrać sezonów")));
    }, []);


    const createSeason = async () => {
        try {
            const s = await api<Season>("/api/admin/seasons", { method: "POST", body: JSON.stringify({ name: newSeason }) });
            setNewSeason("");
            setError("");
            await loadSeasons(s.id);
        } catch (e) {
            setError(errMsg(e, "Nie udało się utworzyć sezonu"));
        }
    };


    const activateSeason = async () => {
        const s = seasons.find((x) => String(x.id) === seasonId);
        if (!s || !confirm(`Ustawić sezon ${s.name} jako aktywny? Wszyscy gracze zobaczą mecze i rankingi tego sezonu.`)) return;
        try {
            await api(`/api/admin/seasons/${s.id}/activate`, { method: "PATCH" });
            setInfo(`Sezon ${s.name} jest teraz aktywny`);
            setError("");
            await loadSeasons(s.id);
        } catch (e) {
            setError(errMsg(e, "Nie udało się aktywować sezonu"));
        }
    };


    const run = async (apply: boolean) => {
        setBusy(true);
        setError("");
        setInfo("");
        try {
            const r = await api<Result>("/api/admin/import/schedule", {
                method: "POST",
                body: JSON.stringify({ seasonId: Number(seasonId), league, apply }),
            });
            setResult(r);
            if (apply) setInfo(`Zapisano: ${r.created} nowych, ${r.updated} zmienionych`);
        } catch (e) {
            if (apply) setResult(null);
            setError(errMsg(e, "Import nie powiódł się"));
        } finally {
            setBusy(false);
        }
    };


    const canApply = !!result && !result.applied && result.problems.length === 0 && result.created + result.updated > 0;
    const selected = seasons.find((s) => String(s.id) === seasonId);
    const visibleItems = result ? result.items.filter((it) => !onlyChanges || CHANGED.includes(it.status)) : [];


    return (
        <>
            <div className="mb-8">
                <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-white mb-1">Import terminarza</h1>
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                    Faza zasadnicza, play-off i baraże ze strony ekstraliga.pl
                </p>
            </div>


            {error && <div className="mb-4 rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-500">{error}</div>}
            {info && <div className="mb-4 rounded-xl bg-green-500/10 px-4 py-3 text-sm text-green-600 dark:text-green-400">{info}</div>}


            <div className={`${card} p-5 mb-6`}>
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-white mb-3">1. Sezon</h2>
                <div className="flex gap-3 flex-wrap items-center">
                    <select value={seasonId} onChange={(e) => setSeasonId(e.target.value)} className={inputCls}>
                        {seasons.map((s) => (
                            <option key={s.id} value={s.id}>
                                {s.name}
                                {s.isActive ? " (aktywny)" : ""}
                            </option>
                        ))}
                    </select>
                    {selected && !selected.isActive && (
                        <button onClick={activateSeason} className={ghostBtn}>
                            Ustaw jako aktywny
                        </button>
                    )}
                    <span className="text-zinc-300 dark:text-zinc-600">|</span>
                    <input placeholder="Nowy sezon, np. 2027" value={newSeason} onChange={(e) => setNewSeason(e.target.value)} className={inputCls} />
                    <button onClick={createSeason} disabled={newSeason.trim().length < 2} className={ghostBtn}>
                        Utwórz sezon
                    </button>
                </div>
            </div>


            <div className={`${card} p-5 mb-6`}>
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-white mb-3">2. Liga</h2>
                <div className="flex gap-3 flex-wrap items-center">
                    <select value={league} onChange={(e) => { setLeague(e.target.value as "PGEE" | "M2E"); setResult(null); }} className={inputCls}>
                        <option value="PGEE">PGE Ekstraliga</option>
                        <option value="M2E">2 Ekstraliga</option>
                    </select>
                    <button onClick={() => run(false)} disabled={busy || !seasonId} className={primaryBtn}>
                        {busy ? "Pobieranie…" : "Podgląd"}
                    </button>
                </div>
            </div>


            {result && (
                <div className={`${card} overflow-hidden mb-6`}>
                    <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800">
                        <p className="text-sm text-zinc-700 dark:text-zinc-300">
                            Znaleziono <b>{result.found}</b> meczów · nowych: <b>{result.created}</b> · ogłoszonych godzin:{" "}
                            <b>{result.changes.confirmed}</b> · zmian godziny: <b>{result.changes.time}</b> · zmian terminu:{" "}
                            <b>{result.changes.date}</b> · ustalonych drużyn: <b>{result.changes.teams}</b>
                        </p>
                        {result.notInSchedule.length > 0 && (
                            <p className="mt-2 text-sm text-amber-500">
                                W bazie, ale nie w terminarzu ({result.notInSchedule.length}): {result.notInSchedule.join(", ")}
                            </p>
                        )}
                        {result.problems.length > 0 && (
                            <ul className="mt-3 space-y-1 text-sm text-red-500">
                                {result.problems.map((p) => (
                                    <li key={p}>• {p}</li>
                                ))}
                            </ul>
                        )}
                        <label className="mt-3 flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-300 cursor-pointer w-fit">
                            <input type="checkbox" checked={onlyChanges} onChange={(e) => setOnlyChanges(e.target.checked)} />
                            Pokaż tylko nowe i zmienione
                        </label>
                    </div>


                    <div className="max-h-96 overflow-y-auto">
                        <table className="w-full text-sm">
                            <thead className="text-xs uppercase tracking-widest text-zinc-400">
                                <tr>
                                    <th className="text-left px-5 py-2">R</th>
                                    <th className="text-left px-2 py-2">Mecz</th>
                                    <th className="text-left px-2 py-2">Termin</th>
                                    <th className="text-right px-5 py-2">Status</th>
                                </tr>
                            </thead>
                            <tbody>
                                {visibleItems.map((it, i) => (
                                    <tr key={i} className="border-t border-zinc-100 dark:border-zinc-800/50 text-zinc-900 dark:text-white">
                                        <td className="px-5 py-2">{it.round}</td>
                                        <td className="px-2 py-2 font-medium">
                                            {it.label ?? `${it.home} – ${it.away}`}
                                            {it.group && <p className="text-xs font-normal text-zinc-400 mt-0.5">{it.group}</p>}
                                        </td>
                                        <td className="px-2 py-2 text-zinc-500 dark:text-zinc-400">
                                            {it.previousDate && ["confirmed", "time", "date"].includes(it.status) && (
                                                <span className="line-through mr-2 text-zinc-400">
                                                    {fmtDate(it.previousDate, it.previousTimeConfirmed ?? false)}
                                                </span>
                                            )}
                                            {fmtDate(it.date, it.timeConfirmed)}
                                        </td>
                                        <td className={`px-5 py-2 text-right text-xs ${STATUS_CLS[it.status]}`}>{STATUS_LABEL[it.status]}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>


                    <div className="px-5 py-4 border-t border-zinc-200 dark:border-zinc-800">
                        <button onClick={() => run(true)} disabled={busy || !canApply} className={primaryBtn}>
                            Zapisz w bazie
                        </button>
                    </div>
                </div>
            )}
        </>
    );
};


export default AdminImportPage;