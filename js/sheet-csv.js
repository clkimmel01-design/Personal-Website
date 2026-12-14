/* Read tabs of a Google Sheet that is "Published to web" as CSV, in the browser.
   Used by the leaderboard pages so Caleb's Sheet is the source of truth:
   change a score in the Sheet and the page shows it (Google refreshes the
   published copy within about 5 minutes). If anything fails, the page keeps
   the scores that were built into the HTML. */
window.SheetCSV = (() => {
  // RFC 4180 CSV -> array of rows (arrays of strings).
  const parse = text => {
    const rows = [];
    let row = [], cell = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') {
          if (text[i + 1] === '"') { cell += '"'; i++; } else q = false;
        } else cell += c;
      } else if (c === '"') q = true;
      else if (c === ",") { row.push(cell); cell = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(cell); rows.push(row); row = []; cell = "";
      } else cell += c;
    }
    if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
    return rows.map(r => r.map(v => v.trim()));
  };

  // Fetch one published tab by its gid. Rejects on network error, a non-200
  // answer, a timeout, or an HTML page (e.g. the sheet was unpublished).
  const tab = async (base, gid, ms = 10000) => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), ms);
    try {
      const r = await fetch(`${base}?gid=${gid}&single=true&output=csv`, { signal: ctl.signal, cache: "no-store" });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const text = await r.text();
      if (/^\s*</.test(text)) throw new Error("not CSV");
      return parse(text);
    } finally { clearTimeout(timer); }
  };

  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // Same table markup the Python build scripts write.
  const table = (cols, rows, numCols = [], rowClass = () => "", cellClass = () => []) => {
    const th = cols.map(([c, lbl]) => `<th${numCols.includes(c) ? " class=n" : ""}>${esc(lbl)}</th>`).join("");
    const body = rows.map(r => {
      const tds = cols.map(([c]) => {
        const v = r[c] ?? "";
        const cls = [...(numCols.includes(c) ? ["n"] : []), ...cellClass(c, v)];
        return `<td${cls.length ? ` class="${cls.join(" ")}"` : ""}>${esc(v)}</td>`;
      }).join("");
      const rc = rowClass(r);
      return `<tr${rc ? ` class="${rc}"` : ""}>${tds}</tr>`;
    }).join("\n");
    return `<div class="scroll"><table class="lb"><thead><tr>${th}</tr></thead><tbody>\n${body}\n</tbody></table></div>`;
  };

  return { parse, tab, esc, table };
})();
