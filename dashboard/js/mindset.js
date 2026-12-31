// Student dashboard: Mindset. Short Golfer A and Golfer B stories (text lives in mindset-stories.js).
// Addresses: #mindset (list), #mindset/<story id> (one story).
// A golfer who was given the story as a task can tick it off at the end. Caleb gets a link to give it.
(function () {
  "use strict";
  var P = window.Portal, STORIES = window.MINDSET, T = window.PortalTasks;
  var body = document.getElementById("mindset-body");
  if (!P || !P.configured || !STORIES || !body) return;
  var sb = P.client, sel = document.getElementById("student-select"), routeNo = 0;

  function esc(t) {
    return String(t).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function draw(html, focus) {
    body.innerHTML = html;
    var h = focus && body.querySelector("h1");
    if (h) h.focus({ preventScroll: true });
  }

  function list() {
    var groups = STORIES.map(function (s) { return s.when; }).filter(function (w, i, all) { return all.indexOf(w) === i; });
    draw('<h1 tabindex="-1">Mindset</h1><p class="dash-lead">Golfer A and Golfer B have the same swing. They just think differently. Each story takes about two minutes.</p>' +
      groups.map(function (w) {
        return '<h2 class="dash-sub">' + esc(w) + '</h2><ul class="ms-list">' + STORIES.filter(function (s) { return s.when === w; }).map(function (s) {
          return '<li><a href="#mindset/' + esc(s.id) + '"><strong>' + esc(s.title) + "</strong><span>" + esc(s.line) + "</span></a></li>";
        }).join("") + "</ul>";
      }).join(""));
  }

  function story(s) {
    var next = STORIES[STORIES.indexOf(s) + 1];
    draw('<p class="pl-back"><a href="#mindset">All stories</a></p><article class="ms-story"><h1 tabindex="-1">' + esc(s.title) + '</h1><p class="ms-idea">' + esc(s.idea) + "</p>" +
      '<p class="ms-scene">' + esc(s.scene) + "</p>" +
      s.moments.map(function (m) {
        return '<section class="ms-moment"><h2>' + esc(m.at) + '</h2><div class="ms-pair"><div><h3>Golfer A</h3><p>' + esc(m.a) + '</p></div><div class="ms-b"><h3>Golfer B</h3><p>' + esc(m.b) + "</p></div></div></section>";
      }).join("") +
      '<section class="ms-end"><h2>The difference</h2><p>' + esc(s.point) + "</p><h2>Ask yourself</h2><p>" + esc(s.ask) + "</p><h2>Your turn</h2><p>" + esc(s.turn) + "</p></section></article>" +
      '<div id="ms-task"></div>' +
      (next ? '<p class="ms-next">Next story: <a href="#mindset/' + esc(next.id) + '">' + esc(next.title) + "</a></p>" : ""), true);
  }

  // The end of the story: a link for Caleb, or a "done" button when it's on the golfer's task list.
  async function taskPart(s, no) {
    var auth = await sb.auth.getSession(), session = auth && auth.data && auth.data.session;
    if (!session || !T) return;
    var who = await sb.from("profiles").select("role").eq("id", session.user.id).maybeSingle();
    if (no !== routeNo || who.error) return;
    var box = document.getElementById("ms-task");
    if (who.data && who.data.role === "coach") {
      box.innerHTML = '<p><a class="btn" href="#tasks/new//mindset/' + esc(s.id) + '">Give this story to a student</a></p>';
      return;
    }
    var sid = sel && sel.value;
    if (!sid) {
      var st = await sb.from("students").select("id").order("first_name").limit(1);
      sid = st.data && st.data[0] && st.data[0].id;
    }
    if (!sid) return;
    var r = await T.load(sid);
    if (no !== routeNo || r.failed) return;
    var mine = r.data.filter(function (t) { return t.goes_to === "mindset/" + s.id; });
    if (!mine.length) return;
    box.innerHTML = '<p>Caleb asked you to read this one.</p><p><button type="button" class="btn">I read it</button></p><p class="portal-msg" role="status" aria-live="polite" hidden></p>';
    var btn = box.querySelector("button"), msg = box.querySelector(".portal-msg");
    btn.addEventListener("click", async function () {
      P.busy(btn, true, "Saving…");
      var failed = false;
      try {
        var done = await Promise.all(mine.map(function (t) { return sb.rpc("set_task_done", { task_id: t.id, is_done: true }); }));
        failed = done.some(function (d) { return d.error; });
      } catch (e) { failed = true; }
      P.busy(btn, false);
      if (failed) { P.say(msg, "Couldn’t save that. Check your connection and try again.", "error"); return; }
      btn.hidden = true;
      P.say(msg, "Nice work. Caleb can see you did it.", "ok");
    });
  }

  function route() {
    var parts = window.location.hash.replace(/^#/, "").split("/"), no = ++routeNo;
    if (parts[0] !== "mindset") return;
    var s = STORIES.find(function (x) { return x.id === parts[1]; });
    if (!s) { list(); return; }
    story(s);
    taskPart(s, no).catch(function () {});   // the story still reads fine without this part
  }
  window.addEventListener("hashchange", route);
  if (sel) sel.addEventListener("change", route);
  route();
})();
