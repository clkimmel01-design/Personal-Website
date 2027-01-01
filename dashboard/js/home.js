// Student dashboard: Home. To-dos, Caleb's note, scores, the newest coach’s plan written out and the Process.
// Building a practice is not here on purpose (Caleb, 2026-12-30). It's under Practice.
// Golfers and parents see the chosen student. The coach picks a golfer, sees their Home and writes the note.
// Nothing here is made up: a part with no data yet is left out or says what to do first.
(async function () {
  "use strict";
  var P = window.Portal, E = window.PracticeEngine, M = window.PROCESS_MODULE, T = window.PortalTasks;
  if (!P || !P.configured || !E || !M || !T) return;
  var sb = P.client;
  var body = document.getElementById("home-body");
  if (!body) return;

  var s = await sb.auth.getSession();
  var session = s && s.data && s.data.session;
  if (!session) return;

  var TRIES = 5;                 // columns on a computer; phones show the last 3 (scorecard.css)
  var NOTE_MAX = 500;            // same limit as supabase/practice-sessions.sql
  var STEPS = ["options", "selection", "visualization", "execution", "acceptance"];

  // ---------- Small helpers ----------
  function esc(t) {
    return String(t === undefined || t === null ? "" : t).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function $(sel) { return body.querySelector(sel); }
  function fullName(st) { return st.first_name + (st.last_name ? " " + st.last_name : ""); }
  function shortDay(iso) { return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" }); }
  function toPar(n) { return n === 0 ? "E" : n > 0 ? "+" + n : "−" + -n; }

  // ---------- Who ----------
  var who = await Promise.all([
    sb.from("profiles").select("role").eq("id", session.user.id).maybeSingle(),
    sb.from("students").select("id, first_name, last_name").order("first_name")
  ]);
  var isCoach = Boolean(who[0].data && who[0].data.role === "coach");
  var students = who[1].data || [];
  var sel = document.getElementById("student-select");
  var coachPick = students[0] ? students[0].id : "";
  var loadNo = 0;

  function currentId() {
    if (isCoach) return coachPick;
    return (sel && sel.value) || (students[0] ? students[0].id : "");
  }

  // One part that can't load (no signal, or its table isn't set up yet) never hides the others.
  async function get(query) {
    try { var r = await query; return r.error ? { failed: true, data: null } : { failed: false, data: r.data }; }
    catch (e) { return { failed: true, data: null }; }
  }

  async function load() {
    var no = ++loadNo, sid = currentId();
    if (!sid) { empty(); return; }
    var r = await Promise.all([
      get(sb.from("practice_profiles").select("level, coach_note, coach_note_at").eq("student_id", sid).maybeSingle()),
      get(sb.from("practice_sessions").select("level, test_key, test_score")
        .eq("student_id", sid).order("practiced_on", { ascending: false }).order("created_at", { ascending: false }).limit(300)),
      get(sb.from("ball_striking_tests").select("played_on, taken_at, level, good, shots")
        .eq("student_id", sid).order("played_on", { ascending: false }).order("taken_at", { ascending: false }).limit(300)),
      get(sb.from("game_rounds").select("played_at, score_to_par, holes_played")
        .eq("student_id", sid).order("played_at", { ascending: false }).limit(300)),
      get(sb.from("learning_progress").select("lesson").eq("student_id", sid).eq("module", M.id)),
      get(sb.from("lesson_plans").select("id, title, body, lesson_on").eq("student_id", sid)
        .order("lesson_on", { ascending: false }).order("created_at", { ascending: false }).limit(1)),
      get(sb.from("speed_sessions").select("practiced_on, saved_at, mph").eq("student_id", sid).eq("kind", "speed")
        .order("practiced_on", { ascending: false }).order("saved_at", { ascending: false }).limit(300)),
      T.load(sid),
      get(sb.from("putting_tests").select("played_on, saved_at, low_ft, high_ft, target, to_par").eq("student_id", sid)
        .order("played_on", { ascending: false }).order("saved_at", { ascending: false }).limit(300)),
      get(sb.from("operation_par_rounds").select("saved_at, tee, to_par").eq("student_id", sid).order("saved_at", { ascending: false }).limit(300))
    ]);
    if (no !== loadNo) return;   // a newer request has started
    show(sid, { profile: r[0], sessions: r[1], striking: r[2], rounds: r[3], lessons: r[4], plans: r[5], speeds: r[6], tasks: r[7], putting: r[8], par: r[9] });
  }

  // ---------- Caleb's note ----------
  function noteHtml(profile) {
    var p = profile.data || {}, text = (p.coach_note || "").trim();
    if (!text && !isCoach) return "";
    return '<div class="sc-note"><img src="../images/caleb-face.jpg" alt="Caleb" width="184" height="184"><div>' +
      (text ? "<blockquote>" + esc(text) + "</blockquote><p>Caleb" + (p.coach_note_at ? ", " + shortDay(p.coach_note_at) : "") + "</p>"
        : '<p class="sc-nonote">No note yet. Golfers only see this part once you write one.</p>') +
      (isCoach ? '<button type="button" class="link-btn" id="note-edit">' + (text ? "Edit note" : "Write a note") + "</button>" : "") + "</div></div>" +
      (isCoach ? '<form id="note-form" class="sc-noteform" hidden novalidate><label for="note-text">Your note</label>' +
        '<textarea id="note-text" class="pr-input" rows="3" maxlength="' + NOTE_MAX + '">' + esc(p.coach_note) + "</textarea>" +
        '<div class="bs-row"><button type="submit" class="btn btn-sm">Save note</button><button type="button" class="link-btn" id="note-cancel">Cancel</button></div>' +
        '<p class="portal-msg" id="note-msg" role="status" aria-live="polite" hidden></p></form>' : "");
  }
  function wireNote(sid) {
    if (!isCoach) return;
    var form = $("#note-form"), edit = $("#note-edit"), text = $("#note-text"), was = text.value;
    edit.addEventListener("click", function () { form.hidden = false; edit.hidden = true; text.focus(); });
    $("#note-cancel").addEventListener("click", function () { text.value = was; P.say($("#note-msg"), ""); form.hidden = true; edit.hidden = false; edit.focus(); });
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var btn = form.querySelector("[type=submit]"), r;
      P.busy(btn, true, "Saving…");
      r = await get(sb.from("practice_profiles").upsert({ student_id: sid, coach_note: text.value.trim().slice(0, NOTE_MAX) || null }, { onConflict: "student_id" }));
      P.busy(btn, false);
      if (r.failed) { P.say($("#note-msg"), "Couldn’t save the note. Check your connection and try again.", "error"); return; }
      if (sid === currentId()) await load();
    });
  }

  // ---------- The newest coach’s plan, in full (drawn by js/plans.js). Left out when there is none. ----------
  function planHtml(plans) {
    var p = (plans.data || [])[0];
    if (!p) return "";
    return '<section class="sc-planfull"><p class="pl-when">Coach’s plan from Caleb, ' + shortDay(p.lesson_on + "T12:00:00") + '</p><h2>' + esc(p.title) + '</h2><div class="pl-text">' + window.PortalPlans.html(p.body) + '</div><p><a class="sc-link" href="' + (isCoach ? "#plans/" + esc(p.id) + '">Open this coach’s plan' : '#plans">See all coach’s plans') + "</a></p></section>";
  }

  // ---------- Scores: one row per test, oldest try first. The circle is the best score ever. ----------
  function scoreRow(name, unit, tries, lowWins, goal, print) {
    // tries: newest first, only ones that compare fairly
    var best = tries.reduce(function (b, n) { return lowWins ? Math.min(b, n) : Math.max(b, n); }, tries[0]);
    var shown = tries.slice(0, TRIES).reverse(), at = tries.length > 1 ? shown.lastIndexOf(best) : -1, cells = "";
    for (var i = shown.length - TRIES; i < shown.length; i++) {
      cells += "<td" + (i < shown.length - 3 ? ' class="sc-wide"' : "") + ">" +
        (i < 0 ? "" : i === at ? '<span class="sc-best">' + print(shown[i]) + '<span class="sr-only"> (best)</span></span>' : print(shown[i])) + "</td>";
    }
    var hidden = tries.length > 1 && at === -1, wideOnly = at !== -1 && at < shown.length - 3;
    return '<tr><th scope="row">' + esc(name) + "<small>" + esc(unit) + (hidden || wideOnly ? '<span class="' + (wideOnly ? "sc-narrow" : "") + '">. Best: ' + print(best) + "</span>" : "") + "</small></th>" +
      cells + '<td class="sc-wide sc-goal">' + (goal === null || goal === undefined ? "" : print(goal)) + "</td></tr>";
  }
  function scoresHtml(d) {
    var html = "", sessions = d.sessions.data || [], rounds = (d.rounds.data || []).filter(function (r) { return r.holes_played === 9; });
    var keys = [];
    sessions.forEach(function (r) {
      if (r.test_key && r.test_score !== null && keys.indexOf(r.test_key) === -1 && !(r.test_key === "course_game" && rounds.length)) keys.push(r.test_key);
    });
    keys.slice(0, 3).forEach(function (key) {
      var mine = sessions.filter(function (r) { return r.test_key === key && r.test_score !== null; });
      var t = E.testByKey(key, mine[0].level);
      if (!t) return;
      var par = t.unit === "to par";
      // A test gets harder at a higher level, so only tries at today's level are compared.
      html += scoreRow(t.label, t.unit, mine.filter(function (r) { return r.level === mine[0].level; }).map(function (r) { return Number(r.test_score); }),
        !t.higherIsBetter, t.goal, function (n) { return par ? toPar(n) : n.toFixed(t.places); });
    });
    var hits = d.striking.data || [];
    if (hits.length) {
      var now = hits[0];
      html += scoreRow("Ball Striking Challenge", "out of " + now.shots,
        hits.filter(function (h) { return h.level === now.level && h.shots === now.shots; }).map(function (h) { return h.good; }),
        false, Math.ceil(now.shots * 2 / 3), String);   // two thirds moves you up a level, as in ball-striking.js
    }
    var speeds = d.speeds.data || [];
    if (speeds.length) html += scoreRow("Driver speed", "fastest swing, mph", speeds.map(function (x) { return Number(x.mph); }), false, null, String);
    var putts = d.putting.data || [], tees = d.par.data || [];
    if (putts.length) html += scoreRow("Putting Test", putts[0].low_ft + " to " + putts[0].high_ft + " ft, to par",   // only the same distances compare
      putts.filter(function (x) { return x.low_ft === putts[0].low_ft && x.high_ft === putts[0].high_ft; }).map(function (x) { return x.to_par; }), true, putts[0].target, toPar);
    if (tees.length) html += scoreRow("Operation Par", tees[0].tee + ", to par", tees.filter(function (x) { return x.tee === tees[0].tee; }).map(function (x) { return x.to_par; }), true, 0, toPar);
    if (rounds.length) html += scoreRow("Selection Game", "9 holes, to par", rounds.map(function (r) { return r.score_to_par; }), true, null, toPar);

    var failed = d.sessions.failed || d.striking.failed || d.rounds.failed || d.speeds.failed || d.putting.failed || d.par.failed;
    if (!html) {
      return '<section class="sc-scores"><h1>' + (isCoach ? "Scores" : "Your scores") + '</h1><p>' + (failed ? "We can’t load your scores right now. Try reloading the page."
        : 'Nothing yet. Save a practice, take the <a href="#ball-striking">Ball Striking Challenge</a> or play the <a href="../selection-game.html">Selection Game</a>, and your score shows up here.') + "</p></section>";
    }
    return '<section class="sc-scores"><h1>' + (isCoach ? "Scores" : "Your scores") + '</h1><table class="sc-table"><thead><tr><th scope="col">Oldest to newest</th>' +
      '<td class="sc-wide"></td><td class="sc-wide"></td><td></td><td></td><th scope="col">Latest</th><th scope="col" class="sc-wide sc-goal">Goal</th></tr></thead><tbody>' + html +
      '</tbody></table><p class="sc-key">' + (html.indexOf("sc-best") !== -1 ? "Circled is your best." : "") + (failed ? " Some scores couldn’t load." : "") + '</p><p><a class="sc-link" href="#tracking">Open Tracking</a></p></section>';
  }

  // ---------- The Process ----------
  function processHtml(d) {
    var done = (d.lessons.data || []).map(function (r) { return r.lesson; });
    var next = M.lessons.find(function (l) { return done.indexOf(l.id) === -1; });
    var quiz = done.indexOf("quiz") !== -1;
    return '<section class="sc-process"><h2>The Process</h2><ol class="sc-steps">' + STEPS.map(function (id) {
      var l = M.lessons.find(function (x) { return x.id === id; }), on = done.indexOf(id) !== -1;
      return '<li><a href="#learning/' + id + '"' + (on ? ' class="is-done"' : "") + ' aria-label="' + esc(l.title) + (on ? ", done" : "") + '">' + esc(l.badge) + "</a></li>";
    }).join("") + "</ol><p>" + (d.lessons.failed ? '<a href="#learning">Open the lessons</a>'
      : next ? (done.length ? "Next lesson: " : "Start with: ") + '<a href="#learning/' + next.id + '">' + esc(next.title) + "</a>, " + next.mins + " minutes"
      : quiz ? 'You finished every lesson. <a href="#learning">Look back at any step</a>' : 'You finished the lessons. <a href="#learning">Take the final quiz</a>') + "</p></section>";
  }

  // ---------- Put it together ----------
  function picker() {
    if (!isCoach) return "";
    return '<div class="student-pick"><label for="home-student">Golfer</label><select id="home-student">' + students.map(function (x) {
      return '<option value="' + esc(x.id) + '"' + (x.id === coachPick ? " selected" : "") + ">" + esc(fullName(x)) + "</option>";
    }).join("") + "</select></div>";
  }
  function show(sid, d) {
    var golfer = students.find(function (x) { return x.id === sid; });
    body.innerHTML = picker() + T.homeHtml(d.tasks, sid, golfer ? golfer.first_name : "", isCoach) + noteHtml(d.profile) + scoresHtml(d) + planHtml(d.plans) + '<div class="sc-two">' + processHtml(d) +
      (isCoach ? "" : '<section class="sc-book"><h2>Next lesson with Caleb</h2><p>Pick a time at GolfTRK Overland Park.</p><p><a class="sc-link" href="' + esc(document.getElementById("book-link").href) + '" target="_blank" rel="noopener">Book a lesson</a></p></section>') + "</div>";
    wireNote(sid);
    T.wire(body);
    var pick = $("#home-student");
    if (pick) pick.addEventListener("change", async function () {
      coachPick = pick.value; await load();
      var again = $("#home-student"); if (again) again.focus();
    });
  }
  function empty() {
    body.innerHTML = isCoach
      ? '<h1>No golfers yet</h1><p class="dash-lead">Add your first student. Then you can see their Home here and write them a note.</p><p><a class="btn" href="#students">Add a student</a></p>'
      : '<h1>Welcome</h1><p class="dash-lead">Your account isn’t linked to a student yet. Caleb will set that up.</p>';
  }

  await load();
  window.addEventListener("hashchange", function () { if (/^#?(home)?$/.test(window.location.hash)) load(); });
  if (sel) sel.addEventListener("change", load);
})();
