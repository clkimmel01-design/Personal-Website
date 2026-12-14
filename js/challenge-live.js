/* Progress Challenge page: load scores live from the published TRK PROGRESS CHALLENGE sheet.
   Same layout and rules as tools/build_challenge.py (no handicaps or money, never a round count).
   Each tab updates on its own: if one sheet tab can't be read, that tab keeps the
   scores already built into challenge.html. */
(() => {
  const BASE = "https://docs.google.com/spreadsheets/d/e/2PACX-1vT9PxEraD8pkiX1vPb6WIBFSWMdxctMmYf0LudaZIyhdN7Bbk8DIKthOKjj3NmNCRjwneMl5lBKYIpP/pub";
  // Tab name -> gid (from the sheet's published page).
  const GID = {
    "LB Info": 445627684,
    "LB Round": 1210512162,
    "LB Season": 46618675,
    "LB Improvement": 757110556,
    "LB Recent": 1838455898,
    "Progress": 418233879,
    "Rounds": 1290012080
  };
  const TOTAL_ROUNDS = 20;   // chart axis size only; never printed as a count
  const OPENS = "December 14, 2026";
  const EMPTY = `<p class="empty">No scores posted yet. Round 1 opens ${OPENS}.</p>`;
  const { tab, esc, table } = window.SheetCSV;

  // Header in row 1, one row per player. Skips rows with no `key`.
  const rowsOf = (csv, key = "Player") => {
    const hdr = csv[0] || [];
    return csv.slice(1).map(r => Object.fromEntries(hdr.map((h, i) => [h, r[i] ?? ""]).filter(([h]) => h)))
      .filter(r => (r[key] ?? "") !== "");
  };
  const arrows = cols => (c, v) => (cols.includes(c) && v.startsWith("▲") ? ["up"] : cols.includes(c) && v.startsWith("▼") ? ["down"] : []);
  const toPar = v => (v === "E" ? 0 : v === "" || isNaN(Number(v)) ? null : Number(v));

  const setPanel = (id, html, title, sub) => {
    const p = document.getElementById(`p-${id}`);
    if (!p) return;
    if (title !== undefined) {
      p.innerHTML = `\n          <h2>${esc(title)}</h2>\n          ${sub ? `<p class="info">${esc(sub)}</p>` : ""}\n          ${html}\n        `;
      return;
    }
    // Keep the built heading and info line, replace what follows.
    [...p.children].filter(el => !el.matches("h2, p.info")).forEach(el => el.remove());
    p.insertAdjacentHTML("beforeend", html);
  };

  const panels = {
    async standings(get) {
      const rows = rowsOf(await get("LB Season"));
      setPanel("standings", rows.length ? table(
        [["Pos", "Pos"], ["Player", "Player"], ["Rounds", "Rds"], ["Avg To Par", "Avg"], ["Best To Par", "Best"],
         ["Baseline", "Baseline"], ["Current Form", "Form"], ["Total Improvement", "Improved"], ["Trend", "Trend"]],
        rows, ["Rounds", "Avg To Par", "Best To Par", "Baseline", "Current Form", "Total Improvement"],
        () => "", arrows(["Total Improvement"])) : EMPTY);
    },
    async improved(get) {
      const rows = rowsOf(await get("LB Improvement"));
      setPanel("improved", rows.length ? table(
        [["Pos", "Pos"], ["Player", "Player"], ["Rounds", "Rds"], ["Baseline", "Baseline"], ["Current Form", "Form"],
         ["Total Improvement", "Improved"], ["Recent Δ", "Recent"], ["Trend", "Trend"], ["PBs", "PBs"]],
        rows, ["Rounds", "Baseline", "Current Form", "Total Improvement", "Recent Δ", "PBs"],
        () => "", arrows(["Total Improvement", "Recent Δ"])) : '<p class="empty">Players show here once they have 4 rounds.</p>');
    },
    async round(get) {
      const [csv, infoCsv] = await Promise.all([get("LB Round"), get("LB Info")]);
      const info = Object.fromEntries(infoCsv.slice(1).map(r => [r[0], r[1] ?? ""]));
      const rows = rowsOf(csv);
      const title = info.Round ? `Round ${String(info.Round).replace(/^R/i, "")}: ${info.Course || ""}` : "Latest round";
      const sub = [info.Par && `Par ${info.Par}`, info["Players this round"] && info["Players this round"] !== "0" && `${info["Players this round"]} players`]
        .filter(Boolean).join(" · ");
      setPanel("round", rows.length ? table(
        [["Pos", "Pos"], ["Player", "Player"], ["Score", "Score"], ["To Par", "To Par"], ["vs Last Round", "vs Last"], ["vs Baseline", "vs Baseline"], ["PB", "PB"]],
        rows, ["Score", "To Par", "vs Last Round", "vs Baseline"], () => "", arrows(["vs Last Round", "vs Baseline"])) : EMPTY,
        info.Round ? title : "Latest round", info.Round ? sub : "");
    },
    async recent(get) {
      const rows = rowsOf(await get("LB Recent"));
      setPanel("recent", rows.length ? table(
        [["Player", "Player"], ["Round", "Rd"], ["Course", "Course"], ["Score", "Score"], ["To Par", "To Par"], ["vs Last Round", "vs Last"], ["PB", "PB"], ["Date Played", "Played"]],
        rows, ["Round", "Score", "To Par", "vs Last Round"], () => "", arrows(["vs Last Round"])) : EMPTY);
    },
    async trends(get) {
      const [prog, season, impr] = await Promise.all([get("Progress"), get("LB Season"), get("LB Improvement")]);
      const stats = {};
      for (const r of [...rowsOf(impr), ...rowsOf(season)]) stats[r.Player] = { ...stats[r.Player], ...r };
      const order = Object.fromEntries(rowsOf(season).map((r, i) => [r.Player, i]));
      const players = prog.slice(1).filter(r => r[0])
        .map(r => ({ name: r[0], pts: r.slice(1).map(toPar) }))
        .filter(p => p.pts.some(v => v !== null))
        .sort((a, b) => (order[a.name] ?? 9999) - (order[b.name] ?? 9999) || a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
      const cards = players.map(({ name, pts }) => {
        const s = stats[name] || {};
        const n = pts.filter(v => v !== null).length;
        const impv = s["Total Improvement"] || "";
        const cls = impv.startsWith("▲") ? "up" : impv.startsWith("▼") ? "down" : "";
        const dl = `<dl><div><dt>Baseline</dt><dd>${esc(s.Baseline || "–")}</dd></div>` +
          `<div><dt>Current form</dt><dd>${esc(s["Current Form"] || "–")}</dd></div>` +
          `<div><dt>Improved</dt><dd class="${cls}">${esc(impv || "–")}</dd></div>` +
          `<div><dt>Best</dt><dd>${esc(s["Best To Par"] || "–")}</dd></div></dl>`;
        const rds = Number(s.Rounds || n);
        const tag = [s.Trend, `${rds} ${rds === 1 ? "round" : "rounds"} played`].filter(Boolean).join(" · ");
        return `<article class="trend-card"><h3>${esc(name)}</h3><p class="trend-tag">${esc(tag)}</p>${chart(name, pts, toPar(s.Baseline || ""))}${dl}</article>`;
      });
      setPanel("trends", cards.length ? `<div class="trend-grid">${cards.join("")}</div>` : EMPTY);
    },
    async courses(get) {
      const rows = rowsOf(await get("Rounds"), "Course").map(r => ({ ...r, Players: r.Players === "0" ? "" : r.Players }));
      setPanel("courses", table([["Round #", "Rd"], ["Course", "Course"], ["Opens", "Opens"], ["Par Used", "Par"], ["Players", "Players"]],
        rows, ["Round #", "Par Used", "Players"]));
    }
  };

  // Score to par by round. Lower is better, so the y-axis is flipped: up = better.
  function chart(name, pts, base) {
    const total = Math.max(TOTAL_ROUNDS, pts.reduce((m, v, i) => (v !== null ? i + 1 : m), 0));
    const [W, H, L, R, T, B] = [320, 140, 32, 16, 10, 24];
    const got = pts.map((v, i) => [i + 1, v]).filter(([, v]) => v !== null);
    const ys = got.map(([, v]) => v).concat(base !== null ? [base] : []);
    const lo = Math.min(...ys) - 1, hi = Math.max(...ys) + 1;
    const x = n => L + (n - 1) * (W - L - R) / Math.max(1, total - 1);
    const y = v => T + (v - lo) * (H - T - B) / (hi - lo);
    const tp = v => (Math.round(v) === 0 ? "E" : (v > 0 ? "+" : "") + Math.round(v));
    const f = n => n.toFixed(1);
    const s = [`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(name)}: score to par by round">`];
    for (const v of hi - lo > 2 ? [lo + 1, hi - 1] : [lo + 1])
      s.push(`<text x="${L - 6}" y="${f(y(v) + 4)}" class="ax" text-anchor="end">${tp(v)}</text>`);
    for (const n of [1, Math.floor(total / 2), total])
      s.push(`<text x="${f(x(n))}" y="${H - 6}" class="ax" text-anchor="middle">R${n}</text>`);
    if (base !== null) s.push(`<line x1="${L}" x2="${W - R}" y1="${f(y(base))}" y2="${f(y(base))}" class="base"/>`);
    if (got.length > 1) s.push(`<polyline class="line" points="${got.map(([n, v]) => `${f(x(n))},${f(y(v))}`).join(" ")}"/>`);
    for (const [n, v] of got) s.push(`<circle cx="${f(x(n))}" cy="${f(y(v))}" r="3.5" class="dot"><title>R${n}: ${tp(v)}</title></circle>`);
    s.push("</svg>");
    return s.join("");
  }

  // Fetch each sheet tab once, shared by the panels that need it.
  const cache = {};
  const get = name => {
    if (GID[name] == null) return Promise.reject(new Error(`${name} not published`));
    return (cache[name] ||= tab(BASE, GID[name]));
  };

  Promise.allSettled(Object.entries(panels).map(([k, fn]) => fn(get).then(() => k))).then(res => {
    const ok = res.filter(r => r.status === "fulfilled").length;
    document.documentElement.dataset.live = ok === res.length ? "ok" : ok ? "partial" : "fallback";
    res.filter(r => r.status === "rejected").forEach(r => console.warn("Progress Challenge: a tab kept its saved scores.", r.reason));
  });
})();
