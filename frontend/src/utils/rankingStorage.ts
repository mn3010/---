const PREDICTION_SCORE_RULE = "prediction";

export type RankingEntry = {
  id: string;
  name: string;
  score: number;
  createdAt: number;
  answer?: number;
  actual?: number;
  difference?: number;
  scoreRule?: typeof PREDICTION_SCORE_RULE;
};

export type RankingSaveResult = {
  entry: RankingEntry;
  saved: boolean;
};

const STORAGE_KEY = "nekokan-ranking";
const DEMO_STORAGE_KEY = "nekokan-demo-ranking";

function readRanking(demo: boolean): RankingEntry[] {
  const data = localStorage.getItem(demo ? DEMO_STORAGE_KEY : STORAGE_KEY);
  if (!data) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(data);
  } catch {
    return [];
  }

  if (!Array.isArray(parsed)) return [];

  return parsed.filter(
    (entry): entry is RankingEntry =>
      typeof entry === "object" &&
      entry !== null &&
      typeof entry.id === "string" &&
      typeof entry.name === "string" &&
      typeof entry.score === "number" &&
      Number.isFinite(entry.score) &&
      typeof entry.createdAt === "number"
  );
}

export function loadRanking(demo = false): RankingEntry[] {
  try {
    return readRanking(demo);
  } catch {
    return [];
  }
}

// 新しい体験結果を保存する
export function saveRanking(
  name: string,
  score: number,
  answer: number,
  actual: number,
  demo = false
): RankingSaveResult {
  const newEntry: RankingEntry = {
    id: typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) =>
          n.toString(16).padStart(8, "0")
        ).join(""),
    name: name.trim(),
    score: score,
    createdAt: Date.now(),
    answer,
    actual,
    difference: Math.abs(answer - actual),
    scoreRule: PREDICTION_SCORE_RULE,
  };

  try {
    const ranking = readRanking(demo);
    ranking.push(newEntry);
    localStorage.setItem(demo ? DEMO_STORAGE_KEY : STORAGE_KEY, JSON.stringify(ranking));
    return { entry: newEntry, saved: true };
  } catch {
    return { entry: newEntry, saved: false };
  }
}

// 同点は今回の体験者を優先し、それ以外は登録時刻順に並べる。
export function getSortedRanking(demo = false, currentEntry?: RankingEntry): RankingEntry[] {
  const entries = loadRanking(demo).filter(entry => entry.scoreRule === PREDICTION_SCORE_RULE);
  // 保存できない場合も今回の結果を表示する。
  if (currentEntry && !entries.some(entry => entry.id === currentEntry.id)) {
    entries.push(currentEntry);
  }
  return entries.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.id === currentEntry?.id) return -1;
    if (b.id === currentEntry?.id) return 1;
    return a.createdAt - b.createdAt;
  });
}

// 展示終了後などに記録をリセットする
export function clearRanking(): void {
  localStorage.removeItem(STORAGE_KEY);
}


// Excelで数式として実行されないように文字列を保護する。
function csvCell(value: string | number | undefined): string {
  if (value === undefined) return "";
  let text = String(value);
  // eslint-disable-next-line no-control-regex -- 数式の先頭にある制御文字も検査する。
  if (typeof value === "string" && (/^[\s\u0000-\u001f]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text))) {
    text = "'" + text;
  }
  return '"' + text.replace(/"/g, '""') + '"';
}

export function downloadRankingCsv(): void {
  const header = ["ID", "ニックネーム", "体験日時", "スコア", "回答回数", "実測回数", "誤差", "採点ルール"];
  const rows = loadRanking().map(entry => [
    entry.id,
    entry.name,
    Number.isFinite(entry.createdAt) && !Number.isNaN(new Date(entry.createdAt).getTime())
      ? new Date(entry.createdAt).toISOString() : undefined,
    entry.score,
    entry.answer,
    entry.actual,
    entry.difference,
    entry.scoreRule === PREDICTION_SCORE_RULE ? "予想の正確さ" : "旧ルール",
  ]);
  const csv = [header, ...rows].map(row => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "nekokan_results_" + new Date().toISOString().slice(0, 10) + ".csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
