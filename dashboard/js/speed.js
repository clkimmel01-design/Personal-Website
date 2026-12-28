// Student dashboard: Driver Speed (Tracking). One number per session: the fastest club speed.
// The cruising speed test (average of 5 normal drives) comes first, then again after speed sessions 8, 16, 24...
// Table and rules: supabase/speed-sessions.sql
(async function () {
  "use strict";
  var P = window.Portal;
  if (!P || !P.configured) return;
  var sb = P.client;
  var body = document.getElementById("sp-body");
  if (!body) return;

  var s = await sb.auth.getSession();
  var session = s && s.data && s.data.session;
  if (!session) return;

  // ---------- Caleb's rules. Change the numbers here. ----------
  var EVERY = 8;            // cruising speed test at the start, then after every 8 speed sessions
  var TEST_SWINGS = 5;      // normal drives in the cruising speed test
  var BALLS = 20;           // hit at least this many
  var REST_SECONDS = 120;   // rest after slowing down two swings in a row
  var MIN = 20, MAX = 170;  // same limits as supabase/speed-sessions.sql
  var CHART_POINTS = 24;    // newest entries on the chart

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

  // ---------- Who ----------
  var who = await Promise.all([
    get(sb.from("profiles").select("role").eq("id", session.user.id).maybeSingle()),
    get(sb.from("students").select("id, first_name, last_name").order("first_name"))
  ]);
  var isCoach = Boolean(who[0].data && who[0].data.role === "coach");
  var students = who[1].data || [];
  var sel = document.getElementById("student-select");
  // The coach always chooses the golfer, so a speed can't land with the wrong one by accident.
  var coachPick = students.length === 1 ? students[0].id : "";
  var flash = "", loadNo = 0;

  function currentId() {
    if (isCoach) return coachPick;
    return (sel && sel.value) || (students[0] ? students[0].id : "");
  }

  // ---------- Rest timer. It runs off the clock, so locking the phone doesn't slow it down. ----------
  var restEnds = 0, restTick = null;
  function drawRest() {
    var btn = $("#sp-rest"), out = $("#sp-left"), said = $("#sp-said");
    if (!btn) return;
    var left = Math.ceil((restEnds - Date.now()) / 1000);
    if (restEnds && left > 0) {
      btn.textContent = "Stop the timer";
      out.textContent = Math.floor(left / 60) + ":" + ("0" + left % 60).slice(-2);
      return;
    }
    clearInterval(restTick); restTick = null;
    btn.textContent = "Start a 2 minute rest";
    out.textContent = "";
    if (restEnds) {
      restEnds = 0;
      said.textContent = "Rest is over. Swing fast again.";
      if (navigator.vibrate) navigator.vibrate([300, 150, 300]);
    }
  }
  function toggleRest() {
    if (restEnds) { restEnds = 0; $("#sp-said").textContent = ""; drawRest(); return; }
    restEnds = Date.now() + REST_SECONDS * 1000;
    $("#sp-said").textContent = "Resting.";
    restTick = setInterval(drawRest, 250);
    drawRest();
  }

  // ---------- Is a cruising speed test due? (rows are newest first) ----------
  // Counts all speed sessions, so a late test doesn't move the next one: it stays on 8, 16, 24.
  function testDue(rows) {
    var i = rows.findIndex(function (r) { return r.kind === "cruise"; });
    if (i === -1) return true;
    return Math.floor(only(rows, "speed").length / EVERY) > Math.floor(only(rows.slice(i), "speed").length / EVERY);
  }
  function only(rows, kind) { return rows.filter(function (r) { return r.kind === kind; }); }
  function best(rows) { return rows.reduce(function (b, r) { return Math.max(b, r.mph); }, 0); }

  // ---------- Pieces of the page ----------
  function picker() {
    if (!isCoach) return "";
    return '<div class="student-pick"><label for="sp-student">Golfer</label><select id="sp-student"><option value="">Choose a golfer</option>' +
      students.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === coachPick ? " selected" : "") + ">" + esc(fullName(x)) + "</option>"; }).join("") + "</select></div>";
  }
  function sessionHtml(rows, cruise) {
    var due = testDue(rows), count = only(rows, "speed").length, first = !only(rows, "cruise").length;
    var html = "<h2>" + (cruise ? "Cruising speed test" : "Speed session " + (count + 1)) + "</h2>";
    html += cruise
      ? "<p>" + (first ? "Do this first. It shows where you are starting from." : "You’ve done " + count + " speed sessions. See if your normal swing got faster.") + '</p><ol class="sp-rules"><li>Hit ' + TEST_SWINGS + " drivers with your normal swing.</li><li>Type the club speed of each one. We work out the average.</li></ol>"
      : '<ol class="sp-rules"><li>Warm up. Then swing your driver as fast as you can.</li><li>Hit at least ' + BALLS + " balls.</li><li>If you slow down 2 swings in a row, rest for 2 minutes. Then keep going.</li></ol>" +
        '<div class="sp-rest"><button type="button" class="btn btn-ghost" id="sp-rest">Start a 2 minute rest</button><span id="sp-left" class="sp-left" role="timer"></span><span id="sp-said" role="status"></span></div>';
    function box(id, label) { return '<input id="' + id + '" class="pr-input" type="text" inputmode="decimal" maxlength="5" autocomplete="off"' + (label ? ' aria-label="' + label + '"' : "") + ">"; }
    var five = "";
    for (var i = 1; i <= TEST_SWINGS; i++) five += box("sp-n" + i, "Swing " + i + " club speed in mph");
    html += '<form id="sp-form" class="sp-form" novalidate>' + (cruise
      ? '<fieldset class="sp-five"><legend>Club speed, mph</legend><div>' + five + '</div><p id="sp-avg" role="status">Average: –</p></fieldset>'
      : '<div><label for="sp-mph">Fastest club speed</label><span class="sp-mph">' + box("sp-mph") + "<span>mph</span></span></div>") +
      '<div><label for="sp-date">Date</label><input id="sp-date" class="pr-input" type="date" min="2020-01-01" max="' + today() + '" value="' + today() + '"></div>' +
      '<button type="submit" class="btn">Save</button></form><p class="portal-msg" id="sp-msg" role="status" aria-live="polite" hidden></p>';
    if (due) html += '<p><button type="button" class="link-btn" id="sp-swap">' + (cruise ? "Do a speed session instead" : "Back to the cruising speed test") + "</button></p>";
    return '<section class="sp-session">' + html + "</section>";
  }
  function factsHtml(rows) {
    var sp = only(rows, "speed"), cr = only(rows, "cruise");
    if (!rows.length) return "";
    function fact(name, n, small) { return "<div><dt>" + name + "</dt><dd>" + (n === null ? "&ndash;" : n + " <small>mph</small>") + "</dd>" + (small ? "<dd class=\"sp-small\">" + small + "</dd>" : "") + "</div>"; }
    function change(list) {
      if (list.length < 2) return "";
      var d = round1(list[0].mph - list[list.length - 1].mph);
      return d === 0 ? "Same as your first" : Math.abs(d) + " mph " + (d > 0 ? "faster" : "slower") + " than your first";
    }
    return '<dl class="sp-facts">' + fact("Fastest ever", sp.length ? best(sp) : null, "") +
      fact("Latest session", sp.length ? sp[0].mph : null, change(sp)) + fact("Cruising speed", cr.length ? cr[0].mph : null, change(cr)) + "</dl>";
  }

  // Both lines are club speed in mph on one scale. Circles are max speed, diamonds are cruising speed.
  function chartHtml(rows) {
    var list = rows.slice(0, CHART_POINTS).reverse();
    if (only(list, "speed").length < 2) return "";
    var W = window.innerWidth < 600 ? 360 : 680, H = 240, L = 40, R = 16, T = 16, B = 30;
    var all = list.map(function (r) { return r.mph; });
    var lo = Math.floor((Math.min.apply(null, all) - 1) / 5) * 5, hi = Math.ceil((Math.max.apply(null, all) + 1) / 5) * 5;
    var step = hi - lo > 40 ? 20 : hi - lo > 15 ? 10 : 5, grid = "";
    lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
    function x(i) { return round1(L + 8 + i / (list.length - 1) * (W - L - R - 16)); }
    function y(n) { return round1(T + (hi - n) / (hi - lo) * (H - T - B)); }
    for (var g = lo; g <= hi; g += step) grid += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(g) + '" y2="' + y(g) + '" stroke="#dfe3de"/><text x="' + (L - 8) + '" y="' + (y(g) + 5) + '" text-anchor="end">' + g + "</text>";
    function line(kind, dash) {
      var pts = [];
      list.forEach(function (r, i) { if (r.kind === kind) pts.push(x(i) + "," + y(r.mph)); });
      return '<polyline points="' + pts.join(" ") + '" fill="none" stroke="' + (dash ? "#56605a" : "#1A3E24") + '" stroke-width="2"' + (dash ? ' stroke-dasharray="5 5"' : "") + "/>";
    }
    var marks = list.map(function (r, i) {
      var a = x(i), b = y(r.mph);
      return "<g><title>" + esc(day(r.practiced_on, true)) + ": " + r.mph + " mph" + (r.kind === "cruise" ? ", cruising speed" : "") + '</title><circle cx="' + a + '" cy="' + b + '" r="14" fill="transparent"/>' +
        (r.kind === "cruise" ? '<path d="M' + a + " " + (b - 7) + "l7 7-7 7-7-7z\" fill=\"#fff\" stroke=\"#56605a\" stroke-width=\"2\"/>" : '<circle cx="' + a + '" cy="' + b + '" r="5" fill="#1A3E24" stroke="#fff" stroke-width="2"/>') + "</g>";
    }).join("");
    var hasCruise = only(list, "cruise").length > 0;
    return '<h2>Your speed over time</h2><svg class="sp-chart" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Club speed in miles per hour, oldest to newest. Every number is in the list below.">' + grid + (hasCruise ? line("cruise", true) : "") + line("speed", false) + marks +
      '<text x="' + L + '" y="' + (H - 6) + '">' + esc(day(list[0].practiced_on)) + '</text><text x="' + (W - R) + '" y="' + (H - 6) + '" text-anchor="end">' + esc(day(list[list.length - 1].practiced_on)) + "</text></svg>" +
      (hasCruise ? '<p class="sp-key"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5" fill="#1A3E24"/></svg>Fastest speed <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2l6 6-6 6-6-6z" fill="#fff" stroke="#56605a" stroke-width="2"/></svg>Cruising speed</p>' : "");
  }
  function listHtml(rows) {
    if (!rows.length) return "";
    var top = best(only(rows, "speed"));
    return '<h2>Every session</h2><ul class="sp-list">' + rows.map(function (r) {
      var isBest = r.kind === "speed" && r.mph === top;
      return "<li><span>" + esc(day(r.practiced_on, true)) + "<small>" + (r.kind === "cruise" ? "Cruising speed" : "Max speed") + '</small></span><b>' + (isBest ? '<span class="sc-best">' + r.mph + '<span class="sr-only"> (best)</span></span>' : r.mph) +
        '</b><button type="button" class="link-btn" data-remove="' + esc(r.id) + '" aria-label="Remove ' + r.mph + " mph from " + esc(day(r.practiced_on)) + '">Remove</button></li>';
    }).join("") + '</ul><p class="sp-note">Circled is your best.</p>';
  }

  // ---------- Page ----------
  async function load() {
    var no = ++loadNo, sid = currentId();
    if (!sid) {
      body.innerHTML = picker() + '<h1>Driver Speed</h1><p class="dash-lead">' + (who[1].failed ? "We can’t load this right now. Try reloading the page."
        : isCoach ? (students.length ? "Choose a golfer to see their speed and add a session." : 'Add your first student. Then you can track their speed.</p><p><a class="btn" href="#students">Add a student</a>')
        : "Your account isn’t linked to a student yet. Caleb will set that up.") + "</p>";
      wirePicker();
      return;
    }
    var r = await get(sb.from("speed_sessions").select("id, practiced_on, saved_at, kind, mph").eq("student_id", sid)
      .order("practiced_on", { ascending: false }).order("saved_at", { ascending: false }).limit(500));
    if (no !== loadNo) return;
    if (r.failed) {
      body.innerHTML = picker() + '<h1>Driver Speed</h1><p class="dash-lead">We can’t load the speeds right now. Try reloading the page.</p>';
      wirePicker();
      return;
    }
    var rows = r.data.map(function (x) { return { id: x.id, practiced_on: x.practiced_on, kind: x.kind, mph: Number(x.mph) }; });
    draw(sid, rows, testDue(rows));
  }

  function wirePicker() {
    var pick = $("#sp-student");
    if (pick) pick.addEventListener("change", async function () {
      coachPick = pick.value; restEnds = 0;
      await load();
      var again = $("#sp-student"); if (again) again.focus();
    });
  }

  function draw(sid, rows, cruise) {
    body.innerHTML = picker() + "<h1>Driver Speed</h1>" + (flash ? '<p class="pr-flash" role="status">' + esc(flash) + "</p>" : "") +
      sessionHtml(rows, cruise) + factsHtml(rows) + chartHtml(rows) + listHtml(rows);
    flash = "";
    wirePicker();
    if ($("#sp-rest")) { $("#sp-rest").addEventListener("click", toggleRest); drawRest(); }
    if ($("#sp-swap")) $("#sp-swap").addEventListener("click", function () { restEnds = 0; draw(sid, rows, !cruise); $("#sp-swap").focus(); });

    function read(field) {   // a number in range, or NaN
      var text = field.value.trim().replace(",", "."), n = /^\d{1,3}(\.\d*)?$/.test(text) ? Number(text) : NaN;
      return n >= MIN && n <= MAX ? n : NaN;
    }
    var fields = Array.from(body.querySelectorAll(cruise ? ".sp-five input" : "#sp-mph"));
    function average() { return round1(fields.reduce(function (sum, x) { return sum + read(x); }, 0) / fields.length); }
    if (cruise) $("#sp-form").addEventListener("input", function () {
      var a = average(), text = "Average: " + (isNaN(a) ? "–" : a + " mph");
      if ($("#sp-avg").textContent !== text) $("#sp-avg").textContent = text;
    });

    var id = newId(), msg = $("#sp-msg");   // the same id on a second try, so a session can't be saved twice
    $("#sp-form").addEventListener("submit", async function (e) {
      e.preventDefault();
      var date = $("#sp-date"), btn = $("#sp-form [type=submit]"), bad = fields.find(function (x) { return isNaN(read(x)); }), mph = average();
      if (bad) { P.say(msg, (cruise ? "Fill in all " + TEST_SWINGS + " swings, each" : "Type a club speed") + " from " + MIN + " to " + MAX + " mph, like 98.4.", "error"); bad.focus(); return; }
      if (!date.value || !date.checkValidity()) { P.say(msg, "Pick the day you did this. It can’t be in the future.", "error"); date.focus(); return; }
      P.say(msg, "");
      P.busy(btn, true, "Saving…");
      var kind = cruise ? "cruise" : "speed";
      var r = await get(sb.from("speed_sessions").insert({ id: id, student_id: sid, practiced_on: date.value, kind: kind, mph: mph }));
      if (r.failed && r.code !== "23505") {   // 23505: the first try did get through
        P.busy(btn, false);
        P.say(msg, "Couldn’t save. Check your connection and try again. What you typed is still here.", "error");
        return;
      }
      var before = best(only(rows, "speed"));
      restEnds = 0;
      if (sid !== currentId()) return;
      flash = cruise ? "Saved. Cruising speed: " + mph + " mph."
        : before && mph > before ? "New best! " + mph + " mph is " + round1(mph - before) + " faster than your old best." : "Saved: " + mph + " mph.";
      await load();
      window.scrollTo(0, 0);
    });

    body.querySelectorAll("[data-remove]").forEach(function (b) {
      b.addEventListener("click", async function () {
        if (!b.dataset.sure) {   // first tap asks, second tap removes
          b.dataset.sure = "1"; b.textContent = "Tap again to remove"; b.removeAttribute("aria-label");
          return;
        }
        P.busy(b, true, "Removing…");
        var r = await get(sb.from("speed_sessions").delete().eq("id", b.dataset.remove));
        if (r.failed) { P.busy(b, false); b.textContent = "Couldn’t remove. Try again"; return; }
        if (sid !== currentId()) return;
        flash = "Removed.";
        await load();
      });
      b.addEventListener("blur", function () { if (b.dataset.sure && !b.disabled) { delete b.dataset.sure; b.textContent = "Remove"; } });
    });
  }

  await load();
  if (sel) sel.addEventListener("change", function () { restEnds = 0; load(); });
})();
