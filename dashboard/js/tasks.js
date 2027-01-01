// Student dashboard: Tasks. Caleb gives a task to one or more golfers, and they tick it off.
// Addresses: #tasks (list), and for the coach #tasks/new and #tasks/new/<student id> (give one).
// #tasks/new/<student id or nothing>/<page key> also picks the page to open, like #tasks/new//mindset/tournament-first-tee.
// Golfers see their open tasks on Home too (js/home.js uses window.PortalTasks for that).
// Golfers and parents can only tick. The database enforces that (supabase/student-tasks.sql).
(function () {
  "use strict";
  var P = window.Portal, M = window.PROCESS_MODULE;
  if (!P || !P.configured) return;
  var sb = P.client;
  var TITLE_MAX = 120, DETAILS_MAX = 1000;   // same limits as supabase/student-tasks.sql

  // Pages a task can open. key is saved in the database, so don't rename one.
  // title fills in the task when Caleb hasn't typed one yet.
  var PAGES = [
    { key: "practice", name: "Practice", href: "#practice", go: "Open Practice", title: "Do one practice session" },
    { key: "ball-striking", name: "Ball Striking Challenge", href: "#ball-striking", go: "Open the challenge", title: "Take the Ball Striking Challenge" },
    { key: "speed", name: "Driver Speed", href: "#speed", go: "Open Driver Speed", title: "Do one driver speed session" },
    { key: "putting", name: "Putting Test", href: "#putting", go: "Open the Putting Test", title: "Take the Putting Test" },
    { key: "operation-par", name: "Operation Par", href: "#operation-par", go: "Open Operation Par", title: "Play a round of Operation Par" },
    { key: "selection-game", name: "Selection Game", href: "../selection-game.html", go: "Play the game", title: "Play one round of the Selection Game" },
    { key: "plans", name: "Coach’s plans", href: "#plans", go: "Open your coach’s plan", title: "Read your coach’s plan" }
  ].concat(((M && M.lessons) || []).map(function (l) {
    return { key: "learning/" + l.id, name: "Process lesson: " + l.title, href: "#learning/" + l.id, go: "Open the lesson", title: "Read the lesson: " + l.title };
  }), (window.MINDSET || []).map(function (s) {
    return { key: "mindset/" + s.id, name: "Mindset story: " + s.title, href: "#mindset/" + s.id, go: "Read the story", title: "Read the story: " + s.title };
  }));

  // ---------- Small helpers ----------
  function esc(t) {
    return String(t === undefined || t === null ? "" : t).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function linked(text) {   // plain text, with web links made tappable
    return text.split(/(https?:\/\/[^\s<>"']+)/).map(function (part, i) {
      if (i % 2 === 0) return esc(part);
      var end = (part.match(/[.,;:!?)]+$/) || [""])[0], url = part.slice(0, part.length - end.length);
      return '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(url) + "</a>" + esc(end);
    }).join("");
  }
  function fullName(st) { return st.first_name + (st.last_name ? " " + st.last_name : ""); }
  function shortDay(d) { return new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric" }); }
  function weekDay(d) { return new Date(d + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }); }
  function today() { var d = new Date(); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function late(t) { return Boolean(!t.done_at && t.due_on && t.due_on < today()); }
  function dueText(t) {
    if (!t.due_on) return "";
    return t.due_on === today() ? "Do it today" : late(t) ? "Was due " + weekDay(t.due_on) : "Do it by " + weekDay(t.due_on);
  }
  // Soonest date first, then tasks with no date, oldest first.
  function sortOpen(rows) {
    return rows.slice().sort(function (a, b) {
      var x = a.due_on || "9999", y = b.due_on || "9999";
      return x !== y ? (x < y ? -1 : 1) : a.created_at < b.created_at ? -1 : 1;
    });
  }
  async function get(query) {
    try { var r = await query; return r.error ? { failed: true, data: null } : { failed: false, data: r.data }; }
    catch (e) { return { failed: true, data: null }; }
  }
  var FIELDS = "id, student_id, title, details, goes_to, due_on, created_at, done_at";
  function openTasks(sid) {
    var q = sb.from("student_tasks").select(FIELDS).is("done_at", null);
    if (sid) q = q.eq("student_id", sid);
    return get(q.order("created_at", { ascending: false }).limit(500));
  }
  function doneTasks(sid) {
    var q = sb.from("student_tasks").select(FIELDS).not("done_at", "is", null);
    if (sid) q = q.eq("student_id", sid);
    return get(q.order("done_at", { ascending: false }).limit(100));
  }

  // ---------- One golfer's list, with boxes to tick ----------
  function more(t) {
    var page = PAGES.find(function (p) { return p.key === t.goes_to; });
    return (t.details ? '<p class="tk-details">' + linked(t.details) + "</p>" : "") +
      (page && !t.done_at ? '<p class="tk-go"><a href="' + esc(page.href) + '">' + esc(page.go) + "</a></p>" : "");
  }
  function tickList(rows) {
    return '<ul class="tk-list">' + rows.map(function (t) {
      return '<li class="' + (t.done_at ? "is-done" : "") + '"><label class="tk-do"><input type="checkbox" data-task="' + esc(t.id) + '"' + (t.done_at ? " checked" : "") + "><span>" + esc(t.title) + "</span></label>" +
        '<div class="tk-more">' + (t.done_at ? '<p class="tk-due">Done ' + esc(shortDay(t.done_at)) + "</p>" : t.due_on ? '<p class="tk-due">' + esc(dueText(t)) + "</p>" : "") + more(t) + "</div></li>";
    }).join("") + '</ul><p class="portal-msg" role="status" aria-live="polite" hidden></p>';
  }
  // The box saves right away. A ticked task stays on the page until the next visit, so a slip is easy to undo.
  function wireTicks(root) {
    var msg = root.querySelector(".tk-list + .portal-msg");
    root.querySelectorAll("input[data-task]").forEach(function (box) {
      box.addEventListener("change", async function () {
        var on = box.checked, li = box.closest("li");
        li.classList.toggle("is-done", on);
        box.disabled = true;
        var r = await get(sb.rpc("set_task_done", { task_id: box.dataset.task, is_done: on }));
        box.disabled = false;
        box.focus({ preventScroll: true });
        if (r.failed) {
          box.checked = !on;
          li.classList.toggle("is-done", !on);
          P.say(msg, "Couldn’t save that. Check your connection and try again.", "error");
          return;
        }
        P.say(msg, on ? "Nice work. Caleb can see you did it." : "Back on your list.", "ok");
      });
    });
  }

  // ---------- The part on Home ----------
  window.PortalTasks = {
    load: function (sid) { return openTasks(sid); },
    homeHtml: function (res, sid, name, isCoach) {
      var rows = sortOpen(res.data || []);
      if (isCoach) {
        if (res.failed) return "";
        return '<section class="tk-home"><h2>Tasks</h2>' + (rows.length
          ? '<ul class="tk-list">' + rows.map(function (t) { return '<li><p class="tk-title">' + esc(t.title) + "</p>" + (t.due_on ? '<p class="tk-due">' + esc(dueText(t)) + "</p>" : "") + "</li>"; }).join("") + "</ul>"
          : "<p>" + esc(name) + " has nothing to do right now.</p>") +
          '<p class="tk-links"><a href="#tasks/new/' + esc(sid) + '">Give ' + esc(name) + ' a task</a> <a href="#tasks">See all tasks</a></p></section>';
      }
      if (!rows.length) return "";
      return '<section class="tk-home"><h2>To do from Caleb</h2>' + tickList(rows) + '<p class="tk-links"><a href="#tasks">See finished tasks</a></p></section>';
    },
    wire: function (root) { var el = root.querySelector(".tk-home"); if (el && el.querySelector("input[data-task]")) wireTicks(el); }
  };

  // ---------- The Tasks page ----------
  var body = document.getElementById("tasks-body");
  if (!body) return;
  function $(sel) { return body.querySelector(sel); }

  (async function () {
    var s = await sb.auth.getSession();
    var session = s && s.data && s.data.session;
    if (!session) return;

    var isCoach = false, students = [], whoFailed = false;
    var sel = document.getElementById("student-select");
    var show = "", flash = "", routeNo = 0;   // show = the golfer the coach is filtering by

    // Read again on each visit, so a student added a minute ago is in the list.
    async function loadWho() {
      var who = await Promise.all([
        get(sb.from("profiles").select("role").eq("id", session.user.id).maybeSingle()),
        get(sb.from("students").select("id, first_name, last_name").order("first_name"))
      ]);
      isCoach = Boolean(who[0].data && who[0].data.role === "coach");
      whoFailed = who[0].failed || who[1].failed;
      students = who[1].data || [];
    }
    function byId(id) { return students.find(function (x) { return x.id === id; }); }
    function draw(html, focus) {
      body.innerHTML = (flash ? '<p class="pr-flash" role="status">' + esc(flash) + "</p>" : "") + html;
      flash = "";
      var h = focus && $("h1");
      if (h) h.focus();
    }
    var TROUBLE = "We can’t load this right now. Try reloading the page.";

    // ----- Golfer or parent -----
    async function myPage(no) {
      var sid = (sel && sel.value) || (students[0] ? students[0].id : "");
      if (!sid) { draw('<h1 tabindex="-1">Tasks</h1><p class="dash-lead">Your account isn’t linked to a student yet. Caleb will set that up.</p>'); return; }
      var r = await Promise.all([openTasks(sid), doneTasks(sid)]);
      if (no !== routeNo) return;
      if (r[0].failed || r[1].failed) { draw('<h1 tabindex="-1">Tasks</h1><p class="dash-lead">' + TROUBLE + "</p>"); return; }
      var open = sortOpen(r[0].data), done = r[1].data;
      draw('<h1 tabindex="-1">Tasks</h1><p class="dash-lead">Things Caleb asked ' + (students.length > 1 ? esc(byId(sid).first_name) : "you") + " to do. Tap the box when it’s done.</p>" +
        '<div class="tk-part">' + (open.length ? tickList(open) : "<p>" + (done.length ? "You’re all caught up." : "No tasks yet. When Caleb gives you one, it shows up here and on Home.") + "</p>") + "</div>" +
        (done.length ? '<h2 class="dash-sub">Finished</h2><div class="tk-part">' + tickList(done) + "</div>" : ""));
      body.querySelectorAll(".tk-part").forEach(function (el) { if (el.querySelector(".tk-list")) wireTicks(el); });
    }

    // ----- Coach: every task -----
    function coachList(rows) {
      return '<ul class="tk-list tk-coach">' + rows.map(function (t) {
        var st = byId(t.student_id), page = PAGES.find(function (p) { return p.key === t.goes_to; });
        return "<li" + (late(t) ? ' class="is-late"' : "") + '><div><p class="tk-title">' + esc(t.title) + '</p><p class="tk-due">' + esc(st ? fullName(st) : "") + ". " +
          esc(t.done_at ? "Done " + shortDay(t.done_at) : dueText(t) || "Given " + shortDay(t.created_at)) + (page ? ". Opens " + esc(page.name) : "") + "</p>" +
          (t.details ? '<p class="tk-details">' + linked(t.details) + "</p>" : "") + '</div><button type="button" class="link-btn" data-remove="' + esc(t.id) + '" aria-label="Remove ' + esc(t.title) + (st ? " for " + esc(st.first_name) : "") + '">Remove</button></li>';
      }).join("") + "</ul>";
    }
    async function coachPage(no) {
      if (!students.length) {
        draw('<h1 tabindex="-1">Tasks</h1><p class="dash-lead">' + (whoFailed ? TROUBLE + "</p>" : 'Add your first student. Then you can give them a task.</p><p><a class="btn" href="#students">Add a student</a></p>'));
        return;
      }
      if (!byId(show)) show = "";
      var r = await Promise.all([openTasks(show), doneTasks(show)]);
      if (no !== routeNo) return;
      var html = '<h1 tabindex="-1">Tasks</h1><p class="dash-lead">Give a golfer something to do. They tick it off when it’s done.</p>';
      if (r[0].failed || r[1].failed) { draw(html + "<p>" + TROUBLE + "</p>"); return; }
      var open = sortOpen(r[0].data), done = r[1].data;
      draw(html + '<p class="pl-new"><a class="btn" href="#tasks/new' + (show ? "/" + esc(show) : "") + '">Give a task</a></p>' +
        '<div class="student-pick"><label for="tasks-student">Show</label><select id="tasks-student"><option value="">All golfers</option>' +
        students.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === show ? " selected" : "") + ">" + esc(fullName(x)) + "</option>"; }).join("") + "</select></div>" +
        '<h2 class="dash-sub">Not done yet</h2>' + (open.length ? coachList(open) : "<p>Nothing waiting.</p>") +
        (done.length ? '<h2 class="dash-sub">Done</h2>' + coachList(done) : "") +
        '<p class="portal-msg" id="tasks-msg" role="status" aria-live="polite" hidden></p>');

      var pick = $("#tasks-student");
      pick.addEventListener("change", async function () {
        show = pick.value;
        await route();
        var again = $("#tasks-student"); if (again) again.focus();
      });
      // First tap asks, second tap removes.
      body.querySelectorAll("[data-remove]").forEach(function (btn) {
        var label = btn.getAttribute("aria-label");
        function calm() { btn.textContent = "Remove"; btn.classList.remove("is-sure"); btn.setAttribute("aria-label", label); }
        btn.addEventListener("blur", function () { if (!btn.disabled) calm(); });
        btn.addEventListener("click", async function () {
          if (!btn.classList.contains("is-sure")) {
            btn.focus();   // Safari doesn't focus a tapped button, and blur is what calms it down
            btn.classList.add("is-sure"); btn.textContent = "Yes, remove"; btn.setAttribute("aria-label", "Yes, " + label.charAt(0).toLowerCase() + label.slice(1));
            return;
          }
          btn.disabled = true;
          var d = await get(sb.from("student_tasks").delete().eq("id", btn.dataset.remove));
          btn.disabled = false;
          if (no !== routeNo) return;
          if (d.failed) { calm(); P.say($("#tasks-msg"), "Couldn’t remove the task. Check your connection and try again.", "error"); return; }
          flash = "Task removed.";
          route();
        });
      });
    }

    // ----- Coach: give a task -----
    function givePage(sid, pageKey) {
      if (!students.length) { window.location.hash = "#tasks"; return; }
      var only = students.length === 1;
      draw('<p class="pl-back"><a href="#tasks">All tasks</a></p><h1 tabindex="-1">Give a task</h1>' +
        '<form id="task-form" class="pl-form" novalidate>' +
        '<fieldset class="tk-who"><legend>Who is it for?</legend>' + (only ? "" : '<label class="check"><input type="checkbox" id="task-all"> Everyone</label>') +
        students.map(function (x) { return '<label class="check"><input type="checkbox" name="task-for" value="' + esc(x.id) + '"' + (only || x.id === sid ? " checked" : "") + "> " + esc(fullName(x)) + "</label>"; }).join("") + "</fieldset>" +
        '<label for="task-title">What should they do?</label><input id="task-title" class="pr-input" type="text" maxlength="' + TITLE_MAX + '" autocomplete="off">' +
        '<label for="task-page">Page to open (optional)</label><select id="task-page" class="pr-input"><option value="">None</option>' +
        PAGES.map(function (p) { return '<option value="' + esc(p.key) + '">' + esc(p.name) + "</option>"; }).join("") + "</select>" +
        '<label for="task-due">Do it by (optional)</label><input id="task-due" class="pr-input" type="date" min="' + today() + '" max="2099-12-31">' +
        '<label for="task-details">More detail (optional)</label><textarea id="task-details" class="pr-input" rows="4" maxlength="' + DETAILS_MAX + '"></textarea>' +
        '<p class="portal-msg" id="task-msg" role="status" aria-live="polite" hidden></p>' +
        '<div class="bs-row"><button type="submit" class="btn">Give task</button></div></form>', true);

      var form = $("#task-form"), msg = $("#task-msg"), all = $("#task-all"), title = $("#task-title"), page = $("#task-page");
      var boxes = Array.prototype.slice.call(form.querySelectorAll("[name=task-for]")), filled = "";
      function picked() { return boxes.filter(function (b) { return b.checked; }).map(function (b) { return b.value; }); }
      if (all) {
        all.addEventListener("change", function () { boxes.forEach(function (b) { b.checked = all.checked; }); });
        boxes.forEach(function (b) { b.addEventListener("change", function () { all.checked = picked().length === boxes.length; }); });
      }
      page.addEventListener("change", function () {   // fills in a title, but never over Caleb's own words
        var p = PAGES.find(function (x) { return x.key === page.value; });
        if (!title.value.trim() || title.value === filled) title.value = filled = p ? p.title : "";
      });

      if (pageKey && PAGES.some(function (p) { return p.key === pageKey; })) { page.value = pageKey; page.dispatchEvent(new Event("change")); }

      form.addEventListener("input", function () { P.say(msg, ""); });
      form.addEventListener("submit", async function (e) {
        e.preventDefault();
        var ids = picked(), btn = form.querySelector("[type=submit]"), due = $("#task-due"), no = routeNo;
        function stop(text, el) { P.say(msg, text, "error"); el.focus(); }
        if (!ids.length) { stop("Pick who it’s for.", boxes[0]); return; }
        if (!title.value.trim()) { stop("Write what they should do.", title); return; }
        if (!due.checkValidity()) { stop("Pick today or a later date.", due); return; }
        var row = { title: title.value.trim(), details: $("#task-details").value.trim() || null, goes_to: page.value || null, due_on: due.value || null };
        P.say(msg, "");
        P.busy(btn, true, "Saving…");
        // One request, so either everyone gets it or nobody does.
        var r = await get(sb.from("student_tasks").insert(ids.map(function (id) { return Object.assign({ student_id: id }, row); })));
        if (r.failed) {
          P.busy(btn, false);
          P.say(msg, "Couldn’t save the task. Check your connection and try again. Your writing is still here.", "error");
          return;
        }
        var links = await get(sb.from("student_access").select("student_id").in("student_id", ids));
        if (no !== routeNo) return;
        var noLogin = links.failed ? [] : ids.filter(function (id) { return !links.data.some(function (a) { return a.student_id === id; }); });
        flash = "Task given to " + (ids.length === 1 ? byId(ids[0]).first_name : ids.length + " golfers") + "." +
          (noLogin.length ? " No login yet: " + noLogin.map(function (id) { return byId(id).first_name; }).join(", ") + ". Invite them on the Students page so they can see it." : "");
        show = ids.length === 1 ? ids[0] : "";
        window.location.hash = "#tasks";
      });
    }

    // ----- Address -----
    async function route() {
      var parts = window.location.hash.replace(/^#/, "").split("/"), no = ++routeNo;
      if (parts[0] !== "tasks") return;
      await loadWho();
      if (no !== routeNo) return;
      if (!isCoach) return myPage(no);
      if (parts[1] === "new") return givePage(parts[2] || "", parts.slice(3).join("/"));
      return coachPage(no);
    }
    window.addEventListener("hashchange", route);
    if (sel) sel.addEventListener("change", route);
    route();
  })();
})();
