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
  function day(d) { return new Date(d + "T12:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }); }
  function level(id) { return LEVELS.find(function (l) { return l.id === id; }) || LEVELS[0]; }
  function isGood(shot, goal) { return Boolean(shot) && Math.abs(shot[0]) <= goal && Math.abs(shot[1]) <= goal; }
  function count(shots, goal) { return shots.filter(function (x) { return isGood(x, goal); }).length; }
  function today() { var d = new Date(); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function need(total) { return Math.ceil(total * 2 / 3); }   // good shots needed to move up a level
  function scoreAt(t, goal) { return t.clubs.reduce(function (n, c) { return n + count(c.shots, goal); }, 0); }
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
    var q = sb.from("ball_striking_tests").select("id, student_id, played_on, taken_at, level, clubs, goal_mm, good, shots");
    if (sid) q = q.eq("student_id", sid);
    var r = await q.order("played_on", { ascending: false }).order("taken_at", { ascending: false }).limit(300);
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

  // ---------- Club picture, in mm. Toe on the left, heel on the right. The square is the goal. ----------
  // mode: "num" = numbered shots, "heat" = heatmap
  var HEADS = {
    iron: { box: [-52, -42, 118, 74],
      head: "M36 19 C20 23 -10 24 -28 21 C-38 19 -44 8 -44 -8 C-44 -24 -38 -33 -29 -33 C-23 -33 -18 -30 -12 -27 L29 -9 C33 -7.5 36 -9 38.5 -13.5 L48 -31.5 L57.5 -26.5 L47.5 -5 C44 5 43 16 36 19 Z",
      face: "M27 18.6 C12 21 -8 21.5 -23 20 L-23 -29.6 C-19 -30 -15 -28 -12 -26 L27 -8.8 Z", grooves: [-25, 25, -15, 17] },
    wedge: { box: [-52, -45, 118, 80],
      head: "M36 18 C22 26 -8 29 -27 24 C-39 20 -45 8 -45 -9 C-45 -27 -38 -37 -28 -37 C-21 -37 -16 -33 -10 -29 L29 -9 C33 -7.5 36 -9 38.5 -13.5 L48 -31.5 L57.5 -26.5 L47.5 -5 C44 5 43 14 36 18 Z",
      face: "M27 20.8 C12 25 -8 25.8 -23 24 L-23 -35.6 C-18 -35 -14 -31.5 -10 -28.4 L27 -9.4 Z", grooves: [-25, 25, -15, 20] },
    driver: { box: [-66, -48, 136, 86], wood: [1, 1] },
    fairway: { box: [-54, -42, 118, 74], wood: [0.78, 0.68] },
    hybrid: { box: [-52, -42, 118, 74], wood: [0.7, 0.72] }
  };
  function headFor(club) {
    return HEADS[club === "Driver" ? "driver" : /^[LSGP]W$/.test(club) ? "wedge" : /W$/.test(club) ? "fairway" : /H$/.test(club) ? "hybrid" : "iron"];
  }
  var WOOD_HEAD = "M-59 3 C-60 -20 -38 -39 -6 -40 C26 -40 52 -26 55 -4 C56 16 36 30 2 31 C-34 31 -58 21 -59 3 Z";
  var WOOD_FACE = "M-53 2 C-53 -15 -34 -26 -5 -27 C24 -27 47 -18 49 -2 C50 13 32 24 2 25 C-31 25 -53 17 -53 2 Z";
  var picNo = 0;

  function clubArt(h, id) {
    var b = h.box, top = b[1] - 2;
    var g = '<defs><linearGradient id="' + id + 's" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f6f7"/><stop offset=".45" stop-color="#b9bfc3"/><stop offset=".7" stop-color="#dde1e3"/><stop offset="1" stop-color="#8c9498"/></linearGradient>' +
      '<linearGradient id="' + id + 'f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b3b9bd"/><stop offset="1" stop-color="#989fa4"/></linearGradient>' +
      '<linearGradient id="' + id + 'b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a5054"/><stop offset=".35" stop-color="#1b1e20"/><stop offset="1" stop-color="#33383b"/></linearGradient>' +
      '<linearGradient id="' + id + 'h" gradientUnits="userSpaceOnUse" x1="44" y1="-24" x2="53" y2="-19"><stop offset="0" stop-color="#8c9498"/><stop offset=".4" stop-color="#f4f6f7"/><stop offset="1" stop-color="#7d8589"/></linearGradient>';
    function lines(x1, x2, y1, y2, gap, cls) {
      var out = "";
      for (var y = y1; y <= y2; y += gap) out += '<line x1="' + x1 + '" x2="' + x2 + '" y1="' + y + '" y2="' + y + '" class="' + cls + '"/>';
      return out;
    }
    if (h.wood) {
      var t = 'transform="scale(' + h.wood.join(" ") + ')"', hx = 44 * h.wood[0], hy = -20 * h.wood[1], up = hy - top;
      return g + '<clipPath id="' + id + 'c"><path d="' + WOOD_FACE + '" ' + t + "/></clipPath></defs>" +
        '<path d="M' + (hx - 5) + " " + (hy + 6) + " L" + (hx - 4 + up * 0.5) + " " + top + " h9 L" + (hx + 6) + " " + (hy + 10) + ' Z" fill="#1b1e20"/>' +
        '<path d="' + WOOD_HEAD + '" ' + t + ' fill="url(#' + id + 'b)"/><path d="' + WOOD_FACE + '" ' + t + ' fill="url(#' + id + 'f)" stroke="#e8ebec" stroke-width=".8"/>' +
        '<g clip-path="url(#' + id + 'c)">' + lines(-60, -17, -24, 24, 4, "bs-groove") + lines(17, 60, -24, 24, 4, "bs-groove") + "</g>";
    }
    var gr = h.grooves;
    return g + '<clipPath id="' + id + 'c"><path d="' + h.head + '"/></clipPath><clipPath id="' + id + 'g"><path d="' + h.face + '"/></clipPath></defs>' +
      '<path d="M50 -31 L56 -28 L' + (56 + (-28 - top) * 0.53) + " " + top + " h-6.5 Z" + '" fill="url(#' + id + 'h)"/>' +          // shaft
      '<path d="M48.6 -32.6 L58.2 -27.6 L61.2 -33.6 L52.4 -38.4 Z" fill="#1b1e20"/>' +                                             // ferrule
      '<path d="' + h.head + '" fill="url(#' + id + 's)" stroke="#6d7478" stroke-width=".6"/>' +
      '<path d="' + h.face + '" fill="url(#' + id + 'f)"/><g clip-path="url(#' + id + 'g)">' + lines(gr[0], gr[1] + 4, gr[2], gr[3], 3.2, "bs-groove") + "</g>";
  }

  // Heat: every shot adds a soft 5 mm spot; the hottest color is where the most shots overlap.
  var HEAT = [[255, 236, 150], [253, 174, 60], [236, 90, 35], [165, 15, 21]];
  function heatImage(h, shots) {
    var k = 2, b = h.box, w = b[2] * k, ht = b[3] * k, sum = new Float32Array(w * ht), sd = 5 * k, max = 0;
    shots.forEach(function (shot) {
      if (!shot) return;
      var cx = (-shot[0] - b[0]) * k, cy = (-shot[1] - b[1]) * k, reach = sd * 3;
      for (var y = Math.max(0, Math.ceil(cy - reach)); y < Math.min(ht, cy + reach); y++) {
        for (var x = Math.max(0, Math.ceil(cx - reach)); x < Math.min(w, cx + reach); x++) {
          var v = sum[y * w + x] += Math.exp(-((x - cx) * (x - cx) + (y - cy) * (y - cy)) / (2 * sd * sd));
          if (v > max) max = v;
        }
      }
    });
    var c = document.createElement("canvas"); c.width = w; c.height = ht;
    var ctx = c.getContext("2d"), img = ctx.createImageData(w, ht);
    for (var i = 0; max && i < sum.length; i++) {
      var f = sum[i] / max, p = Math.min(2.999, f * 3), lo = HEAT[Math.floor(p)], hi = HEAT[Math.floor(p) + 1], m = p % 1;
      for (var n = 0; n < 3; n++) img.data[i * 4 + n] = lo[n] + (hi[n] - lo[n]) * m;
      img.data[i * 4 + 3] = f < 0.06 ? 0 : Math.min(1, (f - 0.06) * 4) * 225;
    }
    ctx.putImageData(img, 0, 0);
    return '<image x="' + b[0] + '" y="' + b[1] + '" width="' + b[2] + '" height="' + b[3] + '" href="' + c.toDataURL() + '"/>';
  }

  function face(club, shots, goal, mode) {
    var h = headFor(club), b = h.box, id = "bs" + (++picNo), heat = mode === "heat";
    var right = b[0] + b[2], bottom = b[1] + b[3];
    var marks = heat ? '<g clip-path="url(#' + id + 'c)">' + heatImage(h, shots) + "</g>" : shots.map(function (shot, i) {
      if (!shot) return "";
      var x = Math.max(b[0] + 4, Math.min(right - 4, -shot[0])), y = Math.max(b[1] + 4, Math.min(bottom - 4, -shot[1]));
      return '<g class="' + (isGood(shot, goal) ? "bs-hit" : "bs-miss") + '"><circle cx="' + x + '" cy="' + y + '" r="2.9"/>' +
        (mode === "num" ? '<text x="' + x + '" y="' + (y + 1.3) + '" text-anchor="middle">' + (i + 1) + "</text>" : "") + "</g>";
    }).join("");
    return '<svg class="bs-face" viewBox="' + b.join(" ") + '" role="img" aria-label="' + esc(club) + (heat ? " heatmap: " : " face: ") + count(shots, goal) + " of " + shots.length + " shots inside the goal square. " + esc(missText(shots, goal)) + '">' +
      clubArt(h, id) + (heat ? marks : "") +
      '<rect x="' + -goal + '" y="' + -goal + '" width="' + goal * 2 + '" height="' + goal * 2 + '" class="bs-goal' + (heat ? " is-heat" : "") + '"/>' +
      '<path d="M-1.5 0H1.5M0 -1.5V1.5" class="bs-center"/>' + (heat ? "" : marks) +
      '<text x="' + (b[0] + 2) + '" y="' + (bottom - 2) + '" class="bs-side">Toe</text><text x="' + (right - 2) + '" y="' + (bottom - 2) + '" text-anchor="end" class="bs-side">Heel</text></svg>';
  }
  var LEGEND = '<p class="bs-legend"><span>Fewer shots</span><svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="bs-key">' +
    HEAT.map(function (c, i) { return '<stop offset="' + i / 3 + '" stop-color="rgb(' + c.join(",") + ')"/>'; }).join("") +
    '</linearGradient></defs><rect width="100" height="10" fill="url(#bs-key)"/></svg><span>More shots</span></p>';

  // ---------- What the shots say ----------
  // Which side of the goal square the misses fall on. A low toe shot counts for both low and toe.
  var SIDES = [["Toe", function (x, g) { return x[0] > g; }], ["Heel", function (x, g) { return x[0] < -g; }],
    ["High", function (x, g) { return x[1] > g; }], ["Low", function (x, g) { return x[1] < -g; }]];
  function misses(shots, goal) {
    var read = shots.filter(Boolean);
    return { total: shots.length - count(shots, goal), none: shots.length - read.length,
      sides: SIDES.map(function (side) { return { name: side[0], n: read.filter(function (x) { return side[1](x, goal); }).length }; }) };
  }
  function topMiss(shots, goal) {
    var m = misses(shots, goal), max = Math.max.apply(null, m.sides.map(function (x) { return x.n; }));
    if (!m.total) return { name: "None", n: 0, total: 0 };
    if (!max) return { name: "No reading", n: m.none, total: m.total };
    var top = m.sides.filter(function (x) { return x.n === max; }).map(function (x) { return x.name; });
    return { name: top.length > 2 ? "No pattern" : top.join(" and ").replace(/ and (.)/, function (a, c) { return " and " + c.toLowerCase(); }), n: max, total: m.total, tie: top.length > 1 };
  }
  function missText(shots, goal) {
    var t = topMiss(shots, goal);
    if (!t.total) return "No misses";
    if (t.name === "No pattern") return "Misses: no clear pattern";
    return "Most common miss: " + t.name.toLowerCase() + " (" + t.n + (t.tie ? " each" : "") + " of " + t.total + ")";
  }
  function numbers(shots) {
    var read = shots.filter(Boolean), n = read.length;
    if (!n) return null;
    function mean(k) { return read.reduce(function (a, x) { return a + x[k]; }, 0) / n; }
    var mx = mean(0), my = mean(1);
    function away(x, y) { return read.reduce(function (a, p) { return a + Math.hypot(p[0] - x, p[1] - y); }, 0) / n; }
    return { avg: [Math.round(mx) || 0, Math.round(my) || 0], dist: away(0, 0).toFixed(1), spread: away(mx, my).toFixed(1) };
  }
  function facts(shots, goal) {
    var n = numbers(shots);
    return '<ul class="bs-facts"><li>' + missText(shots, goal) + "</li>" + (n ?
      "<li>Average strike: <b>" + shotText(n.avg) + "</b></li><li>Average distance from center: <b>" + n.dist + " mm</b></li><li>Spread: <b>" + n.spread + " mm</b></li>" : "<li>No readings</li>") + "</ul>";
  }
  var GLOSSARY = '<p class="auth-small">T = toe, H = heel, U = up, D = down, in mm from the center of the face. Spread is how far apart the strikes are from each other: a small spread away from the center means a repeatable strike in the wrong spot.</p>';

  // ---------- Levels: score two thirds of your shots to move up ----------
  function passed(t) { return t.good >= need(t.shots); }
  function stage(list) {   // the level to work on now
    var top = -1;
    list.forEach(function (t) { if (passed(t)) top = Math.max(top, LEVELS.indexOf(level(t.level))); });
    var last = list.length ? LEVELS.indexOf(level(list[0].level)) : 0;
    return { at: Math.min(LEVELS.length - 1, Math.max(top + 1, last)), top: top };
  }
  function ladder() {
    var st = stage(tests), lv = LEVELS[st.at], next = LEVELS[st.at + 1], t = tests[0], good = scoreAt(t, lv.goal), want = need(t.shots);
    var done = st.top === LEVELS.length - 1;
    return '<section class="bs-ladder bs-gap"><h2 class="gr-h2">Where you are</h2><ol>' + LEVELS.map(function (l, i) {
      var pass = i <= st.top, here = i === st.at && !done;
      return '<li class="' + (here ? "is-here" : pass ? "is-passed" : "") + '"><b>' + l.name + "</b><small>" + l.goal + " mm</small><span>" + (here ? "You are here" : pass ? "Passed" : "") + "</span></li>";
    }).join("") + "</ol>" + (done ? "<p>You passed Pro. Now see how high you can score.</p>" :
      '<svg class="bs-bar" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="6" fill="#dfe3de"/><rect width="' + good / t.shots * 100 + '" height="6" fill="#1A3E24"/><rect x="66.2" width=".8" height="6" fill="#c0392b"/></svg>' +
      "<p>" + (t.level === lv.id ? "Your latest test: " : "Your latest shots, scored at " + lv.name + ": ") + "<b>" + good + " of " + t.shots + "</b> in the strike zone. " +
      (next ? "Get <b>" + want + " of " + t.shots + "</b> (two thirds) at " + lv.name + " to move up to " + next.name + "." : "Get <b>" + want + " of " + t.shots + "</b> (two thirds) to pass Pro.") + "</p>") + "</section>";
  }

  // ---------- Scores (first screen) ----------
  function rules() {
    return '<details class="bs-rules"><summary>How it works</summary><ol>' +
      "<li><b>Clubs.</b> Choose any clubs. Use the same ones when you retest so the scores compare.</li>" +
      "<li><b>Skill level.</b> Choose it before the first shot. It sets your impact goal.</li>" +
      "<li><b>Shots.</b> Hit 10 shots with each club. Every shot counts, including mishits.</li>" +
      "<li><b>Record.</b> After each shot, enter impact offset and impact height in millimeters from the center of the face, with a direction for each.</li>" +
      "<li><b>Score.</b> A shot is good when both offset and height are within your goal. Each club is scored out of 10.</li>" +
      "<li><b>Move up.</b> Get two thirds of all your shots in the strike zone and you move to the next level.</li></ol>" +
      '<div class="scroll"><table class="lb"><thead><tr><th>Skill level</th><th>Goal for both offset and height</th></tr></thead><tbody>' +
      LEVELS.map(function (l) { return "<tr><td>" + l.name + "</td><td>" + l.goal + " mm or less</td></tr>"; }).join("") +
      "</tbody></table></div></details>";
  }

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
        return '<tr><td><a href="#ball-striking/' + esc(t.id) + '">' + day(t.played_on) + "</a></td>" + (names ? "<td>" + esc(st ? fullName(st) : "") + "</td>" : "") +
          '<td class="n"><b>' + t.good + "/" + t.shots + "</b></td><td>" + level(t.level).name + "</td><td>" +
          t.clubs.map(function (c) { return esc(c.club) + " " + count(c.shots, t.goal_mm); }).join(", ") + "</td></tr>";
      }).join("") + "</tbody></table></div>";
  }

  // Every shot is saved, so old tests can be scored again at the level you're on now. That keeps scores comparable.
  var chartClub = "", session1 = "";   // club shown ("" = all) and test shown ("" = all tests together)
  function progress() {
    var lv = LEVELS[stage(tests).at], names = CLUBS.filter(function (n) { return tests.some(function (t) { return clubIn(t, n); }); });
    if (names.indexOf(chartClub) === -1) chartClub = "";
    session1 = "";
    var html = ladder();
    if (tests.length > 1) {
      html += '<div class="gr-chart-box"><div class="bs-chart-head"><h2>Good shots over time</h2><select id="bs-club" aria-label="Club shown in the chart"><option value="">All clubs</option>' +
        names.map(function (n) { return "<option" + (n === chartClub ? " selected" : "") + ">" + esc(n) + "</option>"; }).join("") + '</select></div><div id="bs-chart"></div>' +
        '<p class="auth-small">Every test scored at the ' + lv.name + " goal (" + lv.goal + " mm), so they compare. The dashed line is two thirds.</p></div>";
    }
    html += '<h2 class="gr-h2">Your clubs</h2><p class="auth-small">All your shots, scored at ' + lv.name + '. Tap a club for its heatmap.</p><div class="scroll"><table class="lb gr-table"><thead><tr><th>Club</th><th class="n">Latest</th><th>Most common miss</th><th class="n">From center</th></tr></thead><tbody>' +
      names.map(function (n) {
        var shots = shotsFor(n, ""), last = clubIn(tests.find(function (t) { return clubIn(t, n); }), n), top = topMiss(shots, lv.goal), num = numbers(shots);
        return '<tr><td><button type="button" class="link-btn" data-show="' + esc(n) + '">' + esc(n) + '</button></td><td class="n"><b>' + count(last.shots, lv.goal) + "/10</b></td><td>" + top.name + (top.n ? " <small>" + top.n + (top.tie ? " each" : "") + " of " + top.total + "</small>" : "") +
          '</td><td class="n">' + (num ? num.dist + " mm" : "–") + "</td></tr>";
      }).join("") + '</tbody></table></div><section id="bs-one" class="gr-chart-box"></section><h2 class="gr-h2">All tests</h2>' + table(tests, false);
    return html;
  }
  function clubIn(t, name) { return t.clubs.find(function (c) { return c.club === name; }); }
  function shotsFor(name, id) {
    return tests.reduce(function (list, t) { var c = clubIn(t, name); return c && (!id || t.id === id) ? list.concat(c.shots) : list; }, []);
  }

  // One club: heatmap (all tests or one date), where the misses go, and how that changed by date
  function clubBox(name) {
    var box = $("#bs-one"), lv = LEVELS[stage(tests).at], list = tests.filter(function (t) { return clubIn(t, name); });
    if (session1 && !list.some(function (t) { return t.id === session1; })) session1 = "";
    var shots = shotsFor(name, session1), m = misses(shots, lv.goal);
    box.innerHTML = '<div class="bs-chart-head"><h2>' + esc(name) + ' heatmap</h2><select id="bs-when" aria-label="Test shown"><option value="">All tests (' + shotsFor(name, "").length + " shots)</option>" +
      list.map(function (t) { return '<option value="' + esc(t.id) + '"' + (t.id === session1 ? " selected" : "") + ">" + day(t.played_on) + "</option>"; }).join("") + "</select></div>" +
      '<div class="bs-two"><div>' + face(name, shots, lv.goal, "heat") + LEGEND + "</div><div>" + facts(shots, lv.goal) +
      '<h3>Where the misses go</h3><dl class="bs-sides">' + m.sides.concat(m.none ? [{ name: "No reading", n: m.none }] : []).map(function (x) {
        return "<dt>" + x.name + '</dt><dd><svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><rect width="' + (m.total ? x.n / m.total * 100 : 0) + '" height="10" fill="#1A3E24"/></svg><span>' + x.n + "</span></dd>";
      }).join("") + "</dl></div></div>" +
      (list.length > 1 ? '<h3>By date</h3><div class="scroll"><table class="lb gr-table"><thead><tr><th>Date played</th><th class="n">Good</th><th>Most common miss</th><th class="n">From center</th></tr></thead><tbody>' + list.map(function (t) {
        var sh = clubIn(t, name).shots, top = topMiss(sh, lv.goal), num = numbers(sh);
        return "<tr><td>" + day(t.played_on) + '</td><td class="n"><b>' + count(sh, lv.goal) + "/10</b></td><td>" + top.name + (top.n ? " <small>" + top.n + (top.tie ? " each" : "") + " of " + top.total + "</small>" : "") + '</td><td class="n">' + (num ? num.dist + " mm" : "–") + "</td></tr>";
      }).join("") + "</tbody></table></div>" : "") + GLOSSARY;
    all("[data-show]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.show === name)); });
    $("#bs-when").addEventListener("change", function (e) { session1 = e.target.value; clubBox(name); $("#bs-when").focus(); });
  }

  function wireProgress() {
    var box = $("#bs-chart"), pick = $("#bs-club"), first = $("[data-show]");
    if (!first) return;
    clubBox(first.dataset.show);
    on("[data-show]", function (b) { session1 = ""; clubBox(b.dataset.show); $("#bs-one").scrollIntoView({ block: "center" }); });
    if (!box) return;
    var goal = LEVELS[stage(tests).at].goal;
    function draw() {
      box.innerHTML = chart(tests.slice().reverse().reduce(function (list, t) {
        var c = chartClub && clubIn(t, chartClub);
        if (c) list.push({ at: t.played_on, good: count(c.shots, goal), total: SHOTS });
        else if (!chartClub) list.push({ at: t.played_on, good: scoreAt(t, goal), total: t.shots });
        return list;
      }, []));
    }
    draw();
    pick.addEventListener("change", function () { chartClub = pick.value; draw(); });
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
    var two = y({ good: 2, total: 3 });
    grid += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + two + '" y2="' + two + '" class="gr-grid gr-zero"/>';
    return '<svg class="gr-chart" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Percent of good shots in each test, oldest to newest">' + grid +
      '<polyline class="gr-line" points="' + list.map(function (p, i) { return x(i) + "," + y(p); }).join(" ") + '"/>' +
      list.map(function (p, i) { return '<circle cx="' + x(i) + '" cy="' + y(p) + '" r="4" class="gr-dot"><title>' + day(p.at) + ": " + p.good + " of " + p.total + "</title></circle>"; }).join("") +
      '<text x="' + L + '" y="' + (H - 8) + '" class="gr-axis">' + day(list[0].at) + '</text><text x="' + (W - R) + '" y="' + (H - 8) + '" text-anchor="end" class="gr-axis">' + day(list[n - 1].at) + "</text></svg>";
  }

  // ---------- Set up a test ----------
  function setup() {
    if (draft || !(students.length || isCoach)) { go(draft ? "play" : ""); return; }
    var picked, lv, up;
    function fromLast(sid) {   // same clubs as last time, at the level they're on now
      var last = tests.find(function (t) { return t.student_id === sid; });
      picked = last ? last.clubs.map(function (c) { return c.club; }) : EXAMPLE.slice();
      up = stage(tests.filter(function (t) { return t.student_id === sid; }));
      lv = last ? LEVELS[up.at].id : "";
    }
    fromLast(currentId());
    body.innerHTML = '<a class="ln-back" href="#ball-striking">Back</a>' + head("Start a test") +
      (isCoach ? '<div class="student-pick"><label for="bs-who">Student</label><select id="bs-who"><option value="">Choose a student</option><option value="practice">Practice run (not saved)</option>' +
        students.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === coachPick ? " selected" : "") + ">" + esc(fullName(x)) + "</option>"; }).join("") + "</select></div>" : "") +
      '<fieldset class="bs-set"><legend>1. Skill level</legend><div class="bs-levels">' +
      LEVELS.map(function (l) { return '<button type="button" class="ln-chip" data-level="' + l.id + '"><b>' + l.name + "</b><small>" + l.goal + " mm or less</small></button>"; }).join("") + "</div></fieldset>" +
      '<fieldset class="bs-set"><legend>2. Clubs</legend><p class="auth-small">Use the same clubs each time so your scores compare.</p><div class="bs-clubs">' +
      CLUBS.map(function (c) { return '<button type="button" class="ln-chip" data-club="' + c + '">' + c + "</button>"; }).join("") + "</div></fieldset>" +
      '<fieldset class="bs-set"><legend>3. Date played</legend><input type="date" id="bs-date" aria-label="Date played" min="2020-01-01" max="' + today() + '" value="' + today() + '"></fieldset>' +
      '<p class="bs-total" role="status"></p><button type="button" class="btn" id="bs-begin">Start hitting</button><p class="portal-msg" id="bs-msg" role="status" hidden></p>';

    function paint() {
      all("[data-level]").forEach(function (b, i) {
        b.setAttribute("aria-pressed", String(b.dataset.level === lv));
        b.querySelector("small").textContent = i <= up.top ? "Passed" : LEVELS[i].goal + " mm or less";
      });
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
      var msg = !sid ? "Choose a student first." : !lv ? "Choose a skill level first." : !picked.length ? "Choose at least one club." : picked.length > 14 ? "Choose 14 clubs or fewer." :
        !$("#bs-date").value || $("#bs-date").value > today() || $("#bs-date").value < "2020-01-01" ? "Choose the date you played, today or earlier." : "";
      if (msg) { P.say($("#bs-msg"), msg, "error"); return; }
      draft = { id: newId(), studentId: sid, level: lv, playedOn: $("#bs-date").value, at: 0,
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
      '<div class="bs-play"><div class="bs-pic">' + face(c.club, c.shots, lv.goal, "num") + "</div><div>";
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
      detail({ student_id: d.studentId, played_on: d.playedOn || today(), level: d.level, goal_mm: goal, clubs: d.clubs, shots: d.clubs.length * SHOTS,
        good: d.clubs.reduce(function (n, c) { return n + count(c.shots, goal); }, 0) });
      focusTop();
      return;
    }
    P.busy(btn, true, "Saving…");
    var error;
    try {
      error = (await sb.from("ball_striking_tests").insert({ id: d.id, student_id: d.studentId, level: d.level, played_on: d.playedOn || today(),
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
  var view = "heat";
  function result(t) {   // passed or not, and the same shots scored at every level
    var lv = level(t.level), next = LEVELS[LEVELS.indexOf(lv) + 1], want = need(t.shots), ok = passed(t);
    return '<p class="portal-msg ' + (ok ? "is-ok" : "is-info") + ' bs-result">' + (ok ? "<b>" + (next ? "You passed " + lv.name + ". Next level: " + next.name + " (" + next.goal + " mm)." : "You passed Pro, the top level.") + "</b>"
      : "<b>" + (want - t.good) + " more good " + (want - t.good === 1 ? "shot" : "shots") + "</b> to " + (next ? "move up to " + next.name : "pass Pro") + ". You need " + want + " of " + t.shots + ".") + "</p>" +
      '<h2 class="gr-h2">The same shots at every level</h2><ol class="bs-levels bs-same">' + LEVELS.map(function (l) {
        return '<li class="' + (l === lv ? "is-here" : "") + '"><small>' + l.name + ", " + l.goal + " mm</small><b>" + scoreAt(t, l.goal) + "/" + t.shots + "</b></li>";
      }).join("") + "</ol>";
  }

  function detail(t) {
    var lv = level(t.level), st = studentById(t.student_id);
    body.innerHTML = '<a class="ln-back" href="#ball-striking">Back to all scores</a>' +
      head(t.good + " good shots out of " + t.shots, (showName() && st ? fullName(st) + ", " : "") + day(t.played_on) + ", " + lv.name + " (" + t.goal_mm + " mm or less)") +
      result(t) + '<div class="bs-row bs-view" role="group" aria-label="Picture"><button type="button" class="ln-chip" data-view="heat" aria-pressed="' + (view === "heat") + '">Heatmap</button><button type="button" class="ln-chip" data-view="num" aria-pressed="' + (view === "num") + '">Each shot</button></div>' +
      (view === "heat" ? LEGEND : "") + '<div class="bs-cards">' + t.clubs.map(function (c) {
        return '<section class="bs-card"><h2>' + esc(c.club) + "<b>" + count(c.shots, t.goal_mm) + "/10</b></h2>" + face(c.club, c.shots, t.goal_mm, view) +
          facts(c.shots, t.goal_mm) + "<details><summary>All 10 shots</summary><ol>" +
          c.shots.map(function (x) { return "<li>" + shotText(x) + (isGood(x, t.goal_mm) ? " <b>Good</b>" : "") + "</li>"; }).join("") + "</ol></details></section>";
      }).join("") + "</div>" +
      '<p class="auth-small">The square is your strike zone.</p>' + GLOSSARY +
      (isCoach && t.id ? '<button type="button" class="link-btn" id="bs-delete">Delete this test</button><p class="portal-msg" id="bs-msg" role="status" hidden></p>' : "");
    on("[data-view]", function (b) { view = b.dataset.view; detail(t); $('[data-view="' + view + '"]').focus({ preventScroll: true }); });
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
