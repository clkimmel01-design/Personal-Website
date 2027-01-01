// Student dashboard: Putting Test (Tracking). 18 putts from random distances, every hole a par 2.
// Rules are from Caleb's Google Sheet "Putting test rules". Table: supabase/putting-tests.sql
// Two ways to record it, as in the sheet: hole by hole (Putting Advanced) or just the totals (Putting Simple).
(async function () {
  "use strict";
  var P = window.Portal;
  if (!P || !P.configured) return;
  var sb = P.client;
  var body = document.getElementById("pt-body");
  if (!body) return;

  var s = await sb.auth.getSession();
  var session = s && s.data && s.data.session;
  if (!session) return;

  // ---------- Caleb's rules. Change the numbers here. ----------
  var HOLES = 18;
  var LOW = 5, HIGH = 15, TARGET = -9;   // the recommended distances, and the target that goes with them
  var FT_MIN = 1, FT_MAX = 100;          // same limits as supabase/putting-tests.sql
  var NEEDS = 5;                         // misses needed before the speed score counts
  var CHART_POINTS = 12;

  // ---------- Small helpers ----------
  function esc(t) {
    return String(t === undefined || t === null ? "" : t).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function $(sel) { return body.querySelector(sel); }
  function day(d, year) { return new Date(d + "T12:00:00").toLocaleDateString(undefined, year ? { month: "short", day: "numeric", year: "numeric" } : { month: "short", day: "numeric" }); }
  function today() { var d = new Date(); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function fullName(st) { return st.first_name + (st.last_name ? " " + st.last_name : ""); }
  function round1(n) { return Math.round(n * 10) / 10; }
  function toPar(n) { return n === 0 ? "E" : n > 0 ? "+" + n : "−" + -n; }
  function whole(text) { text = text.trim(); return /^\d{1,4}$/.test(text) ? Number(text) : NaN; }
  function toParIn(text) {   // "-5", "+2", "E" or "0"
    text = text.trim().replace(/[−–]/g, "-");
    return /^e$/i.test(text) ? 0 : /^[+-]?\d{1,3}$/.test(text) ? Number(text) : NaN;
  }
  function many(n, word) { return n + " " + word + (n === 1 ? "" : "s"); }
  function newId() {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, function (c) {
      return (c ^ window.crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16);
    });
  }
  async function get(query) {
    try { var r = await query; return r.error ? { failed: true, code: r.error.code, data: null } : { failed: false, data: r.data }; }
    catch (e) { return { failed: true, data: null }; }
  }

  // The same formula as the sheet, so a round number gives the same 18 distances in both places.
  function distance(round, hole, low, high) {
    var x = Math.sin(round * 12.9898 + hole * 78.233) * 43758.5453;
    return low + Math.floor((x - Math.floor(x)) * (high - low + 1));
  }

  // ---------- Results, worked out the way the Putting Results tab does ----------
  // A hole: { ft, putts, speed (feet past the hole, minus is short), end "S" or "L" (no feet typed), side "L" or "R" }
  function endOf(h) { return h.end || (h.speed < 0 ? "S" : h.speed > 0 ? "L" : ""); }
  function count(list, test) { return list.filter(test).length; }
  function tally(holes) {
    return {
      played: holes.length,
      toPar: holes.reduce(function (n, h) { return n + h.putts - 2; }, 0),
      ones: count(holes, function (h) { return h.putts === 1; }),
      threes: count(holes, function (h) { return h.putts >= 3; })
    };
  }
  function speeds(holes) {
    var v = holes.filter(function (h) { return typeof h.speed === "number"; }).map(function (h) { return h.speed; }).sort(function (a, b) { return a - b; });
    function sum(list) { return list.reduce(function (a, b) { return a + b; }, 0); }
    function size(list) { return sum(list.map(Math.abs)) / list.length; }
    var mid = v.slice(1, -1), mean = sum(v) / v.length;   // the shortest and the longest are thrown out
    return {
      n: v.length, low: v[0], high: v[v.length - 1],
      score: v.length < NEEDS ? null : size(mid),
      lean: v.length < NEEDS ? null : sum(mid) / mid.length,
      all: v.length ? size(v) : null,
      spread: v.length < 2 ? null : Math.sqrt(sum(v.map(function (n) { return (n - mean) * (n - mean); })) / (v.length - 1))
    };
  }
  function shortLong(n) {
    n = round1(n);
    return n === 0 ? "0 ft" : Math.abs(n) + " ft " + (n < 0 ? "short" : "long");
  }

  // ---------- Who ----------
  var who = await Promise.all([
    get(sb.from("profiles").select("role").eq("id", session.user.id).maybeSingle()),
    get(sb.from("students").select("id, first_name, last_name").order("first_name"))
  ]);
  var isCoach = Boolean(who[0].data && who[0].data.role === "coach");
  var students = who[1].data || [];
  var sel = document.getElementById("student-select");
  // The coach always chooses the golfer, so a test can't land with the wrong one by accident.
  var coachPick = students.length === 1 ? students[0].id : "";
  var rows = [], failed = false, flash = "", loadNo = 0, showTotals = false;
  function currentId() {
    if (isCoach) return coachPick;
    return (sel && sel.value) || (students[0] ? students[0].id : "");
  }
  function nameOf(sid) { var st = students.find(function (x) { return x.id === sid; }); return st ? st.first_name : ""; }

  // ---------- The test in progress. Kept on this device, so a locked phone or a reload can't lose it. ----------
  var KEY = "pt-draft-" + session.user.id, draft = null;
  try { draft = JSON.parse(window.localStorage.getItem(KEY)); } catch (e) { draft = null; }
  if (draft && !(Array.isArray(draft.holes) && draft.holes.length === HOLES && nameOf(draft.studentId))) draft = null;
  function keep() {
    try {
      if (draft) window.localStorage.setItem(KEY, JSON.stringify(draft));
      else window.localStorage.removeItem(KEY);
    } catch (e) { /* private browsing: it still works until the page is closed */ }
  }

  async function load() {
    var no = ++loadNo, sid = currentId();
    failed = false;
    if (!sid) { rows = []; return true; }
    var r = await get(sb.from("putting_tests").select("id, played_on, saved_at, low_ft, high_ft, target, round_no, holes, to_par, one_putts, three_putts").eq("student_id", sid)
      .order("played_on", { ascending: false }).order("saved_at", { ascending: false }).limit(300));
    if (no !== loadNo) return false;   // a newer request has started
    failed = r.failed;
    rows = r.data || [];
    return true;
  }
  function sameRange(a) { return function (b) { return a.low_ft === b.low_ft && a.high_ft === b.high_ft; }; }
  function feet(r) { return r.low_ft === r.high_ft ? r.low_ft + " ft" : r.low_ft + " to " + r.high_ft + " ft"; }
  function nextRound(low, high) {   // the first number not used yet at these distances
    return rows.filter(sameRange({ low_ft: low, high_ft: high })).reduce(function (n, r) { return Math.max(n, r.round_no || 0); }, 0) + 1;
  }

  // ---------- Main page ----------
  function picker() {
    if (!isCoach) return "";
    return '<div class="student-pick"><label for="pt-student">Golfer</label><select id="pt-student"><option value="">Choose a golfer</option>' +
      students.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === coachPick ? " selected" : "") + ">" + esc(fullName(x)) + "</option>"; }).join("") + "</select></div>";
  }
  function wirePicker() {
    var pick = $("#pt-student");
    if (pick) pick.addEventListener("change", async function () {
      coachPick = pick.value;
      if (await load()) main();
      var again = $("#pt-student"); if (again) again.focus();
    });
  }
  function box(id, label, value, extra) {
    return '<div><label for="' + id + '">' + label + '</label><input id="' + id + '" class="pr-input pt-box" type="text" maxlength="4" autocomplete="off" inputmode="' + (extra || "numeric") + '" value="' + esc(value) + '"></div>';
  }
  function startHtml() {
    if (draft) {
      var done = count(draft.holes, function (h) { return h.putts; });
      return '<section class="sp-session"><div class="bs-resume"><p><b>Test in progress' + (isCoach || students.length > 1 ? ": " + esc(nameOf(draft.studentId)) : "") + "</b><br>" + (done === HOLES ? "All 18 holes done. Save it." : "Hole " + (done + 1) + " of " + HOLES) + '</p><div class="bs-row"><a class="btn" href="#putting/play">Keep going</a><button type="button" class="link-btn" id="pt-discard">Discard it</button></div></div></section>';
    }
    if (showTotals) return '<section class="sp-session"><h2>Type in your totals</h2><form id="pt-totals" class="sp-form" novalidate>' +
      box("pt-low", "Shortest (ft)", LOW) + box("pt-high", "Longest (ft)", HIGH) + '<span class="pt-break"></span>' + box("pt-score", "Score to par", "", "text") + box("pt-ones", "1-putts", "") + box("pt-threes", "3-putts", "") +
      '<div><label for="pt-date">Date</label><input id="pt-date" class="pr-input" type="date" min="2020-01-01" max="' + today() + '" value="' + today() + '"></div>' +
      '<button type="submit" class="btn">Save</button></form><p class="sp-note">Under par is a minus, like -5. Even par is 0. Count 3 putts or more as a 3-putt.</p><p class="portal-msg" id="pt-msg" role="status" aria-live="polite" hidden></p><p><button type="button" class="link-btn" id="pt-swap">Record it hole by hole instead</button></p></section>';
    return '<section class="sp-session"><h2>Start a test</h2><ol class="sp-rules"><li>We give you 18 distances. Play them in order with one ball.</li><li>Putt from a new spot around the hole each time.</li><li>Putt until the ball is in the hole. No gimmes and no do-overs.</li></ol>' +
      '<form id="pt-start" novalidate><p class="op-lead"><b>' + LOW + " to " + HIGH + " feet.</b> Target: " + -TARGET + " under par (" + (HOLES * 2 + TARGET) + ' putts).</p><details class="op-setup" id="pt-more"><summary>Change the distances</summary><div class="sp-form">' +
      box("pt-low", "Shortest (ft)", LOW) + box("pt-high", "Longest (ft)", HIGH) + box("pt-round", "Round number", nextRound(LOW, HIGH)) + box("pt-target", "Target to par", TARGET, "text") +
      '</div><p class="sp-note">The same round number gives you the same 18 distances again. Distances can be ' + FT_MIN + " to " + FT_MAX + " feet. The target can be blank.</p></details>" +
      '<button type="submit" class="btn">Start the test</button></form><p class="portal-msg" id="pt-msg" role="status" aria-live="polite" hidden></p><p><button type="button" class="link-btn" id="pt-swap">I already played. Just type in my totals</button></p></section>';
  }
  function factsHtml() {
    if (!rows.length) return "";
    var now = rows[0], same = rows.filter(sameRange(now)), best = Math.min.apply(null, same.map(function (r) { return r.to_par; }));
    function fact(name, n, small) { return "<div><dt>" + name + "</dt><dd>" + n + '</dd><dd class="sp-small">' + small + "</dd></div>"; }
    return '<dl class="sp-facts">' + fact("Latest score", toPar(now.to_par), feet(now)) + fact("Best score", toPar(best), "From " + feet(now)) +
      fact("Latest 1-putts", now.one_putts, many(now.three_putts, "three-putt")) + "</dl>";
  }
  // Only tests from the same distances as the newest one, so the line compares fairly.
  function chartHtml() {
    if (!rows.length) return "";
    var list = rows.filter(sameRange(rows[0])).slice(0, CHART_POINTS).reverse();
    if (list.length < 2) return "";
    var W = window.innerWidth < 600 ? 360 : 680, H = 220, L = 44, R = 16, T = 16, B = 30, goal = rows[0].target, grid = "";
    var all = list.map(function (r) { return r.to_par; }).concat(goal === null ? [] : [goal]);
    var lo = Math.min.apply(null, all) - 1, hi = Math.max.apply(null, all) + 1, step = Math.ceil((hi - lo) / 5);
    lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
    function x(i) { return round1(L + 8 + i / (list.length - 1) * (W - L - R - 16)); }
    function y(n) { return round1(T + (hi - n) / (hi - lo) * (H - T - B)); }
    for (var g = lo; g <= hi; g += step) grid += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(g) + '" y2="' + y(g) + '" stroke="#dfe3de"/><text x="' + (L - 8) + '" y="' + (y(g) + 5) + '" text-anchor="end">' + toPar(g) + "</text>";
    return "<h2>Your score over time</h2><svg class=\"sp-chart\" viewBox=\"0 0 " + W + " " + H + '" role="img" aria-label="Score to par, oldest to newest. Lower is better. Every score is in the list below.">' + grid +
      (goal === null ? "" : '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(goal) + '" y2="' + y(goal) + '" stroke="#56605a" stroke-width="2" stroke-dasharray="5 5"/>') +
      '<polyline points="' + list.map(function (r, i) { return x(i) + "," + y(r.to_par); }).join(" ") + '" fill="none" stroke="#1A3E24" stroke-width="2"/>' +
      list.map(function (r, i) { return "<g><title>" + esc(day(r.played_on, true)) + ": " + toPar(r.to_par) + '</title><circle cx="' + x(i) + '" cy="' + y(r.to_par) + '" r="5" fill="#1A3E24" stroke="#fff" stroke-width="2"/></g>'; }).join("") +
      '<text x="' + L + '" y="' + (H - 6) + '">' + esc(day(list[0].played_on)) + '</text><text x="' + (W - R) + '" y="' + (H - 6) + '" text-anchor="end">' + esc(day(list[list.length - 1].played_on)) + '</text></svg><p class="sp-note pt-gap">' + feet(rows[0]) + " tests. Lower is better." + (goal === null ? "" : " The dashed line is the target, " + toPar(goal) + ".") + "</p>";
  }
  function listHtml() {
    if (!rows.length) return "";
    var circled = false;
    return '<h2>Every test</h2><ul class="sp-list">' + rows.map(function (r) {
      var same = rows.filter(sameRange(r)), best = same.length > 1 && same.every(function (x) { return r.to_par <= x.to_par; });
      circled = circled || best;
      var inner = esc(day(r.played_on, true)) + "<small>" + feet(r) + ". " + many(r.one_putts, "one-putt") + ", " + many(r.three_putts, "three-putt") + "</small>";
      return "<li><span>" + inner + "</span><b>" + (best ? '<span class="sc-best">' + toPar(r.to_par) + '<span class="sr-only"> (best)</span></span>' : toPar(r.to_par)) + "</b>" +
        '<a class="pt-see" href="#putting/see/' + esc(r.id) + '" aria-label="See the test from ' + esc(day(r.played_on)) + '">See it</a></li>';
    }).join("") + "</ul>" + (circled ? '<p class="sp-note">Circled is the best from those distances.</p>' : "");
  }
  function main() {
    var sid = currentId(), title = "<h1>Putting Test</h1>";
    if (!sid) {
      body.innerHTML = picker() + title + '<p class="dash-lead">' + (who[1].failed ? "We can’t load this right now. Try reloading the page."
        : isCoach ? (students.length ? "Choose a golfer to see their scores and add a test." : 'Add your first student. Then you can track their putting.</p><p><a class="btn" href="#students">Add a student</a>')
        : "Your account isn’t linked to a student yet. Caleb will set that up.") + "</p>";
      wirePicker();
      return;
    }
    if (failed) {
      body.innerHTML = picker() + title + '<p class="dash-lead">We can’t load the scores right now. Try reloading the page.</p>' + (draft ? startHtml() : "");
    } else {
      body.innerHTML = picker() + title + '<p class="dash-lead">18 putts from random distances. Every hole is a par 2.</p>' +
        (flash ? '<p class="pr-flash" role="status">' + esc(flash) + "</p>" : "") + startHtml() + factsHtml() + chartHtml() + listHtml();
      flash = "";
    }
    wirePicker();
    wireStart(sid);
  }

  function range(msg) {   // the two distances, or null with a message
    var low = whole($("#pt-low").value), high = whole($("#pt-high").value);
    var bad = !(low >= FT_MIN && low <= FT_MAX) ? "#pt-low" : !(high >= FT_MIN && high <= FT_MAX) ? "#pt-high" : "";
    if (bad) {
      if ($("#pt-more")) $("#pt-more").open = true;
      P.say(msg, "Distances are whole feet, from " + FT_MIN + " to " + FT_MAX + ".", "error"); $(bad).focus(); return null;
    }
    return { low: Math.min(low, high), high: Math.max(low, high) };
  }
  function targetFor(r) { return r.low === LOW && r.high === HIGH ? TARGET : null; }

  function wireStart(sid) {
    var msg = $("#pt-msg");
    if ($("#pt-discard")) $("#pt-discard").addEventListener("click", function () {
      var b = $("#pt-discard");
      if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Tap again to discard"; return; }
      draft = null; keep(); main();
    });
    if ($("#pt-swap")) $("#pt-swap").addEventListener("click", function () { showTotals = !showTotals; main(); $("#pt-swap").focus(); });

    if ($("#pt-start")) {
      var typed = {};   // a number the golfer typed is never replaced
      ["#pt-round", "#pt-target"].forEach(function (q) { $(q).addEventListener("input", function () { typed[q] = true; }); });
      ["#pt-low", "#pt-high"].forEach(function (q) {
        $(q).addEventListener("input", function () {
          var a = whole($("#pt-low").value), b = whole($("#pt-high").value);
          if (isNaN(a) || isNaN(b)) return;
          if (!typed["#pt-round"]) $("#pt-round").value = nextRound(Math.min(a, b), Math.max(a, b));
          if (!typed["#pt-target"]) $("#pt-target").value = targetFor({ low: a, high: b }) === null ? "" : TARGET;
        });
      });
      $("#pt-start").addEventListener("submit", function (e) {
        e.preventDefault();
        var r = range(msg), round = whole($("#pt-round").value), t = $("#pt-target").value.trim(), target = t ? toParIn(t) : null;
        if (!r) return;
        if (!(round >= 1)) { $("#pt-more").open = true; P.say(msg, "The round number is 1 or more.", "error"); $("#pt-round").focus(); return; }
        if (target !== null && !(target >= -HOLES && target <= HOLES * 2)) { $("#pt-more").open = true; P.say(msg, "Type the target like -9, or leave it blank.", "error"); $("#pt-target").focus(); return; }
        draft = { id: newId(), studentId: sid, low: r.low, high: r.high, round: round, target: target, at: 0, holes: [] };
        for (var i = 1; i <= HOLES; i++) draft.holes.push({ ft: distance(round, i, r.low, r.high) });
        keep();
        window.location.hash = "#putting/play";
      });
    }

    if ($("#pt-totals")) {
      var id = newId();   // the same id on a second try, so a test can't be saved twice
      $("#pt-totals").addEventListener("submit", async function (e) {
        e.preventDefault();
        var r = range(msg);
        if (!r) return;
        var score = toParIn($("#pt-score").value), ones = whole($("#pt-ones").value), threes = whole($("#pt-threes").value), date = $("#pt-date");
        function no(text, q) { P.say(msg, text, "error"); $(q).focus(); }
        if (isNaN(score)) return no("Type your score to par, like -5. Even par is 0.", "#pt-score");
        if (isNaN(ones)) return no("Type how many 1-putts you had. 0 is fine.", "#pt-ones");
        if (isNaN(threes)) return no("Type how many 3-putts you had. 0 is fine.", "#pt-threes");
        if (ones + threes > HOLES) return no("That’s more than 18 holes. Check your 1-putts and 3-putts.", "#pt-ones");
        // Each 1-putt is 1 under and each 3-putt is at least 1 over, so the three numbers have to agree.
        if (score < threes - ones || score > threes * 7 - ones) return no("Those don’t add up. " + many(ones, "one-putt") + " and " + many(threes, "three-putt") + " is " + toPar(threes - ones) + (threes ? " or higher" : "") + ".", "#pt-score");
        if (!date.value || !date.checkValidity()) return no("Pick the day you did this. It can’t be in the future.", "#pt-date");
        P.say(msg, "");
        await save({ id: id, student_id: sid, played_on: date.value, low_ft: r.low, high_ft: r.high, target: targetFor(r), to_par: score, one_putts: ones, three_putts: threes }, $("#pt-totals [type=submit]"), msg);
      });
    }
  }

  async function save(row, btn, msg) {
    P.busy(btn, true, "Saving…");
    var r = await get(sb.from("putting_tests").insert(row));
    if (r.failed && r.code !== "23505") {   // 23505: the first try did get through
      P.busy(btn, false);
      P.say(msg, "Couldn’t save. Check your connection and try again. Nothing is lost.", "error");
      return;
    }
    var before = rows.filter(sameRange(row)).filter(function (x) { return x.id !== row.id; }), best = before.length ? Math.min.apply(null, before.map(function (x) { return x.to_par; })) : null;
    flash = best !== null && row.to_par < best ? "New best! " + toPar(row.to_par) + " beats your old best of " + toPar(best) + "."
      : row.target !== null && row.to_par <= row.target ? "Saved. You met the target with " + toPar(row.to_par) + "." : "Saved: " + toPar(row.to_par) + ".";
    if (row.holes) { draft = null; keep(); }
    showTotals = false;
    if (isCoach) coachPick = row.student_id;
    if (!(await load())) return;
    if (row.holes) window.location.replace("#putting/see/" + row.id);
    else { main(); window.scrollTo(0, 0); }
  }

  // ---------- Playing: one hole at a time ----------
  function play() {
    if (!draft) { window.location.replace("#putting"); return; }
    if (draft.at >= HOLES) return finish();
    var h = draft.holes[draft.at], done = draft.holes.filter(function (x) { return x.putts; }), missed = h.putts > 1;
    function toggle(name, value, label) { return '<button type="button" class="pt-pick" data-' + name + '="' + value + '" aria-pressed="' + ((name === "end" ? endOf(h) : h.side) === value) + '">' + label + "</button>"; }
    function putts(from, to) {
      var out = "";
      for (var n = from; n <= to; n++) out += '<button type="button" class="pt-pick" data-putts="' + n + '" aria-pressed="' + (h.putts === n) + '">' + n + "</button>";
      return out;
    }
    body.innerHTML = '<a class="ln-back" href="#putting">Back</a><p class="ln-step">' + (isCoach || students.length > 1 ? esc(nameOf(draft.studentId)) + ". " : "") + "Hole " + (draft.at + 1) + " of " + HOLES + (done.length ? ". Score " + toPar(tally(done).toPar) : "") + "</p>" +
      '<h1 tabindex="-1" class="pt-ft">' + h.ft + ' <small>feet</small></h1><h2 id="pt-q">How many putts?</h2><div class="pt-picks" role="group" aria-labelledby="pt-q">' + putts(1, 4) +
      (h.putts > 4 ? "</div><div class=\"pt-picks\">" + putts(5, 9) : '<button type="button" class="pt-pick" id="pt-five" aria-label="5 or more putts">5+</button>') + "</div>" +
      (missed ? '<section class="pt-miss"><h2>Where did your first putt stop?</h2><p>You can skip this. It shows how well you control your speed.</p>' +
        '<div class="pt-picks" role="group" aria-label="Short or long">' + toggle("end", "S", "Short") + toggle("end", "L", "Long") + '</div><div class="pt-feet"><label for="pt-speed">How many feet?</label><input id="pt-speed" class="pr-input pt-box" type="text" inputmode="decimal" maxlength="5" autocomplete="off" value="' + (typeof h.speed === "number" ? Math.abs(h.speed) : "") + '"></div>' +
        '<div class="pt-picks" role="group" aria-label="Left or right">' + toggle("side", "L", "Left") + toggle("side", "R", "Right") + "</div></section>" : "") +
      '<p class="portal-msg" id="pt-msg" role="status" aria-live="polite" hidden></p><div class="bs-row pt-nav">' + (h.putts ? '<button type="button" class="btn" id="pt-next">' + (draft.at === HOLES - 1 ? "Finish" : "Next hole") + "</button>" : "") +
      (draft.at ? '<button type="button" class="link-btn" id="pt-prev">Go back one hole</button>' : "") + "</div>";

    function redraw(focus) { keep(); var typed = $("#pt-speed") ? $("#pt-speed").value : ""; play(); if ($("#pt-speed") && typed) $("#pt-speed").value = typed; var f = focus && $(focus); if (f) f.focus(); }
    function step(by) { draft.at += by; keep(); play(); window.scrollTo(0, 0); var top = $("h1"); if (top) top.focus({ preventScroll: true }); }
    body.querySelectorAll("[data-putts]").forEach(function (b) {
      b.addEventListener("click", function () {
        h.putts = Number(b.dataset.putts);
        if (h.putts === 1) { delete h.speed; delete h.end; delete h.side; step(1); return; }   // made it: straight to the next hole
        redraw('[data-putts="' + h.putts + '"]');
      });
    });
    if ($("#pt-five")) $("#pt-five").addEventListener("click", function () { h.putts = 5; redraw('[data-putts="5"]'); });
    body.querySelectorAll("[data-end]").forEach(function (b) {
      b.addEventListener("click", function () {
        var on = endOf(h) === b.dataset.end;   // a second tap takes it off
        delete h.speed; delete h.end;
        if (!on) h.end = b.dataset.end;
        redraw('[data-end="' + b.dataset.end + '"]');
      });
    });
    body.querySelectorAll("[data-side]").forEach(function (b) {
      b.addEventListener("click", function () {
        if (h.side === b.dataset.side) delete h.side; else h.side = b.dataset.side;
        redraw('[data-side="' + b.dataset.side + '"]');
      });
    });
    // Puts the typed feet on the hole. False, with a message, when it can't be read.
    function readFeet() {
      var field = $("#pt-speed");
      if (!field) return true;
      var text = field.value.trim().replace(",", "."), end = endOf(h);
      if (!text) { if (typeof h.speed === "number") { delete h.speed; if (end) h.end = end; } return true; }
      var n = /^\d{0,3}(\.\d*)?$/.test(text) && /\d/.test(text) ? round1(Number(text)) : NaN;
      if (!(n <= 100)) { P.say($("#pt-msg"), "Type the feet as a number, like 2 or 1.5.", "error"); field.focus(); return false; }
      if (n && !end) { P.say($("#pt-msg"), "Was it short or long?", "error"); $('[data-end="S"]').focus(); return false; }
      delete h.end;
      h.speed = end === "S" && n ? -n : n;
      return true;
    }
    if ($("#pt-next")) $("#pt-next").addEventListener("click", function () { if (readFeet()) step(1); });
    if ($("#pt-prev")) $("#pt-prev").addEventListener("click", function () { if (readFeet()) step(-1); });
  }

  function finish() {
    var t = tally(draft.holes);
    body.innerHTML = '<a class="ln-back" href="#putting">Back</a><p class="ln-step">All 18 holes done</p><h1 tabindex="-1" class="pt-ft">' + toPar(t.toPar) + "</h1>" + '<p class="op-lead">' + (t.toPar + HOLES * 2) + " putts. " + targetText(t.toPar, draft.target) + "</p>" +
      '<form id="pt-save" class="sp-form" novalidate><div><label for="pt-date">Date</label><input id="pt-date" class="pr-input" type="date" min="2020-01-01" max="' + today() + '" value="' + today() + '"></div><button type="submit" class="btn">Save the test</button></form>' +
      '<p class="portal-msg" id="pt-msg" role="status" aria-live="polite" hidden></p><p><button type="button" class="link-btn" id="pt-prev">Go back to hole 18</button></p>';
    $("#pt-prev").addEventListener("click", function () { draft.at = HOLES - 1; keep(); play(); });
    $("#pt-save").addEventListener("submit", async function (e) {
      e.preventDefault();
      var date = $("#pt-date"), msg = $("#pt-msg");
      if (!date.value || !date.checkValidity()) { P.say(msg, "Pick the day you did this. It can’t be in the future.", "error"); date.focus(); return; }
      P.say(msg, "");
      await save({ id: draft.id, student_id: draft.studentId, played_on: date.value, low_ft: draft.low, high_ft: draft.high, target: draft.target, round_no: draft.round,
        holes: draft.holes, to_par: t.toPar, one_putts: t.ones, three_putts: t.threes }, $("#pt-save [type=submit]"), msg);
    });
  }
  function targetText(score, target) {
    return target === null ? "" : score <= target ? "You met the target of " + toPar(target) + "." : "Target: " + toPar(target) + ". You were " + (score - target) + " away.";
  }

  // ---------- One saved test ----------
  function see(id) {
    var r = rows.find(function (x) { return x.id === id; });
    if (!r) { body.innerHTML = '<a class="ln-back" href="#putting">Back</a><h1>Putting Test</h1><p class="dash-lead">' + (failed ? "We can’t load this test right now. Try reloading the page." : "We can’t find that test.") + "</p>"; return; }
    var html = '<a class="ln-back" href="#putting">Back</a>' + (flash ? '<p class="pr-flash" role="status">' + esc(flash) + "</p>" : "") + '<p class="ln-step">' + esc(nameOf(currentId())) + ", " + esc(day(r.played_on, true)) + ". " + feet(r) + (r.round_no ? ", round " + r.round_no : "") + "</p>" +
      '<h1 tabindex="-1" class="pt-ft">' + toPar(r.to_par) + '</h1><p class="op-lead">' + targetText(r.to_par, r.target) + '</p><dl class="sp-facts"><div><dt>Total putts</dt><dd>' + (r.to_par + HOLES * 2) + "</dd></div><div><dt>1-putts</dt><dd>" + r.one_putts + "</dd></div><div><dt>3-putts</dt><dd>" + r.three_putts + "</dd></div></dl>";
    flash = "";
    if (r.holes) html += speedHtml(r.holes) + spotsHtml(r.holes) + lengthHtml(r) + cardHtml(r.holes);
    else html += "<p>Only the totals were saved. Record a test hole by hole to see your speed control and where you miss.</p>";
    body.innerHTML = html + '<p class="pt-remove"><button type="button" class="link-btn" id="pt-remove">Remove this test</button></p>';
    var b = $("#pt-remove");
    b.addEventListener("click", async function () {
      if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Tap again to remove"; return; }   // first tap asks, second tap removes
      P.busy(b, true, "Removing…");
      var x = await get(sb.from("putting_tests").delete().eq("id", r.id));
      if (x.failed) { P.busy(b, false); b.textContent = "Couldn’t remove. Try again"; return; }
      flash = "Removed.";
      if (await load()) window.location.replace("#putting");
    });
  }
  function speedHtml(holes) {
    var v = speeds(holes), need = "Needs " + NEEDS + " misses with feet";
    if (!count(holes, function (h) { return h.putts > 1; })) return "";
    if (!v.n) return '<h2>Speed control</h2><p class="pt-gap">Type the feet on your misses next time to see your speed control.</p>';
    function line(name, value, what) { return "<div><dt>" + name + "<small>" + what + "</small></dt><dd>" + value + "</dd></div>"; }
    return '<h2>Speed control</h2><dl class="pt-lines">' +
      line("Speed control score", v.score === null ? need : round1(v.score) + " ft", "Your typical miss, short or long. Your shortest and longest putts are thrown out. Lower is better.") +
      line("Tendency", v.lean === null ? need : round1(v.lean) === 0 ? "Even" : shortLong(v.lean), "Where your putts finish on average, with the same two thrown out.") +
      line("Range", shortLong(v.low) + " to " + shortLong(v.high), "Your shortest putt to your longest putt.") +
      line("Average miss, all putts", round1(v.all) + " ft", "Every miss counted. Much higher than your score means one or two bad putts hurt you.") +
      (v.spread === null ? "" : line("Spread", round1(v.spread) + " ft", "How much your speed changes from putt to putt. Lower is steadier.")) + "</dl>";
  }
  function spotsHtml(holes) {
    var miss = holes.filter(function (h) { return h.putts > 1 && (endOf(h) || h.side); });
    if (!miss.length) return "";
    function cell(end, side, name) {
      var n = count(miss, function (h) { return endOf(h) === end && (h.side || "") === side; }), share = Math.round(n / miss.length * 100);
      return '<div class="pt-spot' + (n ? " is-on" : "") + '"><b>' + n + "</b><span>" + name + "</span>" + (n ? "<small>" + share + "%</small>" : "") + "</div>";
    }
    return '<h2>Where you miss</h2><p>Your first putt, looking from the ball to the hole.</p><div class="pt-spots">' +
      cell("L", "L", "Long left") + cell("L", "", "Long") + cell("L", "R", "Long right") + cell("", "L", "Left") + '<div class="pt-hole"><span>Hole</span></div>' + cell("", "R", "Right") +
      cell("S", "L", "Short left") + cell("S", "", "Short") + cell("S", "R", "Short right") + "</div>";
  }
  function lengthHtml(r) {
    if (r.low_ft === r.high_ft) return "";
    var mid = Math.floor((r.low_ft + r.high_ft) / 2);   // the same split as the sheet
    function row(name, list) {
      if (!list.length) return "";
      var t = tally(list), v = speeds(list);
      return '<tr><th scope="row">' + name + "</th><td>" + t.played + "</td><td>" + t.ones + "</td><td>" + t.threes + "</td><td>" + toPar(t.toPar) + "</td><td>" + (v.all === null ? "" : round1(v.all) + " ft") + "</td></tr>";
    }
    return '<h2>Short putts and long putts</h2><table class="op-tees pt-table"><thead><tr><th scope="col">Distance</th><th scope="col">Putts from here</th><th scope="col">1-putts</th><th scope="col">3-putts</th><th scope="col">To par</th><th scope="col">Avg miss</th></tr></thead><tbody>' +
      row(r.low_ft + " to " + mid + " ft", r.holes.filter(function (h) { return h.ft <= mid; })) + row(mid + 1 + " to " + r.high_ft + " ft", r.holes.filter(function (h) { return h.ft > mid; })) + "</tbody></table>";
  }
  function cardHtml(holes) {
    return '<details class="op-setup pt-card"><summary>Every hole</summary><table class="op-tees pt-table"><thead><tr><th scope="col">Hole</th><th scope="col">Distance</th><th scope="col">Putts</th><th scope="col">First putt</th></tr></thead><tbody>' + holes.map(function (h, i) {
      var end = endOf(h), where = h.putts === 1 ? "Made" : [typeof h.speed === "number" ? shortLong(h.speed) : end ? (end === "S" ? "Short" : "Long") : "", h.side ? (h.side === "L" ? "left" : "right") : ""].filter(Boolean).join(", ");
      return '<tr><th scope="row">' + (i + 1) + "</th><td>" + h.ft + " ft</td><td>" + h.putts + "</td><td>" + where.charAt(0).toUpperCase() + where.slice(1) + "</td></tr>";
    }).join("") + "</tbody></table></details>";
  }

  // ---------- Which page ----------
  function route() {
    var path = window.location.hash.replace("#", "").split("/");
    if (path[0] !== "putting") return;
    if (path[1] === "play") play();
    else if (path[1] === "see") see(path[2]);
    else main();
    window.scrollTo(0, 0);
  }
  await load();
  main();
  route();
  window.addEventListener("hashchange", route);
  if (sel) sel.addEventListener("change", async function () {
    if (!(await load())) return;
    if (/^#putting\/see/.test(window.location.hash)) window.location.replace("#putting"); else if (!/^#putting\/play/.test(window.location.hash)) main();
  });
})();
