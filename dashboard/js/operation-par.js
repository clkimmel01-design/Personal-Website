// Student dashboard: Operation Par (Tracking). Play 9 holes on TrackMan, shoot par or better, move up a tee.
// Rules are from Caleb's Google Sheet "Operation Par". Table: supabase/operation-par.sql
(async function () {
  "use strict";
  var P = window.Portal;
  if (!P || !P.configured) return;
  var sb = P.client;
  var body = document.getElementById("op-body");
  if (!body) return;

  var s = await sb.auth.getSession();
  var session = s && s.data && s.data.session;
  if (!session) return;

  // ---------- Caleb's rules. PAR and the tee names are also in supabase/operation-par.sql. ----------
  var PAR = { front: 35, back: 37 };
  var TEES = [   // shortest to longest, with yards for the front 9 and the back 9
    ["50 yards", 453, 453], ["100 yards", 896, 896], ["Right Start", 1167, 1310], ["150 yards", 1348, 1348],
    ["Tee 1", 1516, 1588], ["Tee 2", 1767, 1936], ["Tee 3", 2078, 2238], ["Tee 4", 2314, 2558],
    ["Tee 5", 2626, 2866], ["Tee 6", 2929, 3224], ["Tee 7", 3132, 3550]
  ].map(function (t) { return { name: t[0], front: t[1], back: t[2] }; });
  var SETTINGS = [["Course", "Longleaf Golf & Family Club"], ["Holes", "Front 9 or back 9, your choice"], ["Format", "Stroke play"],
    ["Putting", "Manual aimed or Manual"], ["Gimmes", "8-foot circle"], ["Wind", "Calm"], ["Fairways", "Medium"],
    ["Greens", "Soft"], ["Green speed", "Stimp 8"], ["Pins", "Easy"], ["Mulligans", "Off"]];
  var MIN = 9, MAX = 150;

  // ---------- Small helpers ----------
  function esc(t) {
    return String(t === undefined || t === null ? "" : t).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function $(sel) { return body.querySelector(sel); }
  function day(d) { return new Date(d + "T12:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }); }
  function today() { var d = new Date(); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function fullName(st) { return st.first_name + (st.last_name ? " " + st.last_name : ""); }
  function toPar(n) { return n === 0 ? "E" : n > 0 ? "+" + n : "−" + -n; }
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
  function teeAt(name) { return TEES.findIndex(function (t) { return t.name === name; }); }

  // ---------- Who ----------
  var who = await Promise.all([
    get(sb.from("profiles").select("role").eq("id", session.user.id).maybeSingle()),
    get(sb.from("students").select("id, first_name, last_name").order("first_name"))
  ]);
  var isCoach = Boolean(who[0].data && who[0].data.role === "coach");
  var students = who[1].data || [];
  var sel = document.getElementById("student-select");
  // The coach always chooses the golfer, so a round can't land with the wrong one by accident.
  var coachPick = students.length === 1 ? students[0].id : "";
  var flash = "", loadNo = 0;
  function currentId() {
    if (isCoach) return coachPick;
    return (sel && sel.value) || (students[0] ? students[0].id : "");
  }

  // The starting tee is picked before the first round, and played for a while before there is a score to save.
  // Until then it's kept on this device. After that the first round remembers it.
  function startKey(sid) { return "op-start-" + sid; }
  function keptStart(sid) { try { return teeAt(window.localStorage.getItem(startKey(sid))); } catch (e) { return -1; } }
  function keepStart(sid, name) { try { window.localStorage.setItem(startKey(sid), name); } catch (e) { /* private browsing */ } }

  // ---------- Where the golfer stands. rows are in the order they were saved, newest first. ----------
  function standing(rows, start) {
    if (!rows.length) return { start: start, now: start, done: false, passed: 0 };
    var last = rows[0], at = teeAt(last.tee), pass = last.to_par <= 0;
    return {
      start: teeAt(rows[rows.length - 1].tee),
      now: pass ? Math.min(at + 1, TEES.length - 1) : at,
      done: pass && at === TEES.length - 1,
      passed: rows.filter(function (r) { return r.to_par <= 0; }).length
    };
  }

  // ---------- Pieces of the page ----------
  function picker() {
    if (!isCoach) return "";
    return '<div class="student-pick"><label for="op-student">Golfer</label><select id="op-student"><option value="">Choose a golfer</option>' +
      students.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === coachPick ? " selected" : "") + ">" + esc(fullName(x)) + "</option>"; }).join("") + "</select></div>";
  }
  function startHtml(st) {
    return '<div class="op-start"><label for="op-tee">Starting tee</label><select id="op-tee" class="pr-input"><option value="">Pick a tee</option>' + TEES.map(function (t, i) {
      return "<option" + (i === st.now ? " selected" : "") + ' value="' + t.name + '">' + t.name + " (" + t.front.toLocaleString() + " yards)</option>";
    }).join("") + "</select><p>Shortest to longest. You pick this once.</p></div>";
  }
  function playHtml(rows, st) {
    if (st.done) return '<section class="sp-session"><h2>You finished every tee</h2><p class="op-lead">Par or better from Tee 7. That completes Operation Par.</p></section>';
    var html = rows.length ? "" : startHtml(st);
    if (st.now !== -1) {
      var t = TEES[st.now];
      html += '<h2 class="op-now"><small>' + (isCoach ? "Tee now" : "Your tee now") + "</small>" + t.name + '</h2><p class="op-lead">Play 9 holes and count every stroke. To move up, shoot <b>' + PAR.front + " or better on the front</b> or <b>" + PAR.back + " or better on the back</b>.</p>" +
        '<form id="op-form" class="sp-form" novalidate><fieldset class="op-nine"><legend>Which nine?</legend>' + ["front", "back"].map(function (n) {
          return '<label><input type="radio" name="op-nine" value="' + n + '"><span>' + (n === "front" ? "Front 9" : "Back 9") + "<small>" + t[n].toLocaleString() + " yards</small></span></label>";
        }).join("") + '</fieldset><div><label for="op-score">9-hole score</label><span class="sp-mph"><input id="op-score" class="pr-input" type="text" inputmode="numeric" maxlength="3" autocomplete="off"></span></div>' +
        '<div><label for="op-date">Date</label><input id="op-date" class="pr-input" type="date" min="2020-01-01" max="' + today() + '" value="' + today() + '"></div>' +
        '<button type="submit" class="btn">Save</button></form><p class="portal-msg" id="op-msg" role="status" aria-live="polite" hidden></p>';
    }
    return '<section class="sp-session">' + html + "</section>";
  }
  function setupHtml(open) {
    return '<details class="op-setup"' + (open ? " open" : "") + '><summary>TrackMan settings</summary><dl>' + SETTINGS.map(function (x) { return "<div><dt>" + x[0] + "</dt><dd>" + esc(x[1]) + "</dd></div>"; }).join("") + "</dl></details>";
  }
  function ladderHtml(rows, st) {
    return "<h2>Tees</h2><p class=\"op-count\">" + (st.now === -1 ? "Shortest to longest." : st.passed + " of " + (TEES.length - st.start) + " passed.") + '</p><table class="op-tees"><thead><tr><th scope="col">Tee</th><th scope="col">Status</th><th scope="col">Rounds</th><th scope="col">Best</th><th scope="col" class="op-wide">Front / back yards</th></tr></thead><tbody>' + TEES.map(function (t, i) {
      var mine = rows.filter(function (r) { return r.tee === t.name; }), best = mine.length ? Math.min.apply(null, mine.map(function (r) { return r.to_par; })) : null;
      var state = best !== null && best <= 0 ? "Passed" : i === st.now ? "Play this tee" : st.now === -1 ? "" : i < st.start ? "Skipped" : "Locked";
      return '<tr class="' + (state === "Passed" ? "is-passed" : state === "Play this tee" ? "is-now" : "") + '"><th scope="row">' + t.name + "</th><td>" + state + "</td><td>" + (mine.length || "") + "</td><td>" + (best === null ? "" : toPar(best)) + '</td><td class="op-wide">' + t.front.toLocaleString() + " / " + t.back.toLocaleString() + "</td></tr>";
    }).join("") + '</tbody></table><p class="sp-note">Best is to par. E means even par.</p>';
  }
  function roundsHtml(rows) {
    if (!rows.length) return "";
    return '<h2 class="op-gap">Every round</h2><ul class="sp-list op-rounds">' + rows.map(function (r, i) {
      return "<li><span>" + esc(r.tee) + ", " + r.nine + " 9<small>" + esc(day(r.played_on)) + (r.to_par <= 0 ? ". Passed" : "") + "</small></span><b>" + r.score + " <small>" + toPar(r.to_par) + "</small></b>" +
        // Only the newest, because every round before it decided which tee came next.
        (i === 0 ? '<button type="button" class="link-btn" data-remove="' + esc(r.id) + '" aria-label="Remove the newest round, ' + r.score + " from " + esc(r.tee) + '">Remove</button>' : "<span></span>") + "</li>";
    }).join("") + "</ul>";
  }

  // ---------- Page ----------
  async function load() {
    var no = ++loadNo, sid = currentId();
    if (!sid) {
      body.innerHTML = picker() + '<h1>Operation Par</h1><p class="dash-lead">' + (who[1].failed ? "We can’t load this right now. Try reloading the page."
        : isCoach ? (students.length ? "Choose a golfer to see their tee and add a round." : 'Add your first student. Then you can track their rounds.</p><p><a class="btn" href="#students">Add a student</a>')
        : "Your account isn’t linked to a student yet. Caleb will set that up.") + "</p>";
      wirePicker();
      return;
    }
    var r = await get(sb.from("operation_par_rounds").select("id, played_on, saved_at, tee, nine, score, to_par").eq("student_id", sid)
      .order("saved_at", { ascending: false }).limit(500));
    if (no !== loadNo) return;
    if (r.failed) {
      body.innerHTML = picker() + '<h1>Operation Par</h1><p class="dash-lead">We can’t load the rounds right now. Try reloading the page.</p>';
      wirePicker();
      return;
    }
    draw(sid, r.data);
  }

  function wirePicker() {
    var pick = $("#op-student");
    if (pick) pick.addEventListener("change", async function () {
      coachPick = pick.value;
      await load();
      var again = $("#op-student"); if (again) again.focus();
    });
  }

  function draw(sid, rows) {
    var st = standing(rows, keptStart(sid));
    body.innerHTML = picker() + '<h1>Operation Par</h1><p class="dash-lead">Play 9 holes on TrackMan. Shoot par or better and you move up to the next longer tee.</p>' +
      (flash ? '<p class="pr-flash" role="status">' + esc(flash) + "</p>" : "") +
      playHtml(rows, st) + setupHtml(!rows.length) + ladderHtml(rows, st) + roundsHtml(rows);
    flash = "";
    wirePicker();

    if ($("#op-tee")) $("#op-tee").addEventListener("change", function () {
      keepStart(sid, $("#op-tee").value);
      draw(sid, rows);
      $("#op-tee").focus();
    });

    var id = newId(), msg = $("#op-msg");   // the same id on a second try, so a round can't be saved twice
    if ($("#op-form")) $("#op-form").addEventListener("submit", async function (e) {
      e.preventDefault();
      var nine = $("[name=op-nine]:checked"), field = $("#op-score"), date = $("#op-date"), btn = $("#op-form [type=submit]");
      var text = field.value.trim(), score = /^\d{1,3}$/.test(text) ? Number(text) : NaN, tee = TEES[st.now];
      if (!nine) { P.say(msg, "Pick the front 9 or the back 9.", "error"); $("[name=op-nine]").focus(); return; }
      if (!(score >= MIN && score <= MAX)) { P.say(msg, "Type your total for the 9 holes, like 41.", "error"); field.focus(); return; }
      if (!date.value || !date.checkValidity()) { P.say(msg, "Pick the day you played. It can’t be in the future.", "error"); date.focus(); return; }
      P.say(msg, "");
      P.busy(btn, true, "Saving…");
      var r = await get(sb.from("operation_par_rounds").insert({ id: id, student_id: sid, played_on: date.value, tee: tee.name, nine: nine.value, score: score }));
      if (r.failed && r.code !== "23505") {   // 23505: the first try did get through
        P.busy(btn, false);
        P.say(msg, "Couldn’t save. Check your connection and try again. What you typed is still here.", "error");
        return;
      }
      if (sid !== currentId()) return;
      flash = score > PAR[nine.value] ? "You shot " + score + " from " + tee.name + ". Play it again and shoot par or better to move up."
        : st.now === TEES.length - 1 ? "Congrats! You shot " + score + " from " + tee.name + ". You finished every tee!"
        : "Congrats! You shot " + score + " from " + tee.name + ". Move up to " + TEES[st.now + 1].name + ".";
      await load();
      window.scrollTo(0, 0);
    });

    var rm = $("[data-remove]");
    if (!rm) return;
    rm.addEventListener("click", async function () {
      if (!rm.dataset.sure) {   // first tap asks, second tap removes
        rm.dataset.sure = "1"; rm.textContent = "Tap again to remove"; rm.removeAttribute("aria-label");
        return;
      }
      P.busy(rm, true, "Removing…");
      var r = await get(sb.from("operation_par_rounds").delete().eq("id", rm.dataset.remove));
      if (r.failed) { P.busy(rm, false); rm.textContent = "Couldn’t remove. Try again"; return; }
      if (sid !== currentId()) return;
      flash = "Removed.";
      await load();
    });
    rm.addEventListener("blur", function () { if (rm.dataset.sure && !rm.disabled) { delete rm.dataset.sure; rm.textContent = "Remove"; } });
  }

  await load();
  if (sel) sel.addEventListener("change", load);
})();
