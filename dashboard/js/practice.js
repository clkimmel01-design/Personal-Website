// Student dashboard: Practice. Builds one session at a time and saves the test score.
// Addresses: #practice (history), /profile (about your golf), /new (build), /next (repeat the last one), /session (the session in progress).
// Students and parents use it for the chosen student.
// The coach lands on every golfer's saved sessions, newest first. #practice/see/<id> opens one to read,
// #practice/golfer/<id> shows one golfer. The coach can also record a session, or try the builder without saving.
// Drills, tests and level settings are in practice-engine.js.
(async function () {
  "use strict";
  var P = window.Portal, E = window.PracticeEngine;
  if (!P || !P.configured || !E) return;
  var sb = P.client;
  var body = document.getElementById("pr-body");
  if (!body) return;

  var s = await sb.auth.getSession();
  var session = s && s.data && s.data.session;
  if (!session) return;

  // ---------- Small helpers ----------
  function esc(t) {
    return String(t === undefined || t === null ? "" : t).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function $(sel) { return body.querySelector(sel); }
  function all(sel) { return Array.prototype.slice.call(body.querySelectorAll(sel)); }
  function on(sel, fn) { all(sel).forEach(function (n) { n.addEventListener("click", function () { fn(n); }); }); }
  function day(d) { return new Date(d + "T12:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }); }
  function today() { var d = new Date(); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function fullName(st) { return st.first_name + (st.last_name ? " " + st.last_name : ""); }
  function named(list, id) { var x = list.find(function (y) { return y.id === id; }); return x ? x.name : ""; }
  function partName(row) { var p = E.partOf(row.goal, row.part); return p ? p.name : ""; }
  function goalName(row) { return named(E.GOALS, row.goal); }
  function go(path) {
    var to = "#practice" + (path ? "/" + path : "");
    if (window.location.hash === to) route(true); else window.location.hash = to;
  }
  function newId() {
    if (window.crypto.randomUUID) return window.crypto.randomUUID();
    var b = window.crypto.getRandomValues(new Uint8Array(16));
    b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128;
    var h = Array.prototype.map.call(b, function (n) { return ("0" + n.toString(16)).slice(-2); }).join("");
    return h.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
  }

  // ---------- Data ----------
  var res = await Promise.all([
    sb.from("profiles").select("role").eq("id", session.user.id).maybeSingle(),
    sb.from("students").select("id, first_name, last_name").order("first_name")
  ]);
  var isCoach = Boolean(res[0].data && res[0].data.role === "coach");
  var students = res[1].data || [];
  var sel = document.getElementById("student-select");
  var TRY = { id: "try", first_name: "Try it out" };   // coach only: nothing is saved
  var coachPick = "";                                  // coach only: "" = all golfers
  var tryProfile = null;
  var profile = null, rows = [], speeds = [], failed = false, noSpeeds = false, loadNo = 0, flash = "", lastSeen = "";
  var COACH_ROWS = 100;      // newest entries on the coach's list of all golfers
  var COLS = "id, student_id, created_at, practiced_on, goal, part, minutes, place, used_trackman, level, session, test_key, test_result, test_score, habits, note";

  function currentId() {
    if (isCoach) return coachPick;
    return (sel && sel.value) || (students[0] ? students[0].id : "");
  }
  function studentById(id) { return isCoach && id === TRY.id ? TRY : students.find(function (x) { return x.id === id; }); }
  function showName() { return isCoach || students.length > 1; }

  async function load() {
    var no = ++loadNo, sid = currentId();
    failed = noSpeeds = false; speeds = [];
    if (isCoach && sid !== TRY.id) return loadCoach(no, sid);
    if (!sid || sid === TRY.id) { profile = sid ? tryProfile : null; rows = []; return true; }
    var r;
    try {
      r = await Promise.all([
        sb.from("practice_profiles").select("level, typical_score, weekly_hours, places, improve_on, long_term_goal").eq("student_id", sid).maybeSingle(),
        sb.from("practice_sessions").select(COLS)
          .eq("student_id", sid).order("practiced_on", { ascending: false }).order("created_at", { ascending: false }).limit(300)
      ]);
    } catch (e) { r = [{ error: e }, { error: e }]; }
    if (no !== loadNo) return false;   // a newer request has started
    failed = Boolean(r[0].error || r[1].error);
    profile = r[0].data || null;
    rows = r[1].data || [];
    return true;
  }

  // The coach's list: saved sessions and driver speeds, for one golfer or for all of them.
  async function loadCoach(no, sid) {
    function newest(table, cols, stamp) {
      var q = sb.from(table).select(cols);
      if (sid) q = q.eq("student_id", sid);
      return q.order("practiced_on", { ascending: false }).order(stamp, { ascending: false }).limit(sid ? 300 : COACH_ROWS);
    }
    async function get(query) { try { return await query; } catch (e) { return { error: e }; } }
    var r = await Promise.all([
      get(newest("practice_sessions", COLS, "created_at")),
      get(newest("speed_sessions", "student_id, practiced_on, saved_at, kind, mph", "saved_at")),
      sid ? get(sb.from("practice_profiles").select("level, typical_score, weekly_hours, places, improve_on, long_term_goal").eq("student_id", sid).maybeSingle()) : { data: null }
    ]);
    if (no !== loadNo) return false;
    failed = Boolean(r[0].error || r[2].error || res[1].error);
    noSpeeds = Boolean(r[1].error);   // the sessions still show when only the speeds can't load
    rows = r[0].data || [];
    speeds = r[1].data || [];
    profile = r[2].data || null;
    return true;
  }

  // ---------- The session in progress. Kept on this device, so a reload, a lost signal or
  // being signed out while you practice can't lose it. ----------
  var KEY = "pr-draft-" + session.user.id;
  var draft = null;
  try { draft = JSON.parse(window.localStorage.getItem(KEY)); } catch (e) { draft = null; }
  if (draft && !(draft.input && Array.isArray(draft.blocks) && draft.test && Array.isArray(draft.habits) && studentById(draft.studentId))) draft = null;

  function keep() {
    try {
      if (draft) window.localStorage.setItem(KEY, JSON.stringify(draft));
      else window.localStorage.removeItem(KEY);
    } catch (e) { /* private browsing: the session still works until the page is closed */ }
  }
  function start(input, built) {
    draft = { id: newId(), studentId: currentId(), input: input, blocks: built.blocks, test: built.test, raw: {}, skipped: false, habits: [], note: "" };
    keep(); go("session");
  }

  // ---------- Shared pieces ----------
  function head(title, lead) {
    return '<h1 tabindex="-1">' + esc(title) + "</h1>" + (lead ? '<p class="dash-lead">' + esc(lead) + "</p>" : "");
  }
  function chips(name, list, now) {
    return '<div class="pr-chips" role="group" aria-label="' + esc(name) + '">' + list.map(function (x) {
      return '<button type="button" class="ln-chip" data-pick="' + esc(name) + '" data-value="' + esc(x.id) + '" aria-pressed="' + Boolean(x.on || String(x.id) === String(now)) + '"' + (x.off ? " disabled" : "") + "><b>" + esc(x.name) + "</b>" +
        (x.about ? "<small>" + esc(x.about) + "</small>" : "") + "</button>";
    }).join("") + "</div>";
  }
  function step(n, title, inner) { return '<fieldset class="bs-set"><legend>' + (n ? n + ". " : "") + esc(title) + "</legend>" + inner + "</fieldset>"; }
  function picker() {
    if (!isCoach) return "";
    return '<div class="student-pick"><label for="pr-student">Golfer</label><select id="pr-student"><option value="">All golfers</option>' +
      students.concat({ id: TRY.id, first_name: "Try it out (not saved)" }).map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === coachPick ? " selected" : "") + ">" + esc(fullName(x)) + "</option>"; }).join("") + "</select></div>";
  }
  function wirePicker() {
    var pick = $("#pr-student");
    if (pick) pick.addEventListener("change", async function () {
      coachPick = pick.value; flash = ""; choice = null; lastSeen = "";
      window.history.replaceState(null, "", "#practice");
      if (await load()) { route(); var again = $("#pr-student"); if (again) again.focus(); }
    });
  }
  function book() {
    var link = document.getElementById("book-link");   // the booking link on the Profile tab
    return link ? '<div class="dash-book"><p>Want help with any of this?</p><a class="btn" href="' + esc(link.href) + '" target="_blank" rel="noopener">Book a lesson</a></div>' : "";
  }

  // ---------- About your golf (first visit, and later from "Edit") ----------
  var SCORES = ["I don't keep score yet", "Under 80", "80 to 89", "90 to 99", "100 to 109", "110 or more", "I only play 9 holes"];

  // Ids are saved, so if you add one, add it to supabase/practice-sessions.sql too. Names can change freely.
  var IMPROVE = [
    { id: "solid", name: "Hit it more solid" }, { id: "farther", name: "Hit it farther" },
    { id: "straighter", name: "Fix my slice or hook" }, { id: "fairways", name: "Hit more fairways" },
    { id: "greens", name: "Hit more greens" }, { id: "chipping", name: "Chip it closer" },
    { id: "bunkers", name: "Get out of bunkers" }, { id: "putting", name: "Make more putts" },
    { id: "decisions", name: "Make smarter choices" }, { id: "pressure", name: "Stay calm under pressure" }
  ];
  var MOST = 3;

  function profileForm() {
    var first = !(profile && profile.level), p = profile || {}, lv = p.level || "", picks = (p.improve_on || []).slice();
    var scores = p.typical_score && SCORES.indexOf(p.typical_score) === -1 ? SCORES.concat(p.typical_score) : SCORES;
    body.innerHTML = (first ? picker() : '<a class="ln-back" href="#practice">Back</a>') +
      head(first ? "Let's set up your practice" : "About your golf", first ? "A few quick questions. Then you can generate your own practice plan." : "") +
      '<form id="pr-profile" novalidate>' +
      step(1, "What's your level?", chips("level", [
        { id: "beginner", name: "Beginner", about: "New, or still learning the basics" },
        { id: "intermediate", name: "Intermediate", about: "You play and want lower scores" },
        { id: "advanced", name: "Advanced", about: "You play often and score well" }], lv)) +
      step(2, "What do you usually shoot for 18 holes?", '<select id="pr-score" class="pr-input" aria-label="Usual score"><option value="">Choose one (optional)</option>' +
        scores.map(function (x) { return "<option" + (x === p.typical_score ? " selected" : "") + ">" + esc(x) + "</option>"; }).join("") + "</select>") +
      step(3, "What do you want to improve?", '<p class="auth-small">Pick up to ' + MOST + ".</p>" + chips("improve", IMPROVE, "")) +
      step(4, "Something else, or a big goal?", '<textarea id="pr-goal" class="pr-input" rows="3" maxlength="300" aria-label="Something else, or a big goal" placeholder="Optional. For example: break 90 this summer.">' + esc(p.long_term_goal) + "</textarea>") +
      '<button type="submit" class="btn" id="pr-save-profile">' + (first ? "Save and make a plan" : "Save") + '</button><p class="portal-msg" id="pr-msg" role="status" aria-live="polite" hidden></p></form>';
    wirePicker();
    on('[data-pick="level"]', function (b) {
      lv = b.dataset.value;
      P.say($("#pr-msg"), "");
      all('[data-pick="level"]').forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
    });
    function paintPicks() {
      all('[data-pick="improve"]').forEach(function (x) {
        var picked = picks.indexOf(x.dataset.value) !== -1;
        x.setAttribute("aria-pressed", String(picked));
        x.disabled = !picked && picks.length >= MOST;
      });
    }
    paintPicks();
    on('[data-pick="improve"]', function (b) {
      var i = picks.indexOf(b.dataset.value);
      if (i === -1) picks.push(b.dataset.value); else picks.splice(i, 1);
      paintPicks();
    });
    $("#pr-profile").addEventListener("submit", async function (e) {
      e.preventDefault();
      if (!lv) { P.say($("#pr-msg"), "Choose your level first.", "error"); return; }
      var next = { level: lv, typical_score: $("#pr-score").value || null, improve_on: picks, long_term_goal: $("#pr-goal").value.trim().slice(0, 300) || null };
      var sid = currentId();
      if (sid === TRY.id) tryProfile = Object.assign({}, tryProfile, next);
      else {
        var btn = $("#pr-save-profile"), error;
        P.busy(btn, true, "Saving…");
        try { error = (await sb.from("practice_profiles").upsert(Object.assign({ student_id: sid }, next), { onConflict: "student_id" })).error; }
        catch (x) { error = x; }
        P.busy(btn, false);
        if (error) { P.say($("#pr-msg"), "Couldn’t save. Check your connection and try again.", "error"); return; }
        if (sid !== currentId()) return;   // another student was picked while saving
      }
      profile = Object.assign({}, profile, next);
      go(first && !draft ? "new" : "");
    });
  }

  // ---------- The session in progress, at the top of the page ----------
  function resumeHtml() {
    var st = studentById(draft.studentId);
    return '<div class="bs-resume"><p><b>Session in progress' + (showName() ? ": " + esc(st.first_name) : "") + "</b><br>" + esc(partName(draft.input)) + ", " + draft.input.minutes + " minutes</p>" +
      '<div class="bs-row"><a class="btn" href="#practice/session">Keep going</a><button type="button" class="link-btn" data-discard>Discard it</button></div></div>';
  }
  function wireDiscard(redraw) {
    on("[data-discard]", function (b) {
      if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Tap again to discard"; return; }
      draft = null; keep(); redraw(); focusTop();
    });
  }

  // ---------- Coach: the sessions golfers saved. Tap one to read it. ----------
  function golferName(sid) { var st = studentById(sid); return st ? fullName(st) : "Golfer"; }
  function coachHome() {
    var st = coachPick ? studentById(coachPick) : null, max = coachPick ? 300 : COACH_ROWS;
    var html = picker() + head(st ? st.first_name + "’s practice" : "Saved practices", rows.length ? "Newest first. Tap a session to see what they did." : "");
    if (flash) { html += '<p class="portal-msg is-ok pr-flash" role="status">' + esc(flash) + "</p>"; flash = ""; }
    if (draft) html += resumeHtml();
    var list = rows.map(function (r) { return { on: r.practiced_on, at: r.created_at, row: r }; })
      .concat(speeds.map(function (v) { return { on: v.practiced_on, at: v.saved_at, speed: v }; }))
      .sort(function (a, b) { return a.on !== b.on ? (a.on < b.on ? 1 : -1) : Date.parse(b.at) - Date.parse(a.at); });
    var more = list.length > max || rows.length === max || speeds.length === max;
    if (!students.length) html += '<p>Add your first student. Their sessions will show up here.</p><p><a class="btn" href="#students">Add a student</a></p>';
    else if (!list.length) html += "<p>" + (st ? esc(st.first_name) + " hasn’t saved a session yet." : "No sessions yet. When a golfer saves one, it shows up here.") + "</p>";
    else {
      html += '<ul class="cs-list">' + list.slice(0, max).map(function (x) {
        var r = x.row || x.speed, t = x.row && savedTest(r), what, score, small;
        if (x.speed) {
          what = r.kind === "cruise" ? "Cruising speed test" : "Driver speed";
          score = Number(r.mph).toFixed(1) + " mph"; small = r.kind === "cruise" ? "Average of 5 drives" : "Fastest swing";
        } else {
          what = partName(r) || goalName(r);
          var none = r.test_score === null || !t;
          score = none ? "No score" : E.scoreText(t, r.test_score); small = none ? "Test skipped" : t.label;
        }
        var inner = '<span class="cs-when">' + day(x.on) + '</span><span class="cs-what"><b>' + esc(st ? what : golferName(r.student_id)) + "</b>" + (st ? "" : "<small>" + esc(what) + "</small>") +
          '</span><span class="cs-score"><b>' + esc(score) + "</b><small>" + esc(small) + "</small></span>";
        return "<li>" + (x.row ? '<a href="#practice/see/' + esc(r.id) + '">' + inner + "</a>" : "<div>" + inner + "</div>") + "</li>";
      }).join("") + "</ul>";
      if (more) html += '<p class="auth-small">These are the newest ' + max + "." + (st ? "" : " Choose a golfer to see older ones.") + "</p>";
    }
    if (noSpeeds) html += '<p class="auth-small">Driver speeds couldn’t load.</p>';
    if (st && !draft) html += '<p class="pr-about"><a href="#practice/new">Record a session with ' + esc(st.first_name) + "</a></p>";
    body.innerHTML = html;
    wirePicker(); wireDiscard(coachHome);
  }

  // One saved session, to read. It shows what was saved that day, even if the drills change later.
  function see(r) {
    var t = savedTest(r), kept = r.session || {}, blocks = Array.isArray(kept.blocks) ? kept.blocks.filter(Boolean) : [], result = r.test_result || {};
    if (t && kept.test && typeof kept.test.goal === "number") t = Object.assign({}, t, { goal: kept.test.goal });
    var scored = t && r.test_score !== null;
    var before = scored && rows.find(function (x) {
      return x.student_id === r.student_id && x.test_key === r.test_key && x.level === r.level && x.test_score !== null &&
        (x.practiced_on < r.practiced_on || (x.practiced_on === r.practiced_on && Date.parse(x.created_at) < Date.parse(r.created_at)));
    });
    var parts = scored && t.fields.length > 1 ? t.fields.filter(function (f) { return typeof result[f.id] === "number"; }) : [];
    function did(type, label) {
      return blocks.filter(function (b) { return b.type === type; }).map(function (b) {
        return "<li><b>" + label + ": " + esc(b.title) + "</b><p>" + esc(b.howTo) + "</p></li>";
      }).join("");
    }
    var games = did("practice", "Game") + did("test", scored ? "Test" : "Test, skipped");
    body.innerHTML = '<a class="ln-back" href="#practice">Back</a><p class="ln-step">' + esc(golferName(r.student_id)) + ", " + day(r.practiced_on) + "</p>" +
      head(partName(r) || goalName(r), r.minutes + " minutes. " + named(E.PLACES, r.place) + ".") +
      '<div class="cs-one"><section><h2>Score</h2>' + (scored
        ? '<p class="cs-big">' + esc(E.scoreText(t, r.test_score)) + "</p><p>" + esc(t.label) + (typeof t.goal === "number" ? ". Goal: " + (t.higherIsBetter ? "at least " : "at most ") + esc(E.scoreText(t, t.goal)) : "") + ".</p>" +
          (before ? "<p>Time before: <b>" + esc(E.scoreText(t, before.test_score)) + "</b>, " + day(before.practiced_on) + ".</p>" : "") +
          (parts.length ? '<dl class="cs-parts">' + parts.map(function (f) { return "<div><dt>" + esc(f.label) + "</dt><dd>" + esc(result[f.id]) + "</dd></div>"; }).join("") + "</dl>" : "")
        : "<p>No score. They skipped the test.</p>") + "</section>" +
      (r.note ? "<section><h2>Best shot</h2><p class=\"cs-quote\">“" + esc(r.note) + "”</p></section>" : "") +
      '<section><h2>Good habits</h2><ul class="cs-habits">' + HABITS.map(function (h) {
        var yes = (r.habits || []).indexOf(h.id) !== -1;
        return '<li class="' + (yes ? "is-yes" : "is-no") + '">' + esc(h.name) + '<span class="sr-only">: ' + (yes ? "yes" : "not ticked") + "</span></li>";
      }).join("") + "</ul></section>" +
      (games ? '<section><h2>What they did</h2><ul class="cs-did">' + games + "</ul></section>" : "") + "</div>";
  }
  async function seeId(id) {
    var r = rows.find(function (x) { return x.id === id; }), out = null, here = window.location.hash;
    if (!r && /^[\w-]{1,40}$/.test(id)) {   // an old one, opened from its address
      try { out = await sb.from("practice_sessions").select(COLS).eq("id", id).maybeSingle(); } catch (e) { out = { error: e }; }
      if (window.location.hash !== here) return;
      r = out.data;
    }
    lastSeen = id;
    if (r) see(r);
    else body.innerHTML = '<a class="ln-back" href="#practice">Back</a>' + (out && out.error
      ? head("Practice session", "We can’t load this right now. Try reloading the page.") : head("Session not found", "It may have been removed."));
    focusTop();
  }

  // ---------- Practice home: build button and history ----------
  function home() {
    var html = picker() + head("Your saved practices", "These are practice plans you made yourself. Each one ends with a short test, so you can see yourself improve.");
    if (flash) { html += '<p class="portal-msg is-ok pr-flash" role="status">' + esc(flash) + "</p>"; flash = ""; }
    if (draft) html += resumeHtml();
    else {
      html += '<p><a class="btn" href="#practice/new">Generate your own practice plan</a></p>';
    }
    html += thisWeek() + '<h2 class="dash-sub">Your sessions</h2>';
    if (!rows.length) {
      html += '<div class="dash-empty"><p>' + (currentId() === TRY.id ? "Sessions you try out here aren’t saved. Pick a student above to see theirs." : "<strong>No sessions yet.</strong> Your first one will show up here after you save it.") + "</p></div>";
    } else {
      html += '<ul class="pr-history">' + rows.map(function (r) {
        var t = savedTest(r);
        return '<li><div class="pr-when"><span>' + day(r.practiced_on) + "</span><span>" + r.minutes + " min</span><span>" + (r.habits || []).length + " of 3 habits</span></div><div class=\"pr-what\"><b>" + esc(partName(r)) + "</b><small>" + esc(goalName(r)) + '</small></div><div class="pr-score">' +
          (r.test_score === null || !t ? "<b>No score</b><small>Test skipped</small>" : "<b>" + esc(E.scoreText(t, r.test_score)) + "</b><small>" + esc(t.label) + "</small>") + "</div>" +
          (r.note ? '<p class="pr-note">Best shot: “' + esc(r.note) + "”</p>" : "") +
          (draft ? "" : '<button type="button" class="link-btn" data-repeat="' + esc(r.id) + '" aria-label="Repeat this session: ' + esc(partName(r)) + ", " + day(r.practiced_on) + '">Repeat this session</button>') + "</li>";
      }).join("") + "</ul>" + (draft ? '<p class="auth-small">Finish or discard the session in progress to repeat an old one.</p>' : "");
    }
    html += '<p class="pr-about">Your level: <b>' + named(E.LEVELS, profile.level) + '</b>. <a href="#practice/profile">Edit your golf details</a></p>';
    body.innerHTML = html + book();
    wirePicker();
    wireDiscard(home);
    on("[data-repeat]", function (b) { repeat(rows.find(function (r) { return r.id === b.dataset.repeat; })); });
  }

  // Minutes saved since Monday, next to the hours they said they'd practice.
  function thisWeek() {
    var w = E.weekPlan(profile.weekly_hours);
    if (!w || currentId() === TRY.id) return "";
    var d = new Date(); d.setDate(d.getDate() - (d.getDay() + 6) % 7);
    var monday = d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
    var min = rows.filter(function (r) { return r.practiced_on >= monday; }).reduce(function (n, r) { return n + r.minutes; }, 0);
    var h = Math.floor(min / 60), m = min % 60;
    var text = (h ? h + (h === 1 ? " hour" : " hours") : "") + (h && m ? " " : "") + (m || !h ? m + " min" : "");
    return '<div class="pr-week"><p>This week: <b>' + text + "</b> of " + w.hours + (w.hours === 1 ? " hour" : w.hours === 6 ? "+ hours" : " hours") + "</p>" +
      '<svg viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="6" fill="#dfe3de"/><rect width="' + Math.min(100, min / (w.hours * 60) * 100) + '" height="6" fill="#1A3E24"/></svg></div>';
  }

  function savedTest(row) { return row.test_key ? E.testByKey(row.test_key, row.level) : null; }

  // Same drills and same test as before, with a fresh result.
  function repeat(row) {
    var input = { goal: row.goal, part: row.part, minutes: row.minutes, place: row.place, trackman: row.used_trackman, level: row.level };
    var test = savedTest(row), old = row.session && Array.isArray(row.session.blocks) ? row.session.blocks : [];
    var blocks = old.filter(function (b) { return b && TYPES[b.type]; }).map(function (b) {
      var isTest = b.type === "test" && test;   // the test's wording always matches the level settings in use now
      return { type: b.type, minutes: Number(b.minutes) || 0, drillId: String(b.drillId), title: isTest ? test.label : String(b.title), howTo: isTest ? test.howTo : String(b.howTo) };
    });
    var whole = test && ["test", "note"].every(function (type) { return blocks.some(function (b) { return b.type === type; }); });
    var built = whole ? { blocks: blocks, test: test } : E.buildSession(input);
    if (built.error) { go("new"); return; }
    start(input, built);
  }

  // ---------- Build a session ----------
  var choice = null;
  function build() {
    if (draft) { go("session"); return; }
    if (!choice) {
      var last = rows[0];   // same hours and places as last time saves a few taps
      choice = { goal: "", part: "", hours: profile.weekly_hours || "", places: (profile.places || []).slice(), trackman: last ? last.used_trackman : null };
    }
    var c = choice, goal = E.goalOf(c.goal), week = E.weekPlan(c.hours);
    var places = c.part ? E.placesFor(c.goal, c.part) : E.PLACES.map(function (p) { return p.id; });
    var picked = c.places.filter(function (id) { return places.indexOf(id) !== -1; });   // picks that work for this part
    var bay = picked.indexOf("trackman") !== -1, onlyBay = bay && picked.length === 1, tm = onlyBay ? true : c.trackman;
    var stuck = c.goal === "distance" && tm === false && !bay;

    body.innerHTML = '<a class="ln-back" href="#practice">Back</a>' + head(isCoach ? "Generate a practice plan" : "Generate your own practice plan") +
      step(1, "What do you want to get better at?", chips("goal", E.GOALS.map(function (g) {
        return { id: g.id, name: g.name, about: g.parts.map(function (p) { return p.name; }).join(", ") };
      }), c.goal)) +
      (goal ? step(2, "Which part?", chips("part", goal.parts, c.part)) : step(2, "Which part?", '<p class="auth-small">Choose a goal first.</p>')) +
      step(3, "How many hours a week will you dedicate to practicing?", chips("hours", E.WEEKLY_PLAN.map(function (w) { return { id: w.hours, name: w.name }; }), c.hours) +
        (week ? '<p class="auth-small pr-hint">That’s about ' + week.sessions + " sessions a week, " + week.minutes + " minutes each.</p>" : "")) +
      step(4, "Where can you practice?", '<p class="auth-small">Pick all that work for you.</p>' + chips("place", E.PLACES.map(function (p) {
        return { id: p.id, name: p.name, off: places.indexOf(p.id) === -1, on: picked.indexOf(p.id) !== -1 };
      }), "") +
        (places.length < E.PLACES.length ? '<p class="auth-small pr-hint">Grayed-out places don’t work for ' + esc(E.partOf(c.goal, c.part).name.toLowerCase()) + ".</p>" : "")) +
      step(5, "Do you have TrackMan or a launch monitor?", chips("trackman", [{ id: "yes", name: "Yes" }, { id: "no", name: "No", off: onlyBay }], tm === null ? "" : tm ? "yes" : "no") +
        '<p class="auth-small pr-hint">' + (onlyBay ? "A TrackMan bay has one." : "It’s a device that shows how far and how fast you hit it.") + "</p>") +
      '<div class="portal-msg is-info" id="pr-swap" role="status" hidden><p>' + esc("Distance practice needs TrackMan or a launch monitor, so you can see your numbers. Try Ball striking instead.") + '</p><button type="button" class="btn btn-sm" id="pr-to-striking">Switch to Ball striking</button></div>' +
      '<button type="button" class="btn" id="pr-build">Generate my plan</button><p class="portal-msg" id="pr-msg" role="status" aria-live="polite" hidden></p>';

    P.show($("#pr-swap"), stuck);
    P.show($("#pr-build"), !stuck);
    on("[data-pick]", function (b) {
      var name = b.dataset.pick, v = b.dataset.value, y = window.scrollY;
      if (name === "goal" && v !== c.goal) c.part = "";
      if (name === "place") c.places = c.places.indexOf(v) === -1 ? c.places.concat(v) : c.places.filter(function (x) { return x !== v; });
      else c[name] = name === "hours" ? Number(v) : name === "trackman" ? v === "yes" : v;
      build();
      window.scrollTo(0, y);
      var again = $('[data-pick="' + name + '"][data-value="' + v + '"]');
      if (again) again.focus({ preventScroll: true });
    });
    on("#pr-to-striking", function () { c.goal = "ball_striking"; c.part = ""; build(); focusTop(); });
    on("#pr-build", async function (btn) {
      if (c.goal && c.part && !week) { P.say($("#pr-msg"), "Choose how many hours a week you'll practice.", "error"); return; }
      var input = { goal: c.goal, part: c.part, minutes: week && week.minutes, place: picked[0], trackman: tm === true, level: profile.level };
      input.turn = rows.filter(function (r) { return r.goal === c.goal && r.part === c.part; }).length;
      input.place = E.pickPlace(input, picked) || picked[0];   // one place for this session
      var msg = E.problem(Object.assign({}, input, { trackman: true })) || (tm === null ? "Choose yes or no for TrackMan." : "") || E.problem(input);
      if (msg) { P.say($("#pr-msg"), msg, "error"); return; }
      await remember({ weekly_hours: week.hours, places: c.places }, btn);
      choice = null;
      start(input, E.buildSession(input));
    });
  }

  // Remembers the weekly hours and the places. If it can't save, the session still starts and we ask again next time.
  async function remember(next, btn) {
    if (profile.weekly_hours === next.weekly_hours && (profile.places || []).join() === next.places.join()) return;
    var sid = currentId(), mine = profile;
    if (sid !== TRY.id) {
      P.busy(btn, true, "Building…");
      try { if ((await sb.from("practice_profiles").update(next).eq("student_id", sid)).error) return; }
      catch (e) { return; }
      finally { P.busy(btn, false); }
    }
    Object.assign(mine, next);
    if (sid === TRY.id) tryProfile = mine;
  }

  // ---------- The session: one game to play, one test to save, then good habits and a best shot ----------
  var TYPES = { warmup: 1, technique: 1, practice: 1, test: 1, note: 1 };
  // Counts what the golfer did on purpose, not how the ball flew. Ids are saved, so keep them the same
  // as in supabase/practice-sessions.sql. Wording is for a 10 year old.
  var HABITS = [{ id: "target", name: "I picked a target" }, { id: "picture", name: "I pictured my shot first" }, { id: "let_go", name: "I let bad shots go" }];

  function goalLine(t) {
    if (t.goal === null || t.goal === undefined) return "";
    return "<p class=\"pr-goal\">Goal for your level: <b>" + (t.higherIsBetter ? "at least " : "at most ") + esc(E.scoreText(t, t.goal)) + "</b></p>";
  }
  // "Out of 10" tests: one ball to tap for each shot that counted. Which balls were tapped is kept with the draft;
  // only the count is saved, the same number the typed box used to give.
  function isBalls(f) { return f.kind === "int" && f.min === 0 && f.max === 10; }
  function ballsOn(d, f) {
    var on = (d.balls || {})[f.id];
    if (Array.isArray(on)) return on;
    on = [];
    for (var i = 1; i <= (Number(d.raw[f.id]) || 0); i++) on.push(i);   // a session started before there were balls
    return on;
  }
  function ballRow(f, d) {
    var on = ballsOn(d, f), html = "";
    for (var i = 1; i <= f.max; i++) html += '<button type="button" class="sc-ball" data-ball="' + i + '" data-for="' + esc(f.id) + '" aria-pressed="' + (on.indexOf(i) !== -1) + '" aria-label="Ball ' + i + '"></button>';
    return '<div class="sc-balls" role="group" aria-label="' + esc(f.label) + '"><p class="sc-ballname">' + esc(f.label) + '</p><div class="sc-row">' + html +
      '</div><p class="sc-count" aria-live="polite"><b data-count="' + esc(f.id) + '">' + on.length + "</b> of " + f.max + "</p></div>";
  }
  function fieldRow(f, d) {
    if (isBalls(f)) return ballRow(f, d);
    var id = "pr-f-" + esc(f.id), input, value = d.raw[f.id];
    if (f.kind === "topar") {
      input = '<select id="' + id + '" data-field="' + esc(f.id) + '"><option value="">Choose</option>';
      for (var n = f.min; n <= f.max; n++) input += '<option value="' + n + '"' + (String(n) === String(value) ? " selected" : "") + ">" + (n === 0 ? "Even par" : n > 0 ? n + " over par" : -n + " under par") + "</option>";
      input += "</select>";
    } else {
      input = '<input id="' + id + '" data-field="' + esc(f.id) + '" type="text" inputmode="' + (f.kind === "decimal" ? "decimal" : "numeric") + '" maxlength="6" autocomplete="off" value="' + esc(value) + '">';
    }
    return '<div class="pr-field"><label for="' + id + '">' + esc(f.label) + "</label>" + input + "</div>";
  }

  function show() {
    if (!draft) { go(""); return; }
    var d = draft, t = d.test, st = studentById(d.studentId);
    var last = d.studentId === currentId() ? rows.find(function (r) { return r.test_key === t.key && r.test_score !== null; }) : null;
    // Two things to do: play the game, then take the test. The swing tip is folded inside the game.
    function ofType(type) { return d.blocks.filter(function (b) { return b.type === type; }); }
    var warm = ofType("warmup")[0], tip = ofType("technique"), games = ofType("practice"), tests = ofType("test"), n = 0;
    var extra = tip.reduce(function (sum, b) { return sum + b.minutes; }, 0);
    function card(b, label, minutes, inner) {
      return '<li class="pr-card is-' + esc(b.type) + '"><div class="pr-top"><span>' + (++n) + ". " + label + "</span><b>" + esc(minutes) + " min</b></div><h2>" + esc(b.title) + "</h2>" + inner + "</li>";
    }
    body.innerHTML = '<a class="ln-back" href="#practice">Finish later</a>' +
      '<p class="ln-step">' + (showName() ? esc(st.first_name) + ". " : "") + esc(goalName(d.input)) + ". Where: <b>" + esc(named(E.PLACES, d.input.place)) + "</b></p>" +
      head(partName(d.input) + ", " + d.input.minutes + " minutes") +
      '<form id="pr-session" novalidate>' + (warm ? '<p class="pr-warm"><b>Warm up first, ' + esc(warm.minutes) + " min.</b> " + esc(warm.howTo) + "</p>" : "") +
      '<ol class="pr-cards">' + games.map(function (b, i) {
        return card(b, "Play", b.minutes + (i ? 0 : extra), "<p>" + esc(b.howTo) + "</p>" + (i ? "" : tip.map(function (x) {
          return '<details class="pr-tip"><summary>Swing tip to start with: ' + esc(x.title) + ", " + esc(x.minutes) + " min</summary><p>" + esc(x.howTo) + "</p></details>";
        }).join("")));
      }).join("") + tests.map(function (b) {
        return card(b, "Test yourself", b.minutes, "<p>" + esc(b.howTo) + "</p>" +
          goalLine(t) + (last ? '<p class="pr-goal">Last time: <b>' + esc(E.scoreText(t, last.test_score)) + "</b>, " + day(last.practiced_on) + "</p>" : "") +
          (t.key === "course_game" ? '<p><a href="../selection-game.html" target="_blank" rel="noopener">Open The Selection Game</a></p>' : "") +
          '<div id="pr-fields">' + t.fields.map(function (f) { return fieldRow(f, d); }).join("") + "</div>" +
          '<label class="check"><input type="checkbox" id="pr-skip"' + (d.skipped ? " checked" : "") + "> I skipped the test today</label>");
      }).join("") + '</ol><div class="pr-finish"><h2>What did you do today?</h2><p class="auth-small">Tap the ones you did.</p><div class="pr-habits">' + chips("habit", HABITS.map(function (h) { return { id: h.id, name: h.name, on: d.habits.indexOf(h.id) !== -1 }; }), "") + "</div>" +
      '<label class="pr-label" for="pr-note">What was your best shot today? (optional)</label><input id="pr-note" class="pr-input" type="text" maxlength="300" autocomplete="off" value="' + esc(d.note) + '"></div>' +
      '<button type="submit" class="btn" id="pr-save">' + (d.studentId === TRY.id ? "Finish (not saved)" : "Save my session") + '</button><p class="portal-msg" id="pr-msg" role="status" aria-live="polite" hidden></p></form>';

    function skipped() { P.show($("#pr-fields"), !d.skipped); }
    skipped();
    all("[data-field]").forEach(function (n) { n.addEventListener("input", function () { d.raw[n.dataset.field] = n.value; n.removeAttribute("aria-invalid"); keep(); }); });
    on("[data-ball]", function (b) {
      var id = b.dataset.for, n = Number(b.dataset.ball), list = ballsOn(d, { id: id }), at = list.indexOf(n);
      if (at === -1) list.push(n); else list.splice(at, 1);
      d.balls = d.balls || {}; d.balls[id] = list; d.raw[id] = String(list.length);
      b.setAttribute("aria-pressed", String(at === -1));
      $('[data-count="' + id + '"]').textContent = list.length;
      P.say($("#pr-msg"), ""); keep();
    });
    $("#pr-skip").addEventListener("change", function (e) { d.skipped = e.target.checked; skipped(); keep(); });
    $("#pr-note").addEventListener("input", function (e) { d.note = e.target.value; keep(); });
    on('[data-pick="habit"]', function (b) {
      var at = d.habits.indexOf(b.dataset.value);
      if (at === -1) d.habits.push(b.dataset.value); else d.habits.splice(at, 1);
      b.setAttribute("aria-pressed", String(at === -1)); keep();
    });
    $("#pr-session").addEventListener("submit", function (e) { e.preventDefault(); save(d); });
  }

  async function save(d) {
    var msg = $("#pr-msg");
    // No ball tapped can mean "none counted" or "forgot". Ask once, then take it as 0.
    var none = d.skipped ? [] : d.test.fields.filter(function (f) { return isBalls(f) && !d.raw[f.id]; });
    if (none.length) {
      none.forEach(function (f) { d.raw[f.id] = "0"; });
      P.say(msg, "No balls tapped for “" + none[0].label + "”. If none counted, tap Save again. Didn’t take the test? Tick “I skipped the test today”.", "error");
      return;
    }
    var read = d.skipped ? { result: null, score: null } : E.readResult(d.test, d.raw);
    if (read.error) {
      P.say(msg, read.error + " No test today? Tick “I skipped the test today”.", "error");
      var n = $('[data-field="' + read.field + '"]');
      n.setAttribute("aria-invalid", "true"); n.focus();
      return;
    }
    var done = d.skipped ? "Session " : "You scored " + E.scoreText(d.test, read.score) + ". Session ";
    if (d.studentId === TRY.id) {
      draft = null; keep(); flash = done + "finished. This was a try-out, so nothing was saved."; go("");
      return;
    }
    var btn = $("#pr-save"), error;
    P.busy(btn, true, "Saving…");
    try {
      error = (await sb.from("practice_sessions").insert({
        id: d.id, student_id: d.studentId, practiced_on: today(), goal: d.input.goal, part: d.input.part, minutes: d.input.minutes,
        place: d.input.place, used_trackman: E.usesTrackman(d.input), level: d.input.level, session: { blocks: d.blocks, test: d.test },
        test_key: d.test.key, test_result: read.result, test_score: read.score, habits: d.habits, note: d.note.trim().slice(0, 300) || null
      })).error;
    } catch (e) { error = e; }
    // 23505 = this session is already saved (an earlier try got through but the reply was lost)
    if (error && error.code !== "23505") {
      P.busy(btn, false);
      P.say(msg, "Couldn’t save yet. Your session is safe on this device. Check your connection and tap Save again.", "error");
      return;
    }
    draft = null; keep();
    if (isCoach) coachPick = d.studentId;
    else if (sel && sel.value !== d.studentId) { sel.value = d.studentId; sel.dispatchEvent(new Event("change")); }
    await load();
    flash = done + "saved.";
    go("");
  }

  // ---------- Address bar ----------
  function focusTop() {
    window.scrollTo(0, 0);
    var h = $("h1");
    if (h) h.focus({ preventScroll: true });
  }
  function route(moved) {
    var parts = window.location.hash.replace("#", "").split("/");
    if (parts[0] !== "practice") return;
    if (isCoach && parts[1] === "golfer") {   // from Home and Students
      window.history.replaceState(null, "", "#practice");
      coachPick = students.some(function (x) { return x.id === parts[2]; }) ? parts[2] : "";
      choice = null; lastSeen = "";
      load().then(function (ok) { if (ok) route(true); });
      return;
    }
    if (!isCoach && !currentId()) body.innerHTML = head("Practice") + '<p class="empty">Your account isn’t linked to a student yet. Caleb will set that up.</p>';
    else if (parts[1] === "session" && draft) show();   // works even if the lists couldn't load
    else if (failed) { body.innerHTML = picker() + head("Practice") + '<p class="portal-msg is-error">Couldn’t load your practice. Try reloading the page.</p>'; wirePicker(); }
    else if (isCoach && parts[1] === "see") { seeId(parts[2] || ""); return; }
    else if (isCoach && !coachPick && parts[1]) { go(""); return; }
    else if (isCoach && coachPick !== TRY.id && !parts[1]) {
      coachHome();
      var seen = moved && lastSeen && $('a[href="#practice/see/' + lastSeen + '"]');   // back to the same place in the list
      lastSeen = "";
      if (seen) { seen.focus({ preventScroll: true }); seen.scrollIntoView({ block: "center" }); return; }
    }
    else if (!(profile && profile.level) || parts[1] === "profile") profileForm();
    else if (parts[1] === "new") build();
    else if (parts[1] === "session") go("");
    else if (parts[1] === "next") {   // from "Start practice" on Home. replace, so Back returns to Home
      window.history.replaceState(null, "", "#practice");
      if (draft) go("session"); else if (rows[0]) repeat(rows[0]); else go("new");
      return;
    }
    else home();
    if (moved) focusTop();
  }

  await load();
  window.addEventListener("hashchange", async function () {
    // The coach's list is read again each time it opens, so sessions saved since then show up.
    if (isCoach && window.location.hash === "#practice" && coachPick !== TRY.id && !(await load())) return;
    route(true);
  });
  if (sel) sel.addEventListener("change", async function () { choice = null; flash = ""; if (await load()) route(); });
  route();
})();
