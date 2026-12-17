/* TRK Tour season standings for the TrackMan info screens (tv/tour-season.html).
   Reads the published "LB Season" tab of the Winter TRK TOUR sheet (same source
   as js/tour-live.js) and re-reads it every 5 minutes. Players fill two columns;
   if there are more than fit on one screen, the pages rotate every 10 seconds.
   Never shows earnings or handicaps. */
(() => {
  const URL_BASE = "https://docs.google.com/spreadsheets/d/e/2PACX-1vTD-Ngp-67Uhj2ObZ8EAqX06XS2gIWLTqfS1cpavoHTQW6OUPKcfw2OIMP49hUZll4QWKmun-ozKWT8/pub";
  const SEASON_GID = 1335160412;
  const MAX_PER_COL = 26;      // more rows than this gets too small to read from a bay
  const REFRESH_MS = 5 * 60 * 1000;
  const PAGE_MS = 10 * 1000;
  const { tab, esc } = window.SheetCSV;
  const board = document.getElementById("board");
  const pageEl = document.getElementById("page");
  const updated = document.getElementById("updated");

  let players = [], page = 0, pager = null;

  // Header row starts with Pos (or Rank); one row per player below it.
  const read = rows => {
    const h = rows.findIndex(r => /^(pos|rank)$/i.test(r[0]));
    if (h < 0) throw new Error("no Pos header");
    const hdr = rows[h].map(v => (/^rank$/i.test(v) ? "POS" : v.toUpperCase()));
    return rows.slice(h + 1)
      .map(r => Object.fromEntries(hdr.map((k, i) => [k, r[i] ?? ""])))
      .filter(d => d.POS !== "" && d.PLAYER !== "");
  };

  const table = list => `<table><thead><tr><th class="pos">Pos</th><th>Player</th><th class="fac">Facility</th>` +
    `<th class="n">Ev</th><th class="pts">Pts</th></tr></thead><tbody>` +
    list.map(p => `<tr${/^T?[1-3]$/.test(p.POS) ? ' class="top"' : ""}><td class="pos">${esc(p.POS)}</td>` +
      `<td>${esc(p.PLAYER)}</td><td class="fac">${esc(p.FACILITY)}</td>` +
      `<td class="n">${esc(p.EVENTS)}</td><td class="pts">${esc(p.POINTS)}</td></tr>`).join("") +
    `</tbody></table>`;

  const render = () => {
    if (!players.length) { board.innerHTML = '<p class="msg">Standings coming soon.</p>'; pageEl.textContent = ""; return; }
    const perCol = Math.min(MAX_PER_COL, Math.ceil(players.length / 2));
    const perPage = perCol * 2;
    const pages = Math.ceil(players.length / perPage);
    page %= pages;
    const slice = players.slice(page * perPage, page * perPage + perPage);
    // Row height: share the space left under the header row between perCol rows.
    const avail = board.clientHeight || window.innerHeight * 0.7;
    document.documentElement.style.setProperty("--row", `${Math.min(avail / (perCol + 1), window.innerHeight * 0.06)}px`);
    board.innerHTML = table(slice.slice(0, perCol)) + (slice.length > perCol ? table(slice.slice(perCol)) : "<div></div>");
    pageEl.textContent = pages > 1 ? `Page ${page + 1} of ${pages}` : "";
    clearTimeout(pager);
    if (pages > 1) pager = setTimeout(() => { page++; render(); }, PAGE_MS);
  };

  const load = async () => {
    try {
      players = read(await tab(URL_BASE, SEASON_GID));
      page = 0;
      updated.textContent = "Updated " + new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      render();
    } catch (err) {
      console.warn("TV standings: sheet not available, keeping what is on screen.", err);
      if (!players.length) board.innerHTML = '<p class="msg">Standings loading…</p>';
    }
  };

  load();
  setInterval(load, REFRESH_MS);
  window.addEventListener("resize", render);
})();
