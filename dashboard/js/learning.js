// Student dashboard: the Learning tab. Shows The Process module (text lives in process-lessons.js).
// Addresses: #learning (overview), #learning/<lesson id>, #learning/quiz.
// Students and parents: progress is saved for the chosen student.
// Coach: can open every lesson, and sees each student's progress. Nothing is saved for the coach.
(async function () {
  "use strict";
  var P = window.Portal, M = window.PROCESS_MODULE;
  if (!P || !P.configured || !M) return;
  var sb = P.client;
  var body = document.getElementById("ln-body");
  if (!body) return;

  var s = await sb.auth.getSession();
  var session = s && s.data && s.data.session;
  if (!session) return;

  var prof = await sb.from("profiles").select("role").eq("id", session.user.id).maybeSingle();
  var isCoach = Boolean(prof.data && prof.data.role === "coach");

  var LESSONS = M.lessons;
  var progress = {};        // lesson id -> { score, total }
  var cue = "";             // chosen Chimp Killer
  var studentId = null;
  var canSave = false;
  var notice = "";
  var stopTimers = function () {};

  var CUES = [
    { id: "Count 1... 2...", text: "Count \"1... 2...\"", how: "1 on the way back, 2 through the ball." },
    { id: "Soft hands", text: "Soft hands", how: "Hold the club at about 4 out of 10." },
    { id: "Long breath out", text: "Long breath out", how: "Breathe in, then swing on a slow breath out." },
    { id: "See my target", text: "See my target", how: "Keep one tiny spot in your mind, like a single branch." }
  ];

  // ---------- Small helpers ----------
  function esc(t) {
    return String(t).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function el(html) { var d = document.createElement("div"); d.innerHTML = html; return d.firstElementChild; }
  function all(root, sel) { return Array.prototype.slice.call(root.querySelectorAll(sel)); }
  function lessonIndex(id) { return LESSONS.findIndex(function (l) { return l.id === id; }); }
  function doneCount() { return LESSONS.filter(function (l) { return progress[l.id]; }).length; }
  function passed() { return Boolean(progress.quiz && progress.quiz.score >= M.passMark); }

  // ---------- Saving ----------
  var sel = document.getElementById("student-select");
  async function currentStudent() {
    if (sel && sel.value) return sel.value;
    var st = await sb.from("students").select("id").order("first_name").limit(1);
    return st.data && st.data[0] ? st.data[0].id : null;
  }

  async function loadProgress() {
    progress = {}; cue = ""; canSave = false; notice = "";
    if (isCoach) { notice = "Coach preview. You can open everything, but your own answers aren't saved."; return; }
    studentId = await currentStudent();
    if (!studentId) { notice = "Your account isn't linked to a student yet, so progress won't be saved. Caleb will set that up."; return; }
    var r = await sb.from("learning_progress").select("lesson, score, total, cue").eq("student_id", studentId).eq("module", M.id);
    if (r.error) { notice = "We can't load your saved progress right now. You can still do the lessons, but they won't be saved."; return; }
    canSave = true;
    (r.data || []).forEach(function (row) {
      progress[row.lesson] = { score: row.score, total: row.total };
      if (row.cue) cue = row.cue;
    });
  }

  // Keeps the best score. Resolves to true if saved (or there is nothing to save to).
  async function save(lesson, score, total) {
    var old = progress[lesson];
    var best = old ? Math.max(old.score, score) : score;
    progress[lesson] = { score: best, total: total };
    if (!canSave) return true;
    var row = { student_id: studentId, module: M.id, lesson: lesson, score: best, total: total };
    if (lesson === "execution" && cue) row.cue = cue;
    var r = await sb.from("learning_progress").upsert(row, { onConflict: "student_id,module,lesson" });
    return !r.error;
  }
  var SAVE_FAILED = " We couldn't save this. Check your connection and answer again after reloading.";

  // ---------- Questions (used by lessons and the final quiz) ----------
  // A wrong pick shows the reason and lets you try again. Only the first try counts for the score.
  function questions(list, onDone) {
    var right = 0, answered = 0;
    var wrap = document.createElement("div");
    list.forEach(function (item, qi) {
      var tried = false;
      var f = el('<fieldset class="ln-q"><legend>' + (qi + 1) + ". " + esc(item.q) + '</legend><div></div><p class="ln-why" role="status" aria-live="polite"></p></fieldset>');
      var box = f.querySelector("div"), why = f.querySelector(".ln-why");
      item.a.forEach(function (text, ai) {
        var b = document.createElement("button");
        b.type = "button"; b.className = "ln-opt"; b.textContent = text;
        b.addEventListener("click", function () {
          if (ai !== item.c) {
            tried = true;
            b.classList.add("is-wrong"); b.disabled = true;
            why.textContent = "Not quite. Try another one.";
            return;
          }
          if (!tried) right++;
          answered++;
          b.classList.add("is-right");
          all(box, ".ln-opt").forEach(function (o) { o.disabled = true; });
          why.textContent = (tried ? "That's it. " : "Right. ") + item.why;
          if (answered === list.length) onDone(right, list.length);
        });
        box.appendChild(b);
      });
      wrap.appendChild(f);
    });
    return wrap;
  }

  // ---------- Try-it activities ----------
  function act(title, intro) {
    return el('<section class="ln-act"><h2>' + esc(title) + "</h2><p>" + esc(intro) + "</p></section>");
  }
  function out() { return el('<p class="ln-out" role="status" aria-live="polite"></p>'); }

  var ACTIVITIES = {
    // Can you control it?
    sort: function () {
      var box = act("Try it: can you control it?", "Tap an answer for each one.");
      var items = [["Your target", 1], ["A bad bounce", 0], ["Your breathing", 1], ["Your playing partner's score", 0], ["Your routine", 1], ["A putt that lips out", 0]];
      var ul = el('<ul class="ln-sort"></ul>'), o = out(), done = {};
      items.forEach(function (it, i) {
        var li = el("<li><span>" + esc(it[0]) + '</span><span class="ln-pair" role="group" aria-label="' + esc(it[0]) + '"><button type="button" class="ln-chip" aria-pressed="false">I control it</button><button type="button" class="ln-chip" aria-pressed="false">I don\'t</button></span></li>');
        var bs = all(li, "button");
        bs.forEach(function (b, bi) {
          b.addEventListener("click", function () {
            var ok = (bi === 0) === Boolean(it[1]);
            bs.forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); x.classList.remove("is-miss"); });
            b.classList.toggle("is-miss", !ok);
            done[i] = ok;
            var n = Object.keys(done).filter(function (k) { return done[k]; }).length;
            o.textContent = !ok ? "Look again at \"" + it[0] + "\"." :
              n === items.length ? "All six. The ones you control are your process." : n + " of " + items.length + " right.";
          });
        });
        ul.appendChild(li);
      });
      box.appendChild(ul); box.appendChild(o);
      return box;
    },

    // Energy curve with a sharp drop past the peak
    curve: function () {
      var box = act("Try it: find Point X", "Slide your energy up and down and watch what happens to your golf.");
      function y(e) { // e: 0..100 energy, returns 0..1 performance
        return e <= 55 ? 0.15 + 0.85 * Math.sin(e / 55 * Math.PI / 2) : 0.06 + 0.94 / (1 + Math.exp((e - 76) / 3.5));
      }
      function px(e) { return 40 + e * 5.6; }
      function py(e) { return 214 - y(e) * 170; }
      var pts = [];
      for (var e = 0; e <= 100; e++) pts.push(px(e).toFixed(1) + "," + py(e).toFixed(1));
      box.appendChild(el('<svg class="ln-svg" viewBox="0 0 640 256" role="img" aria-label="Curve: performance rises with energy to a peak called Point X, then drops sharply">' +
        '<line x1="40" y1="222" x2="604" y2="222" stroke="#c3c9c2"/><polyline class="ln-curve" points="' + pts.join(" ") + '"/>' +
        '<text class="ln-axis" x="' + px(55) + '" y="28" text-anchor="middle">Point X</text>' +
        '<text class="ln-axis" x="40" y="248">Low energy</text><text class="ln-axis" x="604" y="248" text-anchor="end">Too much</text>' +
        '<circle class="ln-you" r="9"/></svg>'));
      var id = "ln-energy";
      box.appendChild(el('<label class="ln-label" for="' + id + '">Your energy</label>'));
      var r = el('<input class="ln-range" id="' + id + '" type="range" min="0" max="100" value="15">');
      box.appendChild(r);
      var o = out(); box.appendChild(o);
      function draw() {
        var v = Number(r.value), c = box.querySelector(".ln-you");
        c.setAttribute("cx", px(v)); c.setAttribute("cy", py(v));
        o.textContent = v < 35 ? "Flat and bored. Easy to get sloppy. Wake up: move around and pick a sharp target."
          : v <= 70 ? "Point X. You're alert, loose and locked in. This is where you want to play."
          : "Too wound up. Tight hands, fast swing, and your game drops off quickly. Slow your breathing down.";
      }
      r.addEventListener("input", draw); draw();
      return box;
    },

    // The 5-point check on a real-looking shot
    observe: function () {
      var box = act("Try it: check this shot", "The laser says 150 yards to the pin. Tap all five checks to see what you find.");
      var facts = [
        ["Lie", "Sitting clean in the fairway, feet level. You can hit any shot."],
        ["Wind and air", "The treetops are leaning toward you: about 10 mph into your face. The green is 5 yards uphill."],
        ["True distance", "150, plus about 15 for the wind, plus 5 for the hill. It plays about 170."],
        ["Danger and safe miss", "Bunker short, thick rough long. The middle of the green is wide open."],
        ["Two or three shots", "A: your 170 club, normal swing, middle of the green. B: one more club, lower and smoother, under the wind."]
      ];
      var g = el('<div class="ln-facts"></div>'), o = out(), n = 0;
      facts.forEach(function (f, i) {
        var b = el('<button type="button" class="ln-opt" aria-expanded="false"><b>' + (i + 1) + ". " + esc(f[0]) + "</b></button>");
        b.addEventListener("click", function () {
          if (b.getAttribute("aria-expanded") === "true") return;
          b.setAttribute("aria-expanded", "true");
          b.appendChild(document.createTextNode(": " + f[1]));
          n++;
          o.textContent = n < facts.length ? n + " of 5 checks done." : "That's 20 yards more than the laser said. Without the check, you'd be in the front bunker.";
        });
        g.appendChild(b);
      });
      box.appendChild(g); box.appendChild(o);
      return box;
    },

    // 10-shot spread on a green with water right
    spread: function () {
      var box = act("Try it: the 10-shot question", "Same swing, same spread, 10 shots. Slide your aim and see where they finish.");
      var shots = [[-13, 2], [-9, -6], [-6, 5], [-4, -2], [-1, 8], [1, -4], [3, 3], [6, -7], [9, 1], [13, 4]];
      var S = 10, CX = 300, CY = 150, PIN = 9;
      box.appendChild(el('<svg class="ln-svg" viewBox="0 0 640 300" role="img" aria-label="A green from above, with the pin on the right side and water beyond it">' +
        '<rect width="640" height="300" fill="#9cc38a"/><path d="M462 0 C446 60 474 110 458 160 C446 210 470 250 456 300 L640 300 L640 0 Z" fill="#6fa9cf"/>' +
        '<text x="560" y="156" text-anchor="middle" class="ln-water">Water</text>' +
        '<ellipse cx="' + CX + '" cy="' + CY + '" rx="140" ry="112" fill="#c9e4b4" stroke="#7fae6b" stroke-width="2"/>' +
        '<g class="shots"></g>' +
        '<line x1="' + (CX + PIN * S) + '" y1="' + CY + '" x2="' + (CX + PIN * S) + '" y2="' + (CY - 46) + '" stroke="#1c211d" stroke-width="3"/><path d="M' + (CX + PIN * S) + " " + (CY - 46) + ' l24 9 l-24 9 Z" fill="#b3261e"/>' +
        '<g class="aim"><circle r="13" fill="none" stroke="#1A3E24" stroke-width="3"/><path d="M-20 0H20M0 -20V20" stroke="#1A3E24" stroke-width="2"/></g></svg>'));
      box.appendChild(el('<label class="ln-label" for="ln-aim">Your aim</label>'));
      var r = el('<input class="ln-range" id="ln-aim" type="range" min="-16" max="16" value="' + PIN + '">');
      box.appendChild(r);
      box.appendChild(el('<div class="ln-range-ends"><span>Left</span><span>Right</span></div>'));
      var o = out(); box.appendChild(o);
      function draw() {
        var a = Number(r.value), wet = 0, on = 0, html = "";
        shots.forEach(function (p) {
          var x = a + p[0], X = CX + x * S, Y = CY + p[1] * S;
          var w = X > 455, g = !w && Math.pow((X - CX) / 140, 2) + Math.pow((Y - CY) / 112, 2) <= 1;
          if (w) wet++; if (g) on++;
          html += '<circle cx="' + X + '" cy="' + Y + '" r="7" fill="' + (w ? "#b3261e" : "#fff") + '" stroke="#1c211d" stroke-width="1.5"/>';
        });
        box.querySelector(".shots").innerHTML = html;
        box.querySelector(".aim").setAttribute("transform", "translate(" + (CX + a * S) + " " + CY + ")");
        o.textContent = "In the water: " + wet + ". On the green: " + on + ". " +
          (wet ? "Those are big numbers. Can you find an aim that keeps all 10 dry?" :
            on >= 8 ? "All dry, and most of them are putting. That's a smart target." : "All dry, but you're missing the green. Try a little closer to the middle.");
      }
      r.addEventListener("input", draw); draw();
      return box;
    },

    // Tracer
    tracer: function () {
      var box = act("Try it: burn the line", "Choose a shot and watch the tracer. Then close your eyes and play it back twice.");
      var height = 1, shape = 0;
      box.appendChild(el('<svg class="ln-svg" viewBox="0 0 640 320" role="img" aria-label="A golf hole from behind the ball, with a tracer line showing the shot">' +
        '<rect width="640" height="200" fill="#8fb9d6"/><path d="M0 200 V168 Q40 140 80 164 T170 160 T260 170 T350 158 T450 168 T540 154 T640 166 V200 Z" fill="#35603f"/>' +
        '<rect y="198" width="640" height="122" fill="#7fae6b"/><path d="M230 320 L292 204 H348 L410 320 Z" fill="#a5cd8f"/><ellipse cx="320" cy="207" rx="60" ry="8" fill="#c9e4b4"/>' +
        '<line x1="320" y1="207" x2="320" y2="176" stroke="#1c211d" stroke-width="2"/><path d="M320 176 l14 5 l-14 5 Z" fill="#b3261e"/>' +
        '<path class="ln-tracer" pathLength="1"/><circle cx="320" cy="300" r="6" fill="#fff" stroke="#1c211d"/></svg>'));
      var rows = el('<div class="ln-rows"></div>');
      function row(label, opts, start, set) {
        var d = el('<div class="ln-row" role="group" aria-label="' + label + '"><span>' + label + "</span></div>");
        opts.forEach(function (t, i) {
          var b = el('<button type="button" class="ln-chip" aria-pressed="' + (i === start) + '">' + t + "</button>");
          b.addEventListener("click", function () {
            all(d, "button").forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
            set(i); play();
          });
          d.appendChild(b);
        });
        rows.appendChild(d);
      }
      row("Height", ["Low", "Normal", "High"], 1, function (i) { height = i; });
      row("Curve", ["Curves left", "Straight", "Curves right"], 1, function (i) { shape = i - 1; });
      box.insertBefore(rows, box.querySelector("svg"));
      var go = el('<button type="button" class="btn btn-sm">Play it again</button>');
      var o = out(); o.textContent = "Now close your eyes. Where does it start? How high does it go? How many seconds until it lands?";
      box.appendChild(o); box.appendChild(go);
      var path = box.querySelector(".ln-tracer");
      function play() {
        var top = [120, 40, -50][height], bend = -shape * 120;
        path.setAttribute("d", "M320 300 C" + (320 + bend) + " " + top + " " + (320 + bend * 0.75) + " " + top + " 320 206");
        path.classList.remove("go"); void path.getBoundingClientRect(); path.classList.add("go");
      }
      go.addEventListener("click", play); play();
      return box;
    },

    // Pick a Chimp Killer
    cue: function () {
      var box = act("Pick your Chimp Killer", "Choose the one that feels most natural. You can change it any time.");
      var g = el('<div class="ln-facts"></div>'), o = out();
      CUES.forEach(function (c) {
        var b = el('<button type="button" class="ln-opt' + (cue === c.id ? " is-right" : "") + '" aria-pressed="' + (cue === c.id) + '"><b>' + esc(c.text) + "</b><br>" + esc(c.how) + "</button>");
        b.addEventListener("click", async function () {
          cue = c.id;
          all(g, "button").forEach(function (x) { x.classList.toggle("is-right", x === b); x.setAttribute("aria-pressed", String(x === b)); });
          o.textContent = "Good pick. Use it on every shot this week.";
          var had = progress.execution;
          if (had && !(await save("execution", had.score, had.total))) o.textContent += SAVE_FAILED;
        });
        g.appendChild(b);
      });
      box.appendChild(g); box.appendChild(o);
      return box;
    },

    // Three belly breaths
    breathe: function () {
      var box = act("Try it: the three-breath reset", "Put a hand on your stomach and follow the circle. It takes about 25 seconds.");
      box.appendChild(el('<div class="ln-breath" aria-hidden="true"><div class="ln-breath-dot"></div></div>'));
      var o = el('<p class="ln-breath-text" role="status" aria-live="polite"></p>');
      var b = el('<button type="button" class="btn btn-sm">Start</button>');
      box.appendChild(o); box.appendChild(b);
      var dot = box.querySelector(".ln-breath-dot"), t = null;
      stopTimers = function () { clearTimeout(t); };
      b.addEventListener("click", function () {
        b.disabled = true;
        var i = 0;
        (function next() {
          if (i === 6) {
            dot.className = "ln-breath-dot";
            o.textContent = "Reset done. Put the club away and walk on.";
            b.disabled = false; b.textContent = "Do it again";
            return;
          }
          var isIn = i % 2 === 0;
          dot.className = "ln-breath-dot " + (isIn ? "in" : "out");
          o.textContent = isIn ? "Breath " + (i / 2 + 1) + " of 3: in through your nose" : "Slowly out through your mouth";
          i++;
          t = setTimeout(next, 4000);
        })();
      });
      return box;
    },

    // Grade a hole on the process card
    score: function () {
      var box = act("Try it: grade this hole", "You're 140 out with water on the right. You check the lie and the treetops, and aim at the middle of the green. You picture a high, straight shot. Then over the ball you think \"don't go right\", and you swing anyway. It finishes in the left bunker. You take three belly breaths, put the club away and walk on.");
      var qs = [
        ["Smart target?", true, "Yes. You checked the conditions and aimed away from the water."],
        ["Clear picture?", false, "No. The picture was good at first, but \"don't go right\" took over. That's the moment to step back."],
        ["Breathe and accept?", true, "Yes. Three breaths, club away, done."]
      ];
      var ul = el('<ul class="ln-sort"></ul>'), o = out(), seen = {};
      qs.forEach(function (q, i) {
        var li = el("<li><span>" + q[0] + '</span><span class="ln-pair" role="group" aria-label="' + q[0] + '"><button type="button" class="ln-chip" aria-pressed="false">Yes</button><button type="button" class="ln-chip" aria-pressed="false">No</button></span></li>');
        var bs = all(li, "button");
        bs.forEach(function (b, bi) {
          b.addEventListener("click", function () {
            var ok = (bi === 0) === q[1];
            bs.forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); x.classList.remove("is-miss"); });
            b.classList.toggle("is-miss", !ok);
            seen[i] = 1;
            o.textContent = q[2] + (Object.keys(seen).length === 3 ? " This hole scores 2 out of 3, whatever you wrote on your other card." : "");
          });
        });
        ul.appendChild(li);
      });
      box.appendChild(ul); box.appendChild(o);
      return box;
    }
  };

  // ---------- Screens ----------
  function item(href, badge, title, sub, done, state) {
    return "<li" + (done ? ' class="is-done"' : "") + '><a href="' + href + '"><span class="ln-badge" aria-hidden="true">' + esc(badge) + "</span><span><strong>" + esc(title) +
      "</strong><small>" + esc(sub) + '</small></span><span class="ln-state">' + esc(state) + "</span></a></li>";
  }

  function overview() {
    var n = doneCount(), steps = LESSONS.length + 1, doneSteps = n + (passed() ? 1 : 0);
    var next = LESSONS.find(function (l) { return !progress[l.id]; });
    var href = "#learning/" + (next ? next.id : "quiz");
    var label = next ? (n ? "Next: " + next.title : "Start lesson 1") : passed() ? "See your bag card" : "Take the final quiz";
    body.innerHTML = '<h1 tabindex="-1">' + esc(M.title) + '</h1><p class="dash-lead">' + esc(M.lead) + "</p>" +
      (notice ? '<p class="ln-note">' + esc(notice) + "</p>" : "") +
      '<div class="ln-top"><div class="ln-top-text"><b>' + (doneSteps === steps ? "Module complete" : doneSteps + " of " + steps + " done") + '</b><div class="ln-bar"><i></i></div></div>' +
      '<a class="btn" href="' + href + '">' + esc(label) + "</a></div>" +
      '<ol class="ln-list">' + LESSONS.map(function (l) {
        return item("#learning/" + l.id, l.badge, l.title, "About " + l.mins + " minutes", Boolean(progress[l.id]), progress[l.id] ? "Done" : "");
      }).join("") + item("#learning/quiz", "?", "Final quiz", M.final.length + " questions. Get " + M.passMark + " right on your first try to pass.", passed(),
        progress.quiz ? (passed() ? "Passed " : "Best ") + progress.quiz.score + "/" + progress.quiz.total : "") + "</ol>" +
      '<p class="ln-credit">' + esc(M.credit) + "</p>";
    body.querySelector(".ln-bar i").style.width = Math.round(doneSteps / steps * 100) + "%";
    if (isCoach) coachTable();
  }

  async function coachTable() {
    var box = el('<div><h2 class="dash-sub">Student progress</h2><p class="auth-small">Loading…</p></div>');
    body.appendChild(box);
    var res = await Promise.all([
      sb.from("students").select("id, first_name, last_name").order("first_name"),
      sb.from("learning_progress").select("student_id, lesson, score, total, cue, updated_at").eq("module", M.id)
    ]);
    if (res[0].error || res[1].error) { box.lastElementChild.textContent = "Couldn't load student progress."; return; }
    var students = res[0].data || [];
    if (!students.length) { box.lastElementChild.textContent = "No students yet."; return; }
    var by = {};
    (res[1].data || []).forEach(function (r) { (by[r.student_id] = by[r.student_id] || []).push(r); });
    box.lastElementChild.remove();
    box.appendChild(el('<div class="scroll"><table class="lb"><thead><tr><th>Student</th><th>Lessons</th><th>Final quiz</th><th>Chimp Killer</th><th>Last active</th></tr></thead><tbody>' +
      students.map(function (st) {
        var rows = by[st.id] || [];
        var quiz = rows.find(function (r) { return r.lesson === "quiz"; });
        var c = rows.find(function (r) { return r.cue; });
        var last = rows.map(function (r) { return r.updated_at; }).sort().pop();
        return "<tr><td>" + esc(st.first_name + (st.last_name ? " " + st.last_name : "")) + "</td><td>" +
          rows.filter(function (r) { return lessonIndex(r.lesson) !== -1; }).length + " of " + LESSONS.length + "</td><td>" +
          (quiz ? quiz.score + "/" + quiz.total + (quiz.score >= M.passMark ? " passed" : "") : "–") + "</td><td>" + (c ? esc(c.cue) : "–") + "</td><td>" +
          (last ? new Date(last).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "Not started") + "</td></tr>";
      }).join("") + "</tbody></table></div>"));
  }

  function lesson(i) {
    var l = LESSONS[i], next = LESSONS[i + 1];
    body.innerHTML = '<a class="ln-back" href="#learning">Back to all lessons</a>' +
      '<div class="ln-head"><span class="ln-badge" aria-hidden="true">' + esc(l.badge) + '</span><div><p class="ln-step">Lesson ' + (i + 1) + " of " + LESSONS.length + '</p><h1 tabindex="-1">' + esc(l.title) + "</h1></div></div>" +
      '<p class="ln-big">' + esc(l.big) + '</p><div class="ln-body">' + l.body + "</div>";
    l.activities.forEach(function (a) { body.appendChild(ACTIVITIES[a]()); });
    body.appendChild(el('<section class="ln-course"><h2>Take it to the course</h2><p>' + esc(l.course) + "</p></section>"));
    var quiz = el('<section class="ln-quiz"><h2>Quick check</h2></section>');
    quiz.appendChild(questions(l.quiz, async function (right, total) {
      var res = el('<div class="ln-result" role="status">Lesson done. ' + right + " of " + total + " on the first try.</div>");
      quiz.appendChild(res);
      quiz.appendChild(el('<div class="ln-nav"><a class="btn" href="#learning/' + (next ? next.id : "quiz") + '">' + (next ? "Next: " + esc(next.title) : "Take the final quiz") + "</a></div>"));
      if (!(await save(l.id, right, total))) res.textContent += SAVE_FAILED;
    }));
    body.appendChild(quiz);
  }

  function bagCard() {
    var card = el('<section class="ln-card"><h2>My process card</h2><dl>' +
      "<dt>O</dt><dd>Lie, wind, true distance, safe miss. Two or three shots.</dd>" +
      "<dt>S</dt><dd>One club, one shot, one target.</dd>" +
      "<dt>V</dt><dd>Burn the line. How long until it lands?</dd>" +
      "<dt>E</dt><dd>" + esc(cue ? "My cue: " + cue : "One simple cue.") + "</dd>" +
      "<dt>A</dt><dd>Three belly breaths. Club away. Walk on.</dd></dl>" +
      "<p>Any doubt over the ball? Step back and start again.</p></section>");
    body.appendChild(card);
    var b = el('<button type="button" class="btn btn-sm">Print my card</button>');
    b.addEventListener("click", function () {
      document.body.classList.add("ln-printing");
      window.print();
      document.body.classList.remove("ln-printing");
    });
    var nav = el('<div class="ln-nav"></div>');
    nav.appendChild(b); body.appendChild(nav);
  }

  function finalQuiz(retake) {
    var showCard = passed() && !retake;
    body.innerHTML = '<a class="ln-back" href="#learning">Back to all lessons</a><h1 tabindex="-1">' + (showCard ? "You know The Process" : "Final quiz") + "</h1>" +
      '<p class="dash-lead">' + (showCard ? "You passed with " + progress.quiz.score + " out of " + progress.quiz.total + ". Here's a card to keep in your bag." :
        "Get " + M.passMark + " of " + M.final.length + " right on your first try to pass. You can take it as many times as you like.") + "</p>";
    if (showCard) {
      bagCard();
      var again = el('<button type="button" class="btn btn-sm btn-ghost">Take the quiz again</button>');
      again.addEventListener("click", function () { finalQuiz(true); focusTop(); });
      body.querySelector(".ln-nav").appendChild(again);
      return;
    }
    var quiz = el('<section class="ln-quiz"></section>');
    quiz.appendChild(questions(M.final, async function (right, total) {
      var ok = right >= M.passMark;
      var res = el('<div class="ln-result" role="status">' + right + " of " + total + " on the first try. " + (ok ? "You passed." : "You need " + M.passMark + ". Look back over the lessons and go again.") + "</div>");
      var saving = save("quiz", right, total);
      quiz.appendChild(res);
      var b = el('<div class="ln-nav"><button type="button" class="btn">' + (ok ? "Get my bag card" : "Try again") + "</button></div>");
      b.firstElementChild.addEventListener("click", function () { finalQuiz(!ok); focusTop(); });
      quiz.appendChild(b);
      if (!(await saving)) res.textContent += SAVE_FAILED;
    }));
    body.appendChild(quiz);
  }

  function focusTop() {
    window.scrollTo(0, 0);
    var h = body.querySelector("h1");
    if (h) h.focus({ preventScroll: true });
  }

  // ---------- Address bar ----------
  function route(e) {
    var parts = window.location.hash.replace("#", "").split("/");
    stopTimers(); stopTimers = function () {};
    if (parts[0] !== "learning") return;
    var i = lessonIndex(parts[1]);
    if (i !== -1) lesson(i);
    else if (parts[1] === "quiz") finalQuiz(false);
    else overview();
    if (e) focusTop();
  }

  await loadProgress();
  window.addEventListener("hashchange", route);
  if (sel) sel.addEventListener("change", async function () { await loadProgress(); route(); });
  route();
})();
