import { useState, useEffect } from "react";
import { fetchMatches } from "../../data/dataSource";
import { api } from "../../lib/api";
import type { Match, League } from "../../types";
import { Pencil, Trash2, Plus, Trophy } from "lucide-react";


type TeamOption = { id: number; shortName: string; name: string; league: League };


const emptyForm = {
    homeTeamId: "",
    awayTeamId: "",
    date: "",
    time: "",
    timeConfirmed: true, // NOWE
    league: "PGE Ekstraliga" as League,
    round: 1,
    homeScore: "",
    awayScore: "",
    isFinished: false,
};


type MatchForm = typeof emptyForm;


// ── Formularz ─────────────────────────────────────────────
const MatchFormComponent = ({
    form,
    teams,
    onChange,
    onSave,
    onCancel,
    saveLabel,
    allowNoTeams = false, // NOWE: mecze fazy finałowej mogą nie mieć drużyn
}: {
    form: MatchForm;
    teams: TeamOption[];
    onChange: (f: MatchForm) => void;
    onSave: () => void;
    onCancel: () => void;
    saveLabel: string;
    allowNoTeams?: boolean;
}) => {
    const availableTeams = teams.filter((t) => t.league === form.league).sort((a, b) => a.name.localeCompare(b.name, "pl"));
    const isValid =
        form.date &&
        ((form.homeTeamId && form.awayTeamId && form.homeTeamId !== form.awayTeamId) ||
            (allowNoTeams && !form.homeTeamId && !form.awayTeamId));

    return (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 mb-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {/* Liga */}
                <div>
                    <label className="block text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5 uppercase tracking-widest">
                        Liga
                    </label>
                    <select
                        value={form.league}
                        onChange={(e) => onChange({ ...form, league: e.target.value as League, homeTeamId: "", awayTeamId: "" })}
                        className="w-full px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-white"
                    >
                        <option value="PGE Ekstraliga">PGE Ekstraliga</option>
                        <option value="2 Ekstraliga">2 Ekstraliga</option>
                    </select>
                </div>

                {/* Runda */}
                <div>
                    <label className="block text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5 uppercase tracking-widest">
                        Runda
                    </label>
                    <input
                        type="number"
                        min={1}
                        value={form.round}
                        onChange={(e) => onChange({ ...form, round: Number(e.target.value) })}
                        className="w-full px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-white"
                    />
                </div>

                {/* Data */}
                <div>
                    <label className="block text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5 uppercase tracking-widest">
                        Data
                    </label>
                    <input
                        type="date"
                        value={form.date}
                        onChange={(e) => onChange({ ...form, date: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-white"
                    />
                </div>

                {/* Godzina — NOWE: przełącznik TBA */}
                <div>
                    <label className="block text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5 uppercase tracking-widest">
                        Godzina
                    </label>
                    <input
                        type="time"
                        value={form.time}
                        disabled={!form.timeConfirmed}
                        onChange={(e) => onChange({ ...form, time: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-white disabled:opacity-40"
                    />
                    <label className="flex items-center gap-2 mt-2 text-xs text-zinc-500 dark:text-zinc-400 cursor-pointer">
                        <input
                            type="checkbox"
                            checked={!form.timeConfirmed}
                            onChange={(e) => onChange({ ...form, timeConfirmed: !e.target.checked })}
                        />
                        Godzina nieznana (TBA)
                    </label>
                </div>

                {/* Gospodarz */}
                <div>
                    <label className="block text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5 uppercase tracking-widest">
                        Gospodarz
                    </label>
                    <select
                        value={form.homeTeamId}
                        onChange={(e) => onChange({ ...form, homeTeamId: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-white"
                    >
                        <option value="">{allowNoTeams ? "Do ustalenia" : "Wybierz..."}</option>
                        {availableTeams
                            .filter((t) => t.shortName !== form.awayTeamId)
                            .map((t) => (
                                <option key={t.shortName} value={t.shortName}>
                                    {t.name}
                                </option>
                            ))}
                    </select>
                </div>

                {/* Gość */}
                <div>
                    <label className="block text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5 uppercase tracking-widest">
                        Gość
                    </label>
                    <select
                        value={form.awayTeamId}
                        onChange={(e) => onChange({ ...form, awayTeamId: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-white"
                    >
                        <option value="">{allowNoTeams ? "Do ustalenia" : "Wybierz..."}</option>
                        {availableTeams
                            .filter((t) => t.shortName !== form.homeTeamId)
                            .map((t) => (
                                <option key={t.shortName} value={t.shortName}>
                                    {t.name}
                                </option>
                            ))}
                    </select>
                </div>

                {/* Mecz zakończony */}
                <div className="flex items-center gap-3 pt-1">
                    <label className="flex items-center gap-2 cursor-pointer">
                        <div
                            onClick={() => onChange({ ...form, isFinished: !form.isFinished })}
                            className={`w-10 h-5 rounded-full transition-colors relative cursor-pointer ${
                                form.isFinished ? "bg-zinc-900 dark:bg-white" : "bg-zinc-300 dark:bg-zinc-600"
                            }`}
                        >
                            <div
                                className={`absolute top-0.5 w-4 h-4 rounded-full transition-all ${
                                    form.isFinished ? "left-5 bg-white dark:bg-zinc-900" : "left-0.5 bg-white dark:bg-zinc-400"
                                }`}
                            />
                        </div>
                        <span className="text-sm text-zinc-700 dark:text-zinc-300">Mecz zakończony</span>
                    </label>
                </div>

                {/* Wynik */}
                {form.isFinished && (
                    <>
                        <div>
                            <label className="block text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5 uppercase tracking-widest">
                                Wynik gospodarza
                            </label>
                            <input
                                type="number"
                                min={0}
                                max={90}
                                value={form.homeScore}
                                onChange={(e) =>
                                    onChange({ ...form, homeScore: e.target.value, awayScore: String(90 - Number(e.target.value)) })
                                }
                                className="w-full px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-white"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5 uppercase tracking-widest">
                                Wynik gościa
                            </label>
                            <input
                                type="number"
                                value={form.awayScore}
                                readOnly
                                className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700 text-zinc-400 dark:text-zinc-500 text-sm cursor-not-allowed"
                            />
                            <p className="text-xs text-zinc-400 mt-1">Wyliczane automatycznie (90 – wynik gosp.)</p>
                        </div>
                    </>
                )}
            </div>

            <div className="flex gap-3 mt-5 pt-5 border-t border-zinc-100 dark:border-zinc-800">
                <button
                    onClick={onSave}
                    disabled={!isValid}
                    className="px-5 py-2 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-black text-sm font-semibold hover:bg-zinc-700 dark:hover:bg-zinc-200 disabled:opacity-40 active:scale-95 transition-all"
                >
                    {saveLabel}
                </button>
                <button
                    onClick={onCancel}
                    className="px-5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400 text-sm hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
                >
                    Anuluj
                </button>
            </div>
        </div>
    );
};


const AdminMatchesPage = () => {
    const [matches, setMatches] = useState<Match[]>([]);
    const [error, setError] = useState("");


    const [editingId, setEditingId] = useState<string | null>(null);
    const [editForm, setEditForm] = useState<MatchForm>(emptyForm);
    const [showAddForm, setShowAddForm] = useState(false);
    const [newMatch, setNewMatch] = useState<MatchForm>(emptyForm);
    const [filterLeague, setFilterLeague] = useState<League>("PGE Ekstraliga");
    const [teams, setTeams] = useState<TeamOption[]>([]);


    const reload = async () => {
        const [m, t] = await Promise.all([fetchMatches(), api<TeamOption[]>("/api/teams")]);
        setMatches(m);
        setTeams(t);
    };


    useEffect(() => {
        reload().catch(() => setError("Nie udało się pobrać meczów"));
    }, []);


    // ── Pomocnicze ────────────────────────────────────────────
    const toBody = (f: MatchForm) => ({
        homeTeam: f.homeTeamId,
        awayTeam: f.awayTeamId,
        // NOWE: bez godziny zapisujemy placeholder 12:00 + timeConfirmed=false
        date: new Date(`${f.date}T${f.timeConfirmed ? f.time || "18:00" : "12:00"}`).toISOString(),
        timeConfirmed: f.timeConfirmed,
        league: f.league,
        round: Number(f.round),
        isFinished: f.isFinished,
        homeScore: f.isFinished ? Number(f.homeScore) : null,
        awayScore: f.isFinished ? Number(f.awayScore) : null,
    });


    const matchToForm = (match: Match): MatchForm => {
        const d = new Date(match.date);
        const timeConfirmed = match.timeConfirmed !== false; // NOWE
        const teamsKnown = match.teamsKnown !== false; // NOWE
        return {
            homeTeamId: teamsKnown ? match.homeTeam.shortName : "",
            awayTeamId: teamsKnown ? match.awayTeam.shortName : "",
            date: d.toLocaleDateString("sv-SE"),
            time: timeConfirmed ? d.toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" }) : "",
            timeConfirmed,
            league: match.league,
            round: match.round,
            homeScore: match.homeScore?.toString() ?? "",
            awayScore: match.awayScore?.toString() ?? "",
            isFinished: match.isFinished,
        };
    };

    const run = async (fn: () => Promise<unknown>): Promise<boolean> => {
        try {
            await fn();
            await reload();
            setError("");
            return true;
        } catch (e) {
            setError(e instanceof Error ? e.message : "Błąd zapisu");
            return false;
        }
    };


    // ── Akcje ─────────────────────────────────────────────────
    const startEdit = (match: Match) => {
        setEditingId(match.id);
        setEditForm(matchToForm(match));
        setShowAddForm(false);
    };


    const cancelEdit = () => {
        setEditingId(null);
        setEditForm(emptyForm);
    };


    const saveEdit = async () => {
        if (!editingId) return;
        const ok = await run(() =>
            api(`/api/admin/matches/${editingId}`, { method: "PATCH", body: JSON.stringify(toBody(editForm)) }),
        );
        if (ok) cancelEdit();
    };


    const deleteMatch = async (id: string) => {
        if (!confirm("Na pewno usunąć ten mecz? Zostaną też usunięte typy graczy na ten mecz.")) return;
        await run(() => api(`/api/admin/matches/${id}`, { method: "DELETE" }));
    };


    const addMatch = async () => {
        if (!newMatch.homeTeamId || !newMatch.awayTeamId || !newMatch.date) return;
        const ok = await run(() => api("/api/admin/matches", { method: "POST", body: JSON.stringify(toBody(newMatch)) }));
        if (ok) {
            setNewMatch(emptyForm);
            setShowAddForm(false);
        }
    };


    const formatMatchCount = (count: number): string => {
        if (count === 1) return "1 mecz";
        if (count >= 2 && count <= 4) return `${count} mecze`;
        return `${count} meczów`;
    };


    const filteredMatches = matches.filter((m) => m.league === filterLeague);
    const sortedMatches = [...filteredMatches].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());


    // Grupuj mecze po rundach
    const matchesByRound = sortedMatches.reduce<Record<number, Match[]>>((acc, match) => {
        if (!acc[match.round]) acc[match.round] = [];
        acc[match.round].push(match);
        return acc;
    }, {});
    const rounds = Object.keys(matchesByRound)
        .map(Number)
        .sort((a, b) => a - b);


    // ── Render ────────────────────────────────────────────────
    return (
        <>
            {/* Nagłówek */}
            <div className="flex items-center justify-between mb-8">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-white mb-1">Mecze</h1>
                    <p className="text-sm text-zinc-500 dark:text-zinc-400">{formatMatchCount(filteredMatches.length)}</p>
                </div>
                <button
                    onClick={() => {
                        setShowAddForm((p) => !p);
                        cancelEdit();
                    }}
                    className="flex items-center gap-2 px-4 py-2 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-black text-sm font-semibold hover:bg-zinc-700 dark:hover:bg-zinc-200 active:scale-95 transition-all"
                >
                    <Plus size={15} />
                    <span className="hidden sm:inline">Dodaj mecz</span>
                    <span className="sm:hidden">Dodaj</span>
                </button>
            </div>


            {error && <div className="mb-4 rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-500">{error}</div>}


            {/* Formularz dodawania */}
            {showAddForm && (
                <MatchFormComponent
                    form={newMatch}
                    teams={teams}
                    onChange={setNewMatch}
                    onSave={addMatch}
                    onCancel={() => setShowAddForm(false)}
                    saveLabel="Dodaj mecz"
                />
            )}


            {/* Filtr ligowy */}
            <div className="flex gap-2 p-1 bg-zinc-100 dark:bg-zinc-900 rounded-xl w-fit mb-6">
                {(["PGE Ekstraliga", "2 Ekstraliga"] as const).map((l) => (
                    <button
                        key={l}
                        onClick={() => setFilterLeague(l)}
                        className={`px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-all ${
                            filterLeague === l
                                ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm"
                                : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
                        }`}
                    >
                        {/* Skrót na mobile */}
                        <span className="sm:hidden">{l === "PGE Ekstraliga" ? "PGE" : "2 Ekstra"}</span>
                        <span className="hidden sm:inline">{l}</span>
                    </button>
                ))}
            </div>


            {/* Lista meczów pogrupowana po rundach */}
            {rounds.length === 0 && <p className="text-center text-zinc-400 dark:text-zinc-500 text-sm py-10">Brak meczów</p>}


            <div className="space-y-6">
                {rounds.map((round) => {
                    const roundMatches = matchesByRound[round];
                    const allFinished = roundMatches.every((m) => m.isFinished);
                    const someFinished = roundMatches.some((m) => m.isFinished);


                    return (
                        <div key={round}>
                            {/* Nagłówek rundy */}
                            <div className="flex items-center gap-3 mb-3">
                                <div className="flex items-center gap-2">
                                    <span className="text-xs font-bold text-zinc-900 dark:text-white bg-zinc-100 dark:bg-zinc-800 px-3 py-1.5 rounded-lg">
                                        Runda {round}
                                    </span>
                                    {allFinished && (
                                        <span className="text-xs text-zinc-400 dark:text-zinc-500 bg-zinc-100 dark:bg-zinc-800 px-2.5 py-1.5 rounded-lg flex items-center gap-1">
                                            <Trophy size={10} className="text-yellow-500" />
                                            Zakończona
                                        </span>
                                    )}
                                    {!allFinished && someFinished && (
                                        <span className="text-xs text-zinc-400 dark:text-zinc-500 bg-zinc-100 dark:bg-zinc-800 px-2.5 py-1.5 rounded-lg">
                                            W trakcie
                                        </span>
                                    )}
                                </div>
                                <div className="flex-1 h-px bg-zinc-100 dark:bg-zinc-800" />
                                <span className="text-xs text-zinc-400 dark:text-zinc-500">{roundMatches.length} meczów</span>
                            </div>


                            {/* Mecze rundy */}
                            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden">
                                {roundMatches.map((match, index) => {
                                    const isEditing = editingId === match.id;
                                    const isLast = index === roundMatches.length - 1;
                                    const matchDate = new Date(match.date);
                                    const teamsKnown = match.teamsKnown !== false; // NOWE
                                    const timeKnown = match.timeConfirmed !== false; // NOWE
                                    const title = teamsKnown ? `${match.homeTeam.name} vs ${match.awayTeam.name}` : (match.stage ?? "Do ustalenia"); // NOWE


                                    return (
                                        <div key={match.id}>
                                            {!isEditing && (
                                                <div
                                                    className={`flex items-center gap-2 sm:gap-4 px-3 sm:px-5 py-3 sm:py-4 hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors ${
                                                        !isLast ? "border-b border-zinc-100 dark:border-zinc-800" : ""
                                                    }`}
                                                >
                                                    {/* Data */}
                                                    <div className="w-14 sm:w-20 shrink-0 text-center">
                                                        <p className="text-xs font-semibold text-zinc-900 dark:text-white">
                                                            {matchDate.toLocaleDateString("pl-PL", { day: "numeric", month: "short" })}
                                                        </p>
                                                        <p className="text-xs text-zinc-400 dark:text-zinc-500 mt-0.5">
                                                            {timeKnown
                                                                ? matchDate.toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" })
                                                                : "TBA"}
                                                        </p>
                                                    </div>


                                                    {/* Mecz */}
                                                    <div className="flex-1 min-w-0">
                                                        {/* Desktop: jedna linia */}
                                                        <p className="hidden sm:block text-sm font-medium text-zinc-900 dark:text-white truncate">
                                                            {title}
                                                        </p>
                                                        {/* Mobile: dwie linie */}
                                                        <div className="sm:hidden">
                                                            <p className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                                                                {teamsKnown ? match.homeTeam.shortName : (match.stage ?? "Do ustalenia")}
                                                            </p>
                                                            {teamsKnown && (
                                                                <p className="text-xs text-zinc-400 dark:text-zinc-500">
                                                                    vs {match.awayTeam.shortName}
                                                                </p>
                                                            )}
                                                        </div>
                                                    </div>


                                                    {/* Wynik lub status */}
                                                    <div className="w-16 sm:w-24 text-center shrink-0">
                                                        {match.isFinished ? (
                                                            <div className="flex items-center justify-center gap-1">
                                                                <Trophy size={10} className="text-yellow-500 hidden sm:block" />
                                                                <span className="text-sm font-bold text-zinc-900 dark:text-white">
                                                                    {match.homeScore}:{match.awayScore}
                                                                </span>
                                                            </div>
                                                        ) : (
                                                            <span className="text-xs text-zinc-400 dark:text-zinc-500 bg-zinc-100 dark:bg-zinc-800 px-2 py-1 rounded-full">
                                                                <span className="hidden sm:inline">Planowany</span>
                                                                <span className="sm:hidden">–</span>
                                                            </span>
                                                        )}
                                                    </div>


                                                    {/* Akcje */}
                                                    <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                                                        <button
                                                            onClick={() => startEdit(match)}
                                                            className="w-7 h-7 rounded-lg bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors"
                                                            aria-label="Edytuj"
                                                        >
                                                            <Pencil size={13} />
                                                        </button>
                                                        <button
                                                            onClick={() => deleteMatch(match.id)}
                                                            className="w-7 h-7 rounded-lg bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:bg-red-100 dark:hover:bg-red-950/30 hover:text-red-500 transition-colors"
                                                            aria-label="Usuń"
                                                        >
                                                            <Trash2 size={13} />
                                                        </button>
                                                    </div>
                                                </div>
                                            )}


                                            {/* Formularz edycji inline */}
                                            {isEditing && (
                                                <div
                                                    className={`p-3 sm:p-5 bg-zinc-50 dark:bg-zinc-800/30 ${
                                                        !isLast ? "border-b border-zinc-100 dark:border-zinc-800" : ""
                                                    }`}
                                                >
                                                    <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-widest mb-4">
                                                        Edytujesz:{" "}
                                                        {teamsKnown
                                                            ? `${match.homeTeam.shortName} vs ${match.awayTeam.shortName}`
                                                            : (match.stage ?? "Do ustalenia")}
                                                    </p>
                                                    <MatchFormComponent
                                                        form={editForm}
                                                        teams={teams}
                                                        onChange={setEditForm}
                                                        onSave={saveEdit}
                                                        onCancel={cancelEdit}
                                                        saveLabel="Zapisz zmiany"
                                                        allowNoTeams={!!match.stage}
                                                    />
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    );
                })}
            </div>
        </>
    );
};


export default AdminMatchesPage;