// Student dashboard: Selection Game rounds (the "Selection Game" tab).
// Students and parents see the chosen student's rounds and trend.
// The coach sees the latest rounds for every student.
(async function () {
  "use strict";
  var P = window.Portal;
  if (!P || !P.configured) return;
  var sb = P.client;
  var body = document.getElementById("gr-body");
  var lead = document.getElementById("gr-lead");
  if (!body) return;

  var s = await sb.auth.getSession();
  var session = s && s.data && s.data.session;
  if (!session) return;

  function esc(t) {
    return String(t).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function toPar(n) { return n === 0 ? "E" : (n > 0 ? "+" + n : String(n)); }
  function day(iso) {
    return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  }
  function pct(r, t) { return t ? Math.round(r / t * 100) + "%" : "–"; }

  var prof = await sb.from("profiles").select("role").eq("id", session.user.id).maybeSingle();
  var isCoach = prof.data && prof.data.role === "coach";

  if (isCoach) {
    lead.textContent = "The latest Selection Game rounds from all your students.";
    var all = await sb.from("game_rounds")
      .select("id, played_at, score_to_par, birdies, pars, bogeys, doubles, observe_right, observe_total, students(first_name, last_name)")
      .order("played_at", { ascending: false }).limit(100);
    if (all.error) { body.innerHTML = '<p class="portal-msg is-error">Couldn’t load rounds. Try reloading the page.</p>'; return; }
    var rows = all.data || [];
    if (!rows.length) { body.innerHTML = '<p class="empty">No rounds saved yet.</p>'; return; }
    body.innerHTML = '<div class="scroll"><table class="lb gr-table"><thead><tr><th>Date</th><th>Student</th><th class="n">Score</th><th class="n">Birdies</th><th class="n">Pars</th><th class="n">Bogeys</th><th class="n">Doubles</th><th class="n">Observe</th></tr></thead><tbody>' +
      rows.map(function (r) {
        var st = r.students || {};
        return "<tr><td>" + day(r.played_at) + "</td><td>" + esc((st.first_name || "") + (st.last_name ? " " + st.last_name : "")) +
          '</td><td class="n"><b>' + toPar(r.score_to_par) + '</b></td><td class="n">' + r.birdies + '</td><td class="n">' + r.pars +
          '</td><td class="n">' + r.bogeys + '</td><td class="n">' + r.doubles + '</td><td class="n">' + pct(r.observe_right, r.observe_total) + "</td></tr>";
      }).join("") + "</tbody></table></div>";
    return;
  }

  // Student or parent: which student? Follow the dashboard's "Viewing" picker if there is one.
  var sel = document.getElementById("student-select");
  async function currentStudent() {
    if (sel && sel.value) return sel.value;
    var st = await sb.from("students").select("id").order("first_name").limit(1);
    return st.data && st.data[0] ? st.data[0].id : null;
  }

  async function load() {
    var sid = await currentStudent();
    if (!sid) { body.innerHTML = '<p class="empty">Your account isn’t linked to a student yet. Caleb will set that up.</p>'; return; }
    var res = await sb.from("game_rounds")
      .select("id, played_at, holes_played, score_to_par, birdies, pars, bogeys, doubles, observe_right, observe_total")
      .eq("student_id", sid).order("played_at", { ascending: true }).limit(500);
    if (res.error) { body.innerHTML = '<p class="portal-msg is-error">Couldn’t load rounds. Try reloading the page.</p>'; return; }
    render(res.data || []);
  }

  function render(rounds) {
    if (!rounds.length) {
      body.innerHTML = '<div class="dash-empty"><p><strong>No rounds yet.</strong> Play The Selection Game while you’re signed in, and your 9-hole scores will show up here.</p></div>';
      return;
    }
    var scores = rounds.map(function (r) { return r.score_to_par; });
    var best = Math.min.apply(null, scores);
    var last5 = scores.slice(-5);
    var avg5 = last5.reduce(function (a, b) { return a + b; }, 0) / last5.length;
    var obsR = rounds.reduce(function (a, r) { return a + r.observe_right; }, 0);
    var obsT = rounds.reduce(function (a, r) { return a + r.observe_total; }, 0);

    var html = '<div class="gr-stats">' +
      stat("Rounds", rounds.length) +
      stat("Best round", toPar(best)) +
      stat("Average, last " + last5.length, toPar(Math.round(avg5 * 10) / 10)) +
      stat("Observe right", pct(obsR, obsT)) +
      "</div>";
    if (rounds.length >= 2) html += '<div class="gr-chart-box"><h2>Score over time</h2>' + chart(rounds) + '<p class="auth-small">Each dot is one 9-hole round. Lower is better.</p></div>';
    html += '<h2 class="gr-h2">Recent rounds</h2><div class="scroll"><table class="lb gr-table"><thead><tr><th>Date</th><th class="n">Score</th><th class="n">Birdies</th><th class="n">Pars</th><th class="n">Bogeys</th><th class="n">Doubles</th><th class="n">Observe</th></tr></thead><tbody>' +
      rounds.slice().reverse().slice(0, 20).map(function (r) {
        return "<tr><td>" + day(r.played_at) + '</td><td class="n"><b>' + toPar(r.score_to_par) + '</b></td><td class="n">' + r.birdies +
          '</td><td class="n">' + r.pars + '</td><td class="n">' + r.bogeys + '</td><td class="n">' + r.doubles +
          '</td><td class="n">' + r.observe_right + "/" + r.observe_total + "</td></tr>";
      }).join("") + "</tbody></table></div>";
    body.innerHTML = html;
  }

  function stat(label, value) {
    return '<div class="gr-stat"><span>' + esc(label) + "</span><b>" + esc(value) + "</b></div>";
  }

  // Simple line chart. Better scores (lower) sit higher, with a line at even par.
  function chart(rounds) {
    var W = 640, H = 220, L = 44, R = 16, T = 16, B = 30;
    var ys = rounds.map(function (r) { return r.score_to_par; });
    var lo = Math.min(0, Math.min.apply(null, ys)) - 1, hi = Math.max(0, Math.max.apply(null, ys)) + 1;
    var n = rounds.length;
    function x(i) { return L + (n === 1 ? 0 : i * (W - L - R) / (n - 1)); }
    function y(v) { return T + (v - lo) * (H - T - B) / (hi - lo); }
    var step = Math.max(1, Math.ceil((hi - lo) / 6));
    var grid = "";
    for (var v = Math.ceil(lo); v <= hi; v += step) {
      grid += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" class="gr-grid' + (v === 0 ? " gr-zero" : "") + '"/>' +
        '<text x="' + (L - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end" class="gr-axis">' + toPar(v) + "</text>";
    }
    var pts = rounds.map(function (r, i) { return x(i).toFixed(1) + "," + y(r.score_to_par).toFixed(1); }).join(" ");
    var dots = rounds.map(function (r, i) {
      return '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(r.score_to_par).toFixed(1) + '" r="4" class="gr-dot"><title>' +
        day(r.played_at) + ": " + toPar(r.score_to_par) + "</title></circle>";
    }).join("");
    var labels = '<text x="' + L + '" y="' + (H - 8) + '" class="gr-axis">' + day(rounds[0].played_at) + "</text>" +
      '<text x="' + (W - R) + '" y="' + (H - 8) + '" text-anchor="end" class="gr-axis">' + day(rounds[n - 1].played_at) + "</text>";
    return '<svg class="gr-chart" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Score to par for each round, oldest to newest">' +
      grid + '<polyline points="' + pts + '" class="gr-line"/>' + dots + labels + "</svg>";
  }

  if (sel) sel.addEventListener("change", load);
  load();
})();
