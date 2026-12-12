import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { Pencil, Plus, Trash2, Upload } from "lucide-react";

type Team = { id: number; name: string; shortName: string; league: League; logo: string };
type League = "PGE Ekstraliga" | "2 Ekstraliga";

const LEAGUES: League[] = ["PGE Ekstraliga", "2 Ekstraliga"];
const ACCEPT = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];
const MAX_BYTES = 512 * 1024;
const MAX_TEAMS = 8;

const inputCls =
    "w-full px-4 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-white";
const primaryBtn =
    "px-4 py-2 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-black text-sm font-semibold hover:bg-zinc-700 dark:hover:bg-zinc-200 disabled:opacity-40 active:scale-95 transition-all";
const ghostBtn =
    "px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 text-sm hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors";
const card = "bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl";

const errMsg = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

async function uploadLogo(id: number, file: File) {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`/api/admin/teams/${id}/logo`, { method: "POST", body: fd, credentials: "same-origin" });
    if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error ?? "Nie udało się wysłać logo");
    }
    return res.json() as Promise<Team>;
}

const TeamLogo = ({ src, name, size = 44 }: { src?: string; name: string; size?: number }) => {
    const [broken, setBroken] = useState(false);
    useEffect(() => setBroken(false), [src]);

    if (!src || broken) {
        return (
            <div
                style={{ width: size, height: size }}
                className="rounded-xl bg-zinc-200 dark:bg-zinc-700 flex items-center justify-center text-sm font-bold text-zinc-600 dark:text-zinc-300 shrink-0"
            >
                {name.slice(0, 2).toUpperCase()}
            </div>
        );
    }
    return <img src={src} alt="" onError={() => setBroken(true)} style={{ width: size, height: size }} className="object-contain shrink-0" />;
};

const TeamEditor = ({
    team,
    allTeams,
    onClose,
    onSaved,
}: {
    team: Team | null;
    allTeams: Team[];
    onClose: () => void;
    onSaved: () => void;
}) => {
    const [league, setLeague] = useState<League>(team?.league ?? "PGE Ekstraliga");
    const [name, setName] = useState(team?.name ?? "");
    const [shortName, setShortName] = useState(team?.shortName ?? "");
    const [swapId, setSwapId] = useState("");
    const [file, setFile] = useState<File | null>(null);
    const [preview, setPreview] = useState<string | null>(null);
    const [removeLogo, setRemoveLogo] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        return () => {
            if (preview) URL.revokeObjectURL(preview);
        };
    }, [preview]);

    const leagueChanged = !!team && league !== team.league;
    const targetTeams = allTeams.filter((t) => t.league === league && t.id !== team?.id);
    const targetFull = targetTeams.length >= MAX_TEAMS;
    const needsSwap = leagueChanged && targetFull;
    const blocked = (!team && targetFull) || (needsSwap && !swapId);

    const pick = (f: File | undefined) => {
        if (!f) return;
        if (!ACCEPT.includes(f.type)) return setError("Dozwolone formaty: PNG, JPG, WebP, SVG");
        if (f.size > MAX_BYTES) return setError("Plik jest za duży (maks. 512 KB)");
        setError("");
        setFile(f);
        setRemoveLogo(false);
        setPreview(URL.createObjectURL(f));
    };

    const save = async () => {
        setSaving(true);
        setError("");
        try {
            let id = team?.id;
            if (team) {
                const body: Record<string, unknown> = { name, shortName };
                if (leagueChanged) {
                    body.league = league;
                    if (needsSwap) body.swapWithId = Number(swapId);
                }
                await api(`/api/admin/teams/${team.id}`, { method: "PATCH", body: JSON.stringify(body) });
            } else {
                const created = await api<Team>("/api/admin/teams", { method: "POST", body: JSON.stringify({ league, name, shortName }) });
                id = created.id;
            }
            if (id !== undefined) {
                if (file) await uploadLogo(id, file);
                else if (removeLogo && team?.logo) await api(`/api/admin/teams/${id}/logo`, { method: "DELETE" });
            }
            onSaved();
        } catch (e) {
            setError(errMsg(e, "Nie udało się zapisać"));
            setSaving(false);
        }
    };

    const shownLogo = preview ?? (removeLogo ? "" : team?.logo);

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
            <div className={`${card} w-full max-w-md p-6`} onClick={(e) => e.stopPropagation()}>
                <h2 className="text-lg font-bold text-zinc-900 dark:text-white mb-5">{team ? "Edytuj drużynę" : "Nowa drużyna"}</h2>

                {error && <div className="mb-4 rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-500">{error}</div>}

                <div className="flex items-center gap-4 mb-5">
                    <TeamLogo src={shownLogo} name={shortName || name || "?"} size={72} />
                    <div className="flex flex-col gap-2">
                        <label className={`${ghostBtn} flex items-center gap-2 cursor-pointer`}>
                            <Upload size={14} /> Wybierz logo
                            <input type="file" accept={ACCEPT.join(",")} className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
                        </label>
                        {(team?.logo || file) && (
                            <button
                                type="button"
                                onClick={() => {
                                    setFile(null);
                                    setPreview(null);
                                    setRemoveLogo(!!team?.logo);
                                }}
                                className="text-xs text-zinc-500 hover:text-red-500 text-left"
                            >
                                Usuń logo
                            </button>
                        )}
                        <span className="text-xs text-zinc-400">PNG, JPG, WebP lub SVG, do 512 KB</span>
                    </div>
                </div>

                <div className="flex flex-col gap-3 mb-6">
                    <div>
                        <select
                            value={league}
                            onChange={(e) => {
                                setLeague(e.target.value as League);
                                setSwapId("");
                            }}
                            className={inputCls}
                        >
                            {LEAGUES.map((l) => (
                                <option key={l} value={l}>
                                    {l}
                                </option>
                            ))}
                        </select>
                        <p className={`text-xs mt-1.5 ${targetFull ? "text-amber-500" : "text-zinc-400"}`}>
                            Drużyn w tej lidze: {targetTeams.length}/{MAX_TEAMS}
                            {!team && targetFull && " – liga jest pełna"}
                        </p>
                    </div>

                    {needsSwap && team && (
                        <div>
                            <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-1.5">
                                {league} ma już {MAX_TEAMS} drużyn. Wybierz drużynę, która przejdzie do ligi: {team.league}.
                            </p>
                            <select value={swapId} onChange={(e) => setSwapId(e.target.value)} className={inputCls}>
                                <option value="">Wybierz drużynę do zamiany…</option>
                                {targetTeams.map((t) => (
                                    <option key={t.id} value={t.id}>
                                        {t.name}
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}

                    <input placeholder="Nazwa drużyny" value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
                    <input placeholder="Skrót (np. WRO)" value={shortName} onChange={(e) => setShortName(e.target.value)} className={inputCls} />
                </div>

                <div className="flex justify-end gap-3">
                    <button onClick={onClose} className={ghostBtn}>
                        Anuluj
                    </button>
                    <button
                        onClick={save}
                        disabled={saving || blocked || name.trim().length < 2 || shortName.trim().length < 2}
                        className={primaryBtn}
                    >
                        {saving ? "Zapisywanie…" : needsSwap ? "Zamień ligami" : "Zapisz"}
                    </button>
                </div>
            </div>
        </div>
    );
};

const AdminTeamsPage = () => {
    const [teams, setTeams] = useState<Team[]>([]);
    const [error, setError] = useState("");
    const [editing, setEditing] = useState<Team | "new" | null>(null);

    const load = () =>
        api<Team[]>("/api/teams")
            .then(setTeams)
            .catch((e) => setError(errMsg(e, "Nie udało się pobrać drużyn")));

    useEffect(() => {
        load();
    }, []);

    const remove = async (t: Team) => {
        if (!confirm(`Usunąć drużynę ${t.name}?`)) return;
        try {
            await api(`/api/admin/teams/${t.id}`, { method: "DELETE" });
            setError("");
            load();
        } catch (e) {
            setError(errMsg(e, "Nie udało się usunąć"));
        }
    };

    return (
        <>
            <div className="flex items-center justify-between mb-8">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-white mb-1">Drużyny</h1>
                    <p className="text-sm text-zinc-500 dark:text-zinc-400">Nazwy, skróty i logotypy w obu ligach</p>
                </div>
                <button onClick={() => setEditing("new")} className={`${primaryBtn} flex items-center gap-2`}>
                    <Plus size={15} /> Dodaj drużynę
                </button>
            </div>

            {error && <div className="mb-4 rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-500">{error}</div>}

            {LEAGUES.map((league) => (
                <section key={league} className="mb-8">
                    <h2 className="text-xs font-medium text-zinc-500 dark:text-zinc-400 uppercase tracking-widest mb-3">
                        {league} · {teams.filter((t) => t.league === league).length}/{MAX_TEAMS}
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {teams
                            .filter((t) => t.league === league)
                            .map((t) => (
                                <div key={t.id} className={`${card} p-4 flex items-center gap-3`}>
                                    <TeamLogo src={t.logo} name={t.shortName} />
                                    <div className="flex-1 min-w-0">
                                        <p className="text-sm font-semibold text-zinc-900 dark:text-white truncate">{t.name}</p>
                                        <p className="text-xs text-zinc-500">{t.shortName}</p>
                                    </div>
                                    <button
                                        onClick={() => setEditing(t)}
                                        className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-white transition-colors"
                                        aria-label="Edytuj"
                                    >
                                        <Pencil size={14} />
                                    </button>
                                    <button
                                        onClick={() => remove(t)}
                                        className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-500 hover:bg-red-100 dark:hover:bg-red-950/30 hover:text-red-500 transition-colors"
                                        aria-label="Usuń"
                                    >
                                        <Trash2 size={14} />
                                    </button>
                                </div>
                            ))}
                    </div>
                </section>
            ))}

            {editing && (
                <TeamEditor
                    team={editing === "new" ? null : editing}
                    allTeams={teams}
                    onClose={() => setEditing(null)}
                    onSaved={() => {
                        setEditing(null);
                        setError("");
                        load();
                    }}
                />
            )}
        </>
    );
};

export default AdminTeamsPage;