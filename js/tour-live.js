/* TRK Tour page: load scores live from the published TRK_Tour_Leaderboard sheet.
   Same rules as tools/build_tour.py: never show earnings or handicaps.
   If the Sheet can't be read, the scores already in tour.html stay on the page. */
(() => {
  const BASE = "https://docs.google.com/spreadsheets/d/e/2PACX-1vRxtgL_5McEOkxr7ejoSG2fAhbtsdkWfvOu2GvWxhaMb389G0Ig2Z3ISnMBhSkej0bOeGZ6P21Q4GEF/pub";
  // Sheet tab name -> gid (from the sheet's published page).
  const GID = { "Season": 1661687633, "Event 1": 903843360, "Event 2": 1053477951, "Event 3": 572252151, "Major": 877615078, "Teams": 77470028 };
  const EVENTS = [["Event 1", "Event 1"], ["Event 2", "Event 2"], ["Event 3", "Event 3"], ["Major", "The Major"]];
  const { tab, esc, table } = window.SheetCSV;

  // One leaderboard tab: title lines, then a header row with POS, then players.
  const read = rows => {
    let sub = "", info = "", h = -1;
    for (let i = 0; i < rows.length; i++) {
      const vals = rows[i].filter(v => v !== "");
      if (!vals.length) continue;
      if (rows[i].includes("POS")) { h = i; break; }
      const s = vals[0];
      if (s.startsWith("TRK TOUR")) continue;
      if (!sub) sub = s; else info = s;
    }
    if (h < 0) throw new Error("no POS header");
    const hdr = rows[h], data = [];
    for (const r of rows.slice(h + 1)) {
      if (!r.some(v => v !== "")) continue;
      if ((r[0] || "").startsWith("Official")) break;
      const d = Object.fromEntries(hdr.map((k, i) => [k, r[i] ?? ""]));
      if (d.POS === "") continue;            // yet to play
      data.push(d);
    }
    return { sub, info, rows: data };
  };

  const titleCase = s => s.toLowerCase().replace(/(^|[^\p{L}])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
  // Keep the window and player count only (no purse / money).
  const cleanInfo = s => s.split("·").map(p => p.trim())
    .filter(p => /^(Window|Players|Yet to play)/.test(p)).join("  ·  ");
  const isNum = v => v !== "" && !isNaN(Number(v));
  const fmt = n => String(Math.round(n * 10) / 10);
  const mc = r => (r.CUT === "MC" ? "mc" : "");

  const build = sheets => {
    const tabs = [];
    const season = read(sheets["Season"]);
    tabs.push(["season", "Season", "Player of the Year race",
      "Points: every player in an event's field earns points (1st place earns the most). The Major counts double. Ties split points.",
      table([["POS", "Pos"], ["PLAYER", "Player"], ["FACILITY", "Facility"], ["EVENTS", "Events"], ["POINTS", "Points"], ["BEST", "Best"]],
        season.rows, ["EVENTS", "POINTS", "BEST"])]);

    const gross = {};
    for (const [key, label] of EVENTS) {
      const ev = read(sheets[key]);
      for (const r of ev.rows) if (isNum(r.GROSS)) (gross[r.PLAYER] ||= {})[key] = Number(r.GROSS);
      const course = titleCase(ev.sub.split("·").pop().trim());
      let body;
      if (!ev.rows.length) body = '<p class="empty">No scores posted yet.</p>';
      else {
        body = table([["POS", "Pos"], ["PLAYER", "Player"], ["FACILITY", "Facility"], ["GROSS", "Gross"], ["NET", "Net"], ["POINTS", "Points"]],
          ev.rows, ["GROSS", "NET", "POINTS"], mc);
        if (ev.rows.some(r => r.CUT === "MC")) body += '<p class="key">Faded rows missed the cut.</p>';
      }
      tabs.push([key.toLowerCase().replace(/ /g, ""), label, course, cleanInfo(ev.info), body]);
    }

    const teams = read(sheets["Teams"]);
    tabs.push(["teams", "Teams", "Two-player best ball (net)", "Lowest total across all four rounds wins. Ties split.",
      table([["POS", "Pos"], ["TEAM", "Team"], ["EVENT 1", "E1"], ["EVENT 2", "E2"], ["EVENT 3", "E3"], ["MAJOR", "Major"], ["TOTAL", "Total"]],
        teams.rows, ["EVENT 1", "EVENT 2", "EVENT 3", "MAJOR", "TOTAL"])]);

    // Season stroke play: lowest gross scoring average wins. Ties: more rounds first.
    const st = Object.entries(gross).map(([name, g]) => {
      const v = Object.values(g), total = v.reduce((a, b) => a + b, 0);
      return { PLAYER: name, ROUNDS: v.length, TOTAL: total, _avg: total / v.length, AVG: fmt(total / v.length),
        ...Object.fromEntries(EVENTS.map(([k]) => [k, g[k] ?? ""])) };
    });
    st.sort((a, b) => a._avg - b._avg || b.ROUNDS - a.ROUNDS);
    st.forEach((r, i) => {
      const p = st[i - 1];
      r._pos = p && p._avg === r._avg && p.ROUNDS === r.ROUNDS ? p._pos : String(i + 1);
    });
    st.forEach(r => { r.POS = (st.filter(x => x._pos === r._pos).length > 1 ? "T" : "") + r._pos; });
    tabs.push(["stroke", "Stroke", "Season stroke play (gross)",
      "Gross scores only, no handicaps. Ranked by lowest scoring average across every round played this season.",
      table([["POS", "Pos"], ["PLAYER", "Player"], ["Event 1", "E1"], ["Event 2", "E2"], ["Event 3", "E3"], ["Major", "Major"], ["ROUNDS", "Rds"], ["TOTAL", "Total"], ["AVG", "Avg"]],
        st, ["Event 1", "Event 2", "Event 3", "Major", "ROUNDS", "TOTAL", "AVG"])]);
    return tabs;
  };

  (async () => {
    try {
      const names = Object.keys(GID);
      const got = await Promise.all(names.map(n => tab(BASE, GID[n])));
      const tabs = build(Object.fromEntries(names.map((n, i) => [n, got[i]])));
      // Fill each panel only once everything parsed, so a bad read never leaves a half-updated page.
      for (const [k, l, h, info, body] of tabs) {
        const p = document.getElementById(`p-${k}`);
        if (p) p.innerHTML = `\n        <h2>${esc(l)}: ${esc(h)}</h2>\n        <p class="info">${esc(info)}</p>\n        ${body}\n      `;
      }
      const note = document.querySelector(".hero-sub");
      if (note) note.textContent = "Live scores from the league sheet.";
      document.documentElement.dataset.live = "ok";
    } catch (err) {
      document.documentElement.dataset.live = "fallback";
      console.warn("TRK Tour: showing saved scores, live sheet not available.", err);
    }
  })();
})();
