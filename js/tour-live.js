/* TRK Tour page: load scores live from Caleb's "Winter TRK TOUR" sheet.
   Reads the sheet's own "LB ..." tabs, published to the web (only those tabs are
   published, not the rosters). Google republishes within about 5 minutes of an edit.
   The TRK_Tour_Leaderboard file is NOT used here: it copies these tabs with
   IMPORTRANGE, and its published copy doesn't refresh when the source changes.
   Same rules as tools/build_tour.py: never show earnings or handicaps.
   If the sheet can't be read, the scores already in tour.html stay on the page. */
(() => {
  const BASE = "https://docs.google.com/spreadsheets/d/e/2PACX-1vTD-Ngp-67Uhj2ObZ8EAqX06XS2gIWLTqfS1cpavoHTQW6OUPKcfw2OIMP49hUZll4QWKmun-ozKWT8/pub";
  // Tab name -> gid (from the sheet's published page).
  const GID = {
    "LB Season": 1335160412,
    "LB Event 1": 1240285893,
    "LB Event 2": 907714729,
    "LB Event 3": 1424233320,
    "LB Major": 724942673,
    "LB Teams": 1200448185
  };
  const EVENTS = [["Event 1", "Event 1"], ["Event 2", "Event 2"], ["Event 3", "Event 3"], ["Major", "The Major"]];
  const { tab, esc, table } = window.SheetCSV;

  // One LB tab: label/value cells on top (Course, Window, Players...), then a
  // header row starting with Pos (or Rank), then one row per player or team.
  const read = rows => {
    const h = rows.findIndex(r => /^(pos|rank)$/i.test(r[0]));
    if (h < 0) throw new Error("no Pos header");
    const meta = {};
    for (const r of rows.slice(0, h))
      r.forEach((v, i) => { if (v && r[i + 1] && !(v in meta)) meta[v] = r[i + 1]; });
    const hdr = rows[h].slice(0, 10).map(v => (/^rank$/i.test(v) ? "POS" : v.toUpperCase()));
    const all = [];
    for (const r of rows.slice(h + 1)) {
      if (!r.slice(0, 10).some(v => v !== "")) continue;
      all.push(Object.fromEntries(hdr.map((k, i) => [k, r[i] ?? ""])));
    }
    const waiting = all.filter(d => d.CUT === "Yet to play").length;
    return { meta, waiting, rows: all.filter(d => d.POS !== "") };
  };

  const isNum = v => v !== "" && !isNaN(Number(v));
  const fmt = n => String(Math.round(n * 10) / 10);
  const mc = r => (r.CUT === "MC" ? "mc" : "");

  const build = sheets => {
    const tabs = [];
    const season = read(sheets["LB Season"]);
    tabs.push(["season", "Season", "Player of the Year race",
      "Points: every player in an event's field earns points (1st place earns the most). The Major counts double. Ties split points.",
      table([["POS", "Pos"], ["PLAYER", "Player"], ["FACILITY", "Facility"], ["EVENTS", "Events"], ["POINTS", "Points"], ["BEST", "Best"]],
        season.rows, ["EVENTS", "POINTS", "BEST"])]);

    const gross = {};
    for (const [key, label] of EVENTS) {
      const ev = read(sheets[`LB ${key}`]);
      for (const r of ev.rows) if (isNum(r.GROSS)) (gross[r.PLAYER] ||= {})[key] = Number(r.GROSS);
      const course = ev.meta.Course || "";
      const info = [ev.meta.Window && `Window: ${ev.meta.Window}`, ev.meta.Players && `Players: ${ev.meta.Players}`,
        `Yet to play: ${ev.waiting}`].filter(Boolean).join("  ·  ");
      let body;
      if (!ev.rows.length) body = '<p class="empty">No scores posted yet.</p>';
      else {
        body = table([["POS", "Pos"], ["PLAYER", "Player"], ["FACILITY", "Facility"], ["GROSS", "Gross"], ["NET", "Net"], ["POINTS", "Points"]],
          ev.rows, ["GROSS", "NET", "POINTS"], mc);
        if (ev.rows.some(r => r.CUT === "MC")) body += '<p class="key">Faded rows missed the cut.</p>';
      }
      tabs.push([key.toLowerCase().replace(/ /g, ""), label, course, info, body]);
    }

    const teams = read(sheets["LB Teams"]);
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
