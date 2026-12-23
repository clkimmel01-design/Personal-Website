// Student dashboard: Ball Striking Challenge (Tracking section).
// Addresses: #ball-striking (scores), /new (set up), /play (enter shots), /<test id> (one test).
// Students and parents enter and see the chosen student's tests. The coach picks a student.
// Rules are Caleb's: 10 shots per club, good only when offset AND height are within the goal.
(async function () {
  "use strict";
  var P = window.Portal;
  if (!P || !P.configured) return;
  var sb = P.client;
  var body = document.getElementById("bs-body");
  if (!body) return;

  var s = await sb.auth.getSession();
  var session = s && s.data && s.data.session;
  if (!session) return;

  // ---------- Rules (change the goals here AND in supabase/ball-striking.sql) ----------
  var SHOTS = 10;
  var LEVELS = [
    { id: "beginner", name: "Beginner", goal: 10 },
    { id: "intermediate", name: "Intermediate", goal: 7 },
    { id: "skilled", name: "Skilled", goal: 5 },
    { id: "pro", name: "Pro", goal: 3 }
  ];
  var CLUBS = ["LW", "SW", "GW", "PW", "9i", "8i", "7i", "6i", "5i", "4i", "3i", "5H", "4H", "3H", "7W", "5W", "3W", "Driver"];
  var EXAMPLE = ["PW", "8i", "6i"];

  // ---------- Small helpers ----------
  function esc(t) {
    return String(t).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function $(sel) { return body.querySelector(sel); }
  function all(sel) { return Array.prototype.slice.call(body.querySelectorAll(sel)); }
  function on(sel, fn) { all(sel).forEach(function (n) { n.addEventListener("click", function () { fn(n); }); }); }
  function day(iso) { return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }); }
  function level(id) { return LEVELS.find(function (l) { return l.id === id; }) || LEVELS[0]; }
  function isGood(shot, goal) { return Boolean(shot) && Math.abs(shot[0]) <= goal && Math.abs(shot[1]) <= goal; }
  function count(shots, goal) { return shots.filter(function (x) { return isGood(x, goal); }).length; }
  function pct(good, total) { return Math.round(good / total * 100); }
  function offsetText(x) { return x === 0 ? "0" : Math.abs(x) + " " + (x > 0 ? "T" : "H"); }
  function heightText(y) { return y === 0 ? "0" : Math.abs(y) + " " + (y > 0 ? "U" : "D"); }
  function shotText(shot) { return shot ? offsetText(shot[0]) + ", " + heightText(shot[1]) : "No reading"; }
  function fullName(st) { return st.first_name + (st.last_name ? " " + st.last_name : ""); }
  function showName() { return isCoach || students.length > 1; }
  function go(path) { window.location.hash = "ball-striking" + (path ? "/" + path : ""); }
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
  var coachPick = "";        // coach: chosen student id, "" = everyone
  var tests = [], failed = false, loadNo = 0;

  function currentId() {
    if (isCoach) return coachPick;
    return (sel && sel.value) || (students[0] ? students[0].id : "");
  }
  var PRACTICE = { id: "practice", first_name: "Practice run" };   // coach only: try the test, nothing is saved
  function studentById(id) { return isCoach && id === PRACTICE.id ? PRACTICE : students.find(function (x) { return x.id === id; }); }

  async function load() {
    var no = ++loadNo, sid = currentId();
    if (!sid && !isCoach) { tests = []; return true; }
    var q = sb.from("ball_striking_tests").select("id, student_id, taken_at, level, clubs, goal_mm, good, shots");
    if (sid) q = q.eq("student_id", sid);
    var r = await q.order("taken_at", { ascending: false }).limit(300);
    if (no !== loadNo) return false;   // a newer request has started
    failed = Boolean(r.error);
    tests = r.data || [];
    return true;
  }

  // ---------- The test in progress. Kept on this device, so a reload or lost signal can't lose shots. ----------
  var KEY = "bs-draft-" + session.user.id;
  var draft = null, editing = -1;
  try { draft = JSON.parse(window.localStorage.getItem(KEY)); } catch (e) { draft = null; }
  if (draft && !(Array.isArray(draft.clubs) && draft.clubs.length && studentById(draft.studentId))) draft = null;

  function keep() {
    try {
      if (draft) window.localStorage.setItem(KEY, JSON.stringify(draft));
      else window.localStorage.removeItem(KEY);
    } catch (e) { /* private browsing: the test still works until the page is closed */ }
  }
  function entered(d) { return d.clubs.reduce(function (n, c) { return n + c.shots.length; }, 0); }

  // ---------- Club face picture. Toe on the left, heel on the right. The square is the goal. ----------
  function face(club, shots, goal, big) {
    var wood = /W$|H$|Driver/.test(club) && !/^[LSGP]W$/.test(club);
    var shape = wood
      ? "M-46 2 C-46 -20 -24 -27 0 -27 C26 -27 45 -16 45 0 C45 17 24 26 0 26 C-26 26 -46 20 -46 2 Z"
      : "M-42 14 C-45 -4 -43 -24 -33 -30 C-28 -33 -22 -31 -17 -29 L38 -9 L38 18 C38 23 34 25 29 25 L-30 25 C-38 25 -41 21 -42 14 Z";
    var lines = "";
    if (!wood) for (var g = -10; g <= 18; g += 7) lines += '<line x1="-26" x2="28" y1="' + g + '" y2="' + g + '" class="bs-groove"/>';
    var dots = shots.map(function (shot, i) {
      if (!shot) return "";
      var x = Math.max(-49, Math.min(49, -shot[0])), y = Math.max(-33, Math.min(33, -shot[1]));
      return '<g class="' + (isGood(shot, goal) ? "bs-hit" : "bs-miss") + '"><circle cx="' + x + '" cy="' + y + '" r="2.9"/>' +
        (big ? '<text x="' + x + '" y="' + (y + 1.3) + '" text-anchor="middle">' + (i + 1) + "</text>" : "") + "</g>";
    }).join("");
    return '<svg class="bs-face" viewBox="-54 -38 108 82" role="img" aria-label="' + esc(club) + " face: " + count(shots, goal) + " of " + shots.length + ' shots inside the goal square">' +
      '<path d="' + shape + '" class="bs-shape"/>' + lines +
      '<rect x="' + -goal + '" y="' + -goal + '" width="' + goal * 2 + '" height="' + goal * 2 + '" class="bs-goal"/>' +
      '<path d="M-1.5 0H1.5M0 -1.5V1.5" class="bs-center"/>' + dots +
      '<text x="-52" y="42" class="bs-side">Toe</text><text x="52" y="42" text-anchor="end" class="bs-side">Heel</text></svg>';
  }

  // ---------- Scores (first screen) ----------
  function rules() {
    return '<details class="bs-rules"><summary>How it works</summary><ol>' +
      "<li><b>Clubs.</b> Choose any clubs. Use the same ones when you retest so the scores compare.</li>" +
      "<li><b>Skill level.</b> Choose it before the first shot. It sets your impact goal.</li>" +
      "<li><b>Shots.</b> Hit 10 shots with each club. Every shot counts, including mishits.</li>" +
      "<li><b>Record.</b> After each shot, enter impact offset and impact height in millimeters from the center of the face, with a direction for each.</li>" +
      "<li><b>Score.</b> A shot is good when both offset and height are within your goal. Each club is scored out of 10.</li></ol>" +
      '<div class="scroll"><table class="lb"><thead><tr><th>Skill level</th><th>Goal for both offset and height</th></tr></thead><tbody>' +
      LEVELS.map(function (l) { return "<tr><td>" + l.name + "</td><td>" + l.goal + " mm or less</td></tr>"; }).join("") +
      "</tbody></table></div></details>";
  }

  function stat(label, value) { return '<div class="gr-stat"><span>' + esc(label) + "</span><b>" + esc(value) + "</b></div>"; }

  function head(title, lead) {
    return '<h1 tabindex="-1">' + esc(title) + "</h1>" + (lead ? '<p class="dash-lead">' + esc(lead) + "</p>" : "");
  }

  function home() {
    var html = head("Ball Striking Challenge", "Hit 10 shots with each club and see how close to the center of the face you strike it.");
    if (!students.length && !isCoach) {
      body.innerHTML = html + '<p class="empty">Your account isn’t linked to a student yet. Caleb will set that up.</p>' + rules();
      return;
    }
    if (isCoach) {
      html += '<div class="student-pick bs-pick"><label for="bs-student">Viewing</label><select id="bs-student"><option value="">All students</option>' +
        students.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === coachPick ? " selected" : "") + ">" + esc(fullName(x)) + "</option>"; }).join("") + "</select></div>";
    }
    if (draft) {
      var st = studentById(draft.studentId);
      html += '<div class="bs-resume"><p><b>Test in progress' + (showName() ? ": " + esc(st.first_name) : "") + "</b><br>" + entered(draft) + " of " + draft.clubs.length * SHOTS + ' shots entered</p>' +
        '<div class="bs-row"><a class="btn" href="#ball-striking/play">Keep going</a><button type="button" class="link-btn" data-discard>Discard it</button></div></div>';
    } else {
      html += '<p><a class="btn" href="#ball-striking/new">Start a test</a></p>';
    }
    if (failed) html += '<p class="portal-msg is-error">Couldn’t load saved tests. Try reloading the page.</p>';
    else if (!tests.length) html += '<div class="dash-empty bs-gap"><p><strong>No tests yet.</strong> Scores will show up here after the first one.</p></div>';
    else if (isCoach && !coachPick) html += '<h2 class="gr-h2 bs-gap">Latest tests</h2>' + table(tests.slice(0, 100), true);
    else html += progress();
    body.innerHTML = html + rules();

    on("[data-discard]", function (b) {
      if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Tap again to discard"; return; }
      draft = null; keep(); home();
    });
    var pick = $("#bs-student");
    if (pick) pick.addEventListener("change", async function () {
      coachPick = pick.value;
      if (await load()) { route(); var again = $("#bs-student"); if (again) again.focus(); }
    });
    wireProgress();
  }

  function table(list, names) {
    return '<div class="scroll"><table class="lb gr-table"><thead><tr><th>Date</th>' + (names ? "<th>Student</th>" : "") +
      '<th class="n">Good shots</th><th>Level</th><th>Clubs</th></tr></thead><tbody>' +
      list.map(function (t) {
        var st = names && studentById(t.student_id);
        return '<tr><td><a href="#ball-striking/' + esc(t.id) + '">' + day(t.taken_at) + "</a></td>" + (names ? "<td>" + esc(st ? fullName(st) : "") + "</td>" : "") +
          '<td class="n"><b>' + t.good + "/" + t.shots + "</b></td><td>" + level(t.level).name + "</td><td>" +
          t.clubs.map(function (c) { return esc(c.club) + " " + count(c.shots, t.goal_mm); }).join(", ") + "</td></tr>";
      }).join("") + "</tbody></table></div>";
  }

  // Scores only compare at the same level, so progress uses the level of the latest test.
  var chartClub = "";
  function points() {
    var same = tests.filter(function (t) { return t.level === tests[0].level; }).slice().reverse();
    if (!chartClub) return same.map(function (t) { return { at: t.taken_at, good: t.good, total: t.shots }; });
    return same.reduce(function (list, t) {
      var c = t.clubs.find(function (x) { return x.club === chartClub; });
      if (c) list.push({ at: t.taken_at, good: count(c.shots, t.goal_mm), total: SHOTS });
      return list;
    }, []);
  }

  function progress() {
    var latest = tests[0], lv = level(latest.level);
    var same = tests.filter(function (t) { return t.level === latest.level; });
    var names = CLUBS.filter(function (n) { return same.some(function (t) { return t.clubs.some(function (c) { return c.club === n; }); }); });
    if (names.indexOf(chartClub) === -1) chartClub = "";
    var best = same.reduce(function (b, t) { return Math.max(b, pct(t.good, t.shots)); }, 0);

    var html = '<div class="gr-stats bs-gap bs-stats">' + stat("Latest", latest.good + "/" + latest.shots) + stat("Best, " + lv.name, best + "%") + stat("Tests", tests.length) + "</div>";
    if (same.length > 1) {
      html += '<div class="gr-chart-box"><div class="bs-chart-head"><h2>Good shots over time</h2><select id="bs-club" aria-label="Club shown in the chart"><option value="">All clubs</option>' +
        names.map(function (n) { return "<option" + (n === chartClub ? " selected" : "") + ">" + esc(n) + "</option>"; }).join("") + '</select></div><div id="bs-chart"></div>' +
        '<p class="auth-small">Tests at the ' + lv.name + " level (" + lv.goal + " mm). Higher is better.</p></div>";
    }
    html += '<h2 class="gr-h2">By club, ' + lv.name + ' level</h2><div class="scroll"><table class="lb gr-table"><thead><tr><th>Club</th><th class="n">Latest</th><th class="n">Change</th><th class="n">Best</th></tr></thead><tbody>' +
      names.map(function (n) {
        var scores = [];
        same.forEach(function (t) { t.clubs.forEach(function (c) { if (c.club === n) scores.push(count(c.shots, t.goal_mm)); }); });
        var ch = scores.length > 1 ? scores[0] - scores[1] : null;
        return "<tr><td>" + esc(n) + '</td><td class="n"><b>' + scores[0] + '/10</b></td><td class="n">' + (ch === null ? "–" : ch > 0 ? "+" + ch : ch) +
          '</td><td class="n">' + Math.max.apply(null, scores) + "/10</td></tr>";
      }).join("") + '</tbody></table></div><h2 class="gr-h2">All tests</h2>' + table(tests, false);
    return html;
  }

  function wireProgress() {
    var box = $("#bs-chart"), pick = $("#bs-club");
    if (!box) return;
    box.innerHTML = chart(points());
    pick.addEventListener("change", function () { chartClub = pick.value; box.innerHTML = chart(points()); });
  }

  function chart(list) {
    if (list.length < 2) return '<p class="empty">One test with this club so far. The line starts after the second.</p>';
    var W = 640, H = 240, L = 66, R = 16, T = 18, B = 40, n = list.length;
    function x(i) { return (L + i * (W - L - R) / (n - 1)).toFixed(1); }
    function y(p) { return (T + (100 - p.good / p.total * 100) * (H - T - B) / 100).toFixed(1); }
    var grid = [0, 25, 50, 75, 100].map(function (v) {
      var gy = y({ good: v, total: 100 });
      return '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + gy + '" y2="' + gy + '" class="gr-grid"/><text x="' + (L - 8) + '" y="' + (Number(gy) + 4) + '" text-anchor="end" class="gr-axis">' + v + "%</text>";
    }).join("");
    return '<svg class="gr-chart" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Percent of good shots in each test, oldest to newest">' + grid +
      '<polyline class="gr-line" points="' + list.map(function (p, i) { return x(i) + "," + y(p); }).join(" ") + '"/>' +
      list.map(function (p, i) { return '<circle cx="' + x(i) + '" cy="' + y(p) + '" r="4" class="gr-dot"><title>' + day(p.at) + ": " + p.good + " of " + p.total + "</title></circle>"; }).join("") +
      '<text x="' + L + '" y="' + (H - 8) + '" class="gr-axis">' + day(list[0].at) + '</text><text x="' + (W - R) + '" y="' + (H - 8) + '" text-anchor="end" class="gr-axis">' + day(list[n - 1].at) + "</text></svg>";
  }

  // ---------- Set up a test ----------
  function setup() {
    if (draft || !(students.length || isCoach)) { go(draft ? "play" : ""); return; }
    var picked, lv;
    function fromLast(sid) {   // same clubs and level as last time, so a retest compares
      var last = tests.find(function (t) { return t.student_id === sid; });
      picked = last ? last.clubs.map(function (c) { return c.club; }) : EXAMPLE.slice();
      lv = last ? last.level : "";
    }
    fromLast(currentId());
    body.innerHTML = '<a class="ln-back" href="#ball-striking">Back</a>' + head("Start a test") +
      (isCoach ? '<div class="student-pick"><label for="bs-who">Student</label><select id="bs-who"><option value="">Choose a student</option><option value="practice">Practice run (not saved)</option>' +
        students.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === coachPick ? " selected" : "") + ">" + esc(fullName(x)) + "</option>"; }).join("") + "</select></div>" : "") +
      '<fieldset class="bs-set"><legend>1. Skill level</legend><div class="bs-levels">' +
      LEVELS.map(function (l) { return '<button type="button" class="ln-chip" data-level="' + l.id + '"><b>' + l.name + "</b><small>" + l.goal + " mm or less</small></button>"; }).join("") + "</div></fieldset>" +
      '<fieldset class="bs-set"><legend>2. Clubs</legend><p class="auth-small">Use the same clubs each time so your scores compare.</p><div class="bs-clubs">' +
      CLUBS.map(function (c) { return '<button type="button" class="ln-chip" data-club="' + c + '">' + c + "</button>"; }).join("") + "</div></fieldset>" +
      '<p class="bs-total" role="status"></p><button type="button" class="btn" id="bs-begin">Start hitting</button><p class="portal-msg" id="bs-msg" role="status" hidden></p>';

    function paint() {
      all("[data-level]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.level === lv)); });
      all("[data-club]").forEach(function (b) { b.setAttribute("aria-pressed", String(picked.indexOf(b.dataset.club) !== -1)); });
      $(".bs-total").textContent = picked.length + (picked.length === 1 ? " club, " : " clubs, ") + picked.length * SHOTS + " shots";
    }
    paint();
    on("[data-level]", function (b) { lv = b.dataset.level; paint(); });
    on("[data-club]", function (b) {
      var i = picked.indexOf(b.dataset.club);
      if (i === -1) picked.push(b.dataset.club); else picked.splice(i, 1);
      paint();
    });
    var who = $("#bs-who");
    if (who) who.addEventListener("change", function () { fromLast(who.value); paint(); });
    on("#bs-begin", function () {
      var sid = who ? who.value : currentId();
      var msg = !sid ? "Choose a student first." : !lv ? "Choose a skill level first." : !picked.length ? "Choose at least one club." : picked.length > 14 ? "Choose 14 clubs or fewer." : "";
      if (msg) { P.say($("#bs-msg"), msg, "error"); return; }
      draft = { id: newId(), studentId: sid, level: lv, at: 0,
        clubs: CLUBS.filter(function (c) { return picked.indexOf(c) !== -1; }).map(function (c) { return { club: c, shots: [] }; }) };
      editing = -1; keep(); go("play");
    });
  }

  // ---------- Enter shots ----------
  function play() {
    if (!draft) { go(""); return; }
    var lv = level(draft.level), c = draft.clubs[draft.at], n = c.shots.length;
    var i = editing !== -1 ? editing : n, full = n >= SHOTS && editing === -1;
    var st = studentById(draft.studentId);
    var html = '<a class="ln-back" href="#ball-striking">Save and finish later</a>' +
      '<p class="ln-step">' + (showName() ? esc(st.first_name) + ". " : "") + "Club " + (draft.at + 1) + " of " + draft.clubs.length + ". Goal: " + lv.goal + " mm or less (" + lv.name + ")</p>" +
      '<h1 tabindex="-1">' + esc(c.club) + (full ? ": " + count(c.shots, lv.goal) + " out of 10" : ": shot " + (i + 1) + " of 10") + "</h1>" +
      '<div class="bs-play"><div class="bs-pic">' + face(c.club, c.shots, lv.goal, true) + "</div><div>";
    if (full) {
      var left = draft.clubs.findIndex(function (x) { return x.shots.length < SHOTS; });
      html += '<p>Tap a shot below to fix it.</p><div class="bs-row">' +
        (left !== -1 ? '<button type="button" class="btn" data-goto="' + left + '">Next club: ' + esc(draft.clubs[left].club) + "</button>"
          : '<button type="button" class="btn" id="bs-save">' + (draft.studentId === PRACTICE.id ? "See my score" : "Save my test") + "</button>") + "</div>";
    } else {
      html += '<form id="bs-form" novalidate>' + entry("x", "Impact offset (mm)", "T", "Toe", "H", "Heel") + entry("y", "Impact height (mm)", "U", "Up", "D", "Down") +
        '<div class="bs-row"><button type="submit" class="btn">' + (editing !== -1 ? "Update shot" : "Save shot") + "</button>" +
        '<button type="button" class="link-btn" id="bs-none">Mishit, no reading</button></div></form>';
    }
    html += '<p class="portal-msg" id="bs-msg" role="status" aria-live="polite" hidden></p></div></div><ol class="bs-shots">';
    for (var k = 0; k < SHOTS; k++) {
      var shot = c.shots[k], filled = k < n;
      html += "<li>" + (filled ? '<button type="button" data-shot="' + k + '" class="' + (isGood(shot, lv.goal) ? "is-good" : "is-miss") + '"' + (k === editing ? ' aria-current="true"' : "") +
        ' aria-label="Shot ' + (k + 1) + ": " + shotText(shot) + (isGood(shot, lv.goal) ? ", good" : ", miss") + '. Tap to fix"><small>' + (k + 1) + "</small>" + (shot ? offsetText(shot[0]) + "<br>" + heightText(shot[1]) : "No<br>reading") + "</button>"
        : '<span aria-hidden="true"><small>' + (k + 1) + "</small></span>") + "</li>";
    }
    html += "</ol>";
    if (draft.clubs.length > 1) {
      html += '<div class="bs-clubs bs-tabs" role="group" aria-label="Clubs in this test">' + draft.clubs.map(function (x, j) {
        return '<button type="button" class="ln-chip" data-goto="' + j + '" aria-pressed="' + (j === draft.at) + '">' + esc(x.club) + " <small>" + (x.shots.length < SHOTS ? x.shots.length + " hit" : count(x.shots, lv.goal) + "/10") + "</small></button>";
      }).join("") + "</div>";
    }
    body.innerHTML = html;

    on("[data-goto]", function (b) { draft.at = Number(b.dataset.goto); editing = -1; keep(); play(); focusTop(); });
    on("[data-shot]", function (b) { editing = Number(b.dataset.shot); play(); $("#bs-x").focus(); });
    on("#bs-save", saveTest);
    if (!full) wireEntry(c, i);
  }

  function entry(axis, label, plus, plusName, minus, minusName) {
    function chip(sign, letter, name) { return '<button type="button" class="ln-chip" data-axis="' + axis + '" data-sign="' + sign + '" aria-pressed="false"><b>' + letter + "</b> " + name + "</button>"; }
    return '<div class="bs-entry"><label for="bs-' + axis + '">' + label + '</label><div class="bs-row"><input id="bs-' + axis + '" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="2" autocomplete="off" placeholder="0">' +
      chip(1, plus, plusName) + chip(-1, minus, minusName) + "</div></div>";
  }

  function wireEntry(c, i) {
    var sign = { x: 0, y: 0 }, old = editing !== -1 ? c.shots[i] : null, form = $("#bs-form");
    function paint(axis) {
      var zero = /^0+$/.test($("#bs-" + axis).value.trim());
      if (zero) sign[axis] = 0;
      all('[data-axis="' + axis + '"]').forEach(function (b) {
        b.disabled = zero;   // dead center has no direction
        b.setAttribute("aria-pressed", String(Number(b.dataset.sign) === sign[axis]));
      });
    }
    ["x", "y"].forEach(function (axis, k) {
      var input = $("#bs-" + axis);
      if (old) { input.value = Math.abs(old[k]); sign[axis] = Math.sign(old[k]); }
      input.addEventListener("input", function () { paint(axis); });
      paint(axis);
    });
    on("[data-axis]", function (b) {
      sign[b.dataset.axis] = Number(b.dataset.sign); paint(b.dataset.axis);
      if (b.dataset.axis === "x" && !$("#bs-y").value) $("#bs-y").focus();
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var shot = [], msg = "";
      [["x", "offset", "Toe or Heel"], ["y", "height", "Up or Down"]].forEach(function (a) {
        var v = $("#bs-" + a[0]).value.trim();
        if (!msg && !/^\d{1,2}$/.test(v)) msg = "Enter the impact " + a[1] + " as a whole number. Use 0 for dead center.";
        else if (!msg && Number(v) && !sign[a[0]]) msg = "Tap " + a[2] + " for the impact " + a[1] + ".";
        shot.push(Number(v) ? Number(v) * sign[a[0]] : 0);
      });
      if (msg) { P.say($("#bs-msg"), msg, "error"); return; }
      record(shot);
    });
    on("#bs-none", function () { record(null); });

    function record(shot) {
      c.shots[i] = shot;
      editing = -1; keep(); play();
      var good = isGood(shot, level(draft.level).goal);
      P.say($("#bs-msg"), "Shot " + (i + 1) + ": " + shotText(shot) + ". " + (good ? "Good strike." : "Outside the goal."), good ? "ok" : "info");
      var next = $("#bs-x");
      if (next) next.focus({ preventScroll: true });
    }
  }

  async function saveTest() {
    var btn = $("#bs-save"), d = draft;
    if (d.studentId === PRACTICE.id) {
      var goal = level(d.level).goal;
      draft = null; keep();
      detail({ student_id: d.studentId, taken_at: new Date().toISOString(), level: d.level, goal_mm: goal, clubs: d.clubs, shots: d.clubs.length * SHOTS,
        good: d.clubs.reduce(function (n, c) { return n + count(c.shots, goal); }, 0) });
      focusTop();
      return;
    }
    P.busy(btn, true, "Saving…");
    var error;
    try {
      error = (await sb.from("ball_striking_tests").insert({ id: d.id, student_id: d.studentId, level: d.level,
        clubs: d.clubs.map(function (c) { return { club: c.club, shots: c.shots }; }) })).error;
    } catch (e) { error = e; }
    // 23505 = this test id is already saved (an earlier try got through but the reply was lost)
    if (error && error.code !== "23505") {
      P.busy(btn, false);
      P.say($("#bs-msg"), "Couldn’t save yet. Your shots are safe on this device. Check your connection and tap Save again.", "error");
      return;
    }
    draft = null; keep();
    if (isCoach) coachPick = d.studentId;
    else if (sel && sel.value !== d.studentId) { sel.value = d.studentId; sel.dispatchEvent(new Event("change")); }
    await load();
    go(tests.some(function (t) { return t.id === d.id; }) ? d.id : "");
  }

  // ---------- One saved test ----------
  function average(shots) {
    var read = shots.filter(Boolean);
    if (!read.length) return "No readings";
    function mean(k) { return Math.round(read.reduce(function (a, x) { return a + x[k]; }, 0) / read.length) || 0; }
    return "Average strike: " + shotText([mean(0), mean(1)]);
  }

  function detail(t) {
    var lv = level(t.level), st = studentById(t.student_id);
    body.innerHTML = '<a class="ln-back" href="#ball-striking">Back to all scores</a>' +
      head(t.good + " good shots out of " + t.shots, (showName() && st ? fullName(st) + ", " : "") + day(t.taken_at) + ", " + lv.name + " (" + t.goal_mm + " mm or less)") +
      '<div class="bs-cards">' + t.clubs.map(function (c) {
        return '<section class="bs-card"><h2>' + esc(c.club) + "<b>" + count(c.shots, t.goal_mm) + "/10</b></h2>" + face(c.club, c.shots, t.goal_mm, false) +
          '<p class="auth-small">' + average(c.shots) + "</p><details><summary>All 10 shots</summary><ol>" +
          c.shots.map(function (x) { return "<li>" + shotText(x) + (isGood(x, t.goal_mm) ? " <b>Good</b>" : "") + "</li>"; }).join("") + "</ol></details></section>";
      }).join("") + "</div>" +
      '<p class="auth-small">The square is the goal area. T = toe, H = heel, U = up, D = down, in mm from the center of the face.</p>' +
      (isCoach && t.id ? '<button type="button" class="link-btn" id="bs-delete">Delete this test</button><p class="portal-msg" id="bs-msg" role="status" hidden></p>' : "");
    on("#bs-delete", async function (b) {
      if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Tap again to delete for good"; return; }
      b.disabled = true;
      var r = await sb.from("ball_striking_tests").delete().eq("id", t.id);
      if (r.error) { b.disabled = false; P.say($("#bs-msg"), "Couldn’t delete it. Please try again.", "error"); return; }
      await load(); go("");
    });
  }

  // ---------- Address bar ----------
  function focusTop() {
    window.scrollTo(0, 0);
    var h = $("h1");
    if (h) h.focus({ preventScroll: true });
  }
  function route(e) {
    var parts = window.location.hash.replace("#", "").split("/");
    if (parts[0] !== "ball-striking") return;
    var t = tests.find(function (x) { return x.id === parts[1]; });
    editing = -1;
    if (parts[1] === "new") setup();
    else if (parts[1] === "play") play();
    else if (t) detail(t);
    else home();
    if (e) focusTop();
  }

  await load();
  window.addEventListener("hashchange", route);
  if (sel) sel.addEventListener("change", async function () { if (await load()) route(); });
  route();
})();
