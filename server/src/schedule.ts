export type ScheduleMatch = {
    round: number;
    home: string;
    away: string;
    day: number;
    month: number;
    hour: number | null;
    minute: number;
  };
  
  export type FinalsMatch = {
    group: string;
    round: number;
    order: number;
    label: string | null;
    home: string | null;
    away: string | null;
    day: number;
    month: number;
    hour: number | null;
    minute: number;
  };
  
  export function htmlToText(html: string) {
    return html
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]+>/g, "\n")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/[ \t\r]+/g, " ");
  }
  
  const CODE = "[A-ZĄĆĘŁŃÓŚŹŻ0-9]{2,5}";
  const NOT_WORD = "A-Za-z0-9ĄĆĘŁŃÓŚŹŻąćęłńóśźż";
  const MATCH_RE = new RegExp(
    `(?<![${NOT_WORD}])(${CODE})\\s+(\\d{1,2})\\.(\\d{2})\\.\\s*(?:(\\d{1,2}):(\\d{2})\\s*)?Runda\\s+(\\d+)\\s+(${CODE})(?![${NOT_WORD}])`,
    "g",
  );
  const DATE_RE = /(\d{2})\.(\d{2})\.\s*(?:(\d{1,2}):(\d{2})\s*)?Runda\s+(\d+)/g;
  const CODE_ONLY = new RegExp(`^${CODE}$`);
  const CODE_AFTER = new RegExp(`^\\s*(${CODE})(?![${NOT_WORD}])`);
  const SKIP_LINE = /^(?:#{1,6}\s*)?(?:Runda\s+\d+|Część finałowa.*|Baraże)$/i;
  
  function regularPart(text: string) {
    const start = text.search(/Część zasadnicza/i);
    const rest = text.slice(start >= 0 ? start : 0);
    const end = rest.search(/Część finałowa|Baraże/i);
    return end >= 0 ? rest.slice(0, end) : rest;
  }
  
  export function parseSchedule(text: string): ScheduleMatch[] {
    return [...regularPart(text).matchAll(MATCH_RE)].map((m) => {
      const [, home = "", day, month, hour, minute, round, away = ""] = m;
      return {
        home,
        day: Number(day),
        month: Number(month),
        hour: hour ? Number(hour) : null,
        minute: minute ? Number(minute) : 0,
        round: Number(round),
        away,
      };
    });
  }
  
  export function parseFinals(text: string): FinalsMatch[] {
    const from = Math.max(text.search(/Część zasadnicza/i), 0);
    const rest = text.slice(from);
    const start = rest.search(/Część finałowa|Baraże/i);
    if (start < 0) return [];
    const body = rest.slice(start);
  
    const groups = [...body.matchAll(/^[ \t]*(?:#{1,6}\s*)?(Część finałowa[^\n]*|Baraże)[ \t]*$/gim)].map((m) => ({
      index: m.index ?? 0,
      name: (m[1] ?? "").replace(/^Część finałowa\s*/i, "").trim() || "Baraże",
    }));
  
    const counters = new Map<string, number>();
    const out: FinalsMatch[] = [];
    let cursor = 0;
  
    for (const m of body.matchAll(DATE_RE)) {
      const idx = m.index ?? 0;
      if (idx < cursor) continue;
  
      const [full, day, month, hour, minute, roundStr] = m;
  
      const lines = body
        .slice(cursor, idx)
        .split("\n")
        .map((s) => s.trim())
        .filter((l) => l && !SKIP_LINE.test(l));
      const beforeLine = lines[lines.length - 1] ?? null;
  
      let end = idx + (full?.length ?? 0);
      let home: string | null = null;
      let away: string | null = null;
      let label: string | null = null;
  
      const after = CODE_AFTER.exec(body.slice(end));
      if (beforeLine && CODE_ONLY.test(beforeLine) && after) {
        home = beforeLine;
        away = after[1] ?? null;
        end += after[0].length;
      } else {
        label = beforeLine;
      }
      cursor = end;
  
      const group = [...groups].reverse().find((g) => g.index <= idx)?.name ?? "Faza finałowa";
      const round = Number(roundStr);
      const key = `${group}|${round}`;
      const order = (counters.get(key) ?? 0) + 1;
      counters.set(key, order);
  
      out.push({
        group,
        round,
        order,
        label,
        home,
        away,
        day: Number(day),
        month: Number(month),
        hour: hour ? Number(hour) : null,
        minute: minute ? Number(minute) : 0,
      });
    }
    return out;
  }