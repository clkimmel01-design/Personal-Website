// Student dashboard: Plans. Private lesson plans Caleb writes for one golfer at a time.
// Addresses: #plans (list), /new (write one), /<id> (read), /<id>/edit (change).
// Golfers and parents can only read. The database enforces that too (supabase/lesson-plans.sql).
(async function () {
  "use strict";
  var P = window.Portal;
  if (!P || !P.configured) return;
  var sb = P.client;
  var body = document.getElementById("plans-body");
  if (!body) return;

  // Every new plan has the same four steps, in this order. They are saved as headings inside the plan's text,
  // so the database didn't change and plans written before this still open. Renaming a step here turns
  // plans already saved with the old name back into ordinary text with headings.
  var STEPS = [
    { name: "Problem", hint: "The one thing holding them back." },
    { name: "Solution", hint: "What to do instead." },
    { name: "Drill", hint: "How to practice it, and how much. Start a line with - for a list." },
    { name: "Goal", hint: "How they’ll know it’s working." },
    { name: "Notes", hint: "Anything else, like a link. Leave it empty if there’s nothing.", optional: true }
  ];

  window.PortalPlans = { html: planHtml };   // Home shows the newest plan written out
  var s = await sb.auth.getSession();
  var session = s && s.data && s.data.session;
  if (!session) return;

  var TITLE_MAX = 100, BODY_MAX = 10000;   // same limits as supabase/lesson-plans.sql
  var STEP_MAX = 1900;                     // five boxes together stay under BODY_MAX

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
  function byId(id) { return students.find(function (x) { return x.id === id; }); }
  function go(path) {
    var to = "#plans" + (path ? "/" + path : "");
    if (window.location.hash === to) route(); else window.location.hash = to;
  }
  async function get(query) {
    try { var r = await query; return r.error ? { failed: true, data: null } : { failed: false, data: r.data }; }
    catch (e) { return { failed: true, data: null }; }
  }

  // ---------- Plan text to HTML. Everything is escaped, so only these few marks do anything:
  // "# " heading, "- " bullet, "1. " numbered step, **bold**, and web links. ----------
  function inline(text) {
    return text.split(/(https?:\/\/[^\s<>"']+)/).map(function (part, i) {
      if (i % 2 === 0) return esc(part).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
      var end = (part.match(/[.,;:!?)*]+$/) || [""])[0], url = part.slice(0, part.length - end.length);
      return '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(url) + "</a>" + esc(end);
    }).join("");
  }
  function joinSteps(vals) {
    if (!vals.some(Boolean)) return "";
    return STEPS.map(function (st, i) {
      // A "# " inside a box would look like the next step, so it becomes plain text.
      var v = (vals[i] || "").replace(/^[ \t]*#+[ \t]+/gm, "").trim();
      return st.optional && !v ? "" : "# " + st.name + "\n" + v;
    }).filter(Boolean).join("\n\n");
  }
  // The text of each step, or null when a plan isn't written in steps.
  function splitSteps(text) {
    var vals = [], ok = String(text).replace(/\r\n?/g, "\n").split("\n").every(function (line) {
      var next = STEPS[vals.length];
      if (next && line.trim() === "# " + next.name) { vals.push(""); return true; }
      if (!vals.length) return !line.trim();
      vals[vals.length - 1] += line + "\n";
      return true;
    });
    if (!ok || STEPS.some(function (st, i) { return !st.optional && i >= vals.length; })) return null;
    return STEPS.map(function (st, i) { return (vals[i] || "").trim(); });
  }
  function planHtml(text) {
    var vals = splitSteps(text);
    if (!vals) return textHtml(text);
    return '<div class="pl-steps">' + STEPS.map(function (st, i) {
      return vals[i] || !st.optional ? '<section><h2>' + st.name + "</h2><div>" + textHtml(vals[i]) + "</div></section>" : "";
    }).join("") + "</div>";
  }
  function textHtml(text) {
    var out = "", list = "", para = [];
    function endPara() { if (para.length) out += "<p>" + para.join("<br>") + "</p>"; para = []; }
    function endList() { if (list) out += "</" + list + ">"; list = ""; }
    String(text).replace(/\r\n?/g, "\n").split("\n").forEach(function (line) {
      var t = line.trim(), m;
      if (!t) { endPara(); return; }   // a blank line between bullets keeps one list
      if ((m = t.match(/^#{1,6}\s+(.+)$/))) { endPara(); endList(); out += "<h2>" + inline(m[1]) + "</h2>"; return; }
      if ((m = t.match(/^(?:[-*•]|(\d{1,2})[.)])\s+(.+)$/))) {
        var kind = m[1] ? "ol" : "ul";
        endPara();
        if (list !== kind) { endList(); out += "<" + kind + ">"; list = kind; }
        out += (m[1] ? '<li value="' + Number(m[1]) + '">' : "<li>") + inline(m[2]) + "</li>";
        return;
      }
      endList(); para.push(inline(t));
    });
    endPara(); endList();
    return out;
  }

  // ---------- Who ----------
  var who = await Promise.all([
    get(sb.from("profiles").select("role").eq("id", session.user.id).maybeSingle()),
    get(sb.from("students").select("id, first_name, last_name").order("first_name"))
  ]);
  var isCoach = Boolean(who[0].data && who[0].data.role === "coach");
  var students = who[1].data || [];
  var sel = document.getElementById("student-select");
  // The coach always chooses the golfer, so a plan can't land with the wrong one by accident.
  var coachPick = students.length === 1 ? students[0].id : "";
  var flash = "", routeNo = 0;

  function currentId() {
    if (isCoach) return coachPick;
    return (sel && sel.value) || (students[0] ? students[0].id : "");
  }

  // ---------- Unsaved writing. Kept in this browser tab, so being signed out or reloading can't lose it. ----------
  function draftKey(sid, id) { return "plan-draft-" + session.user.id + "-" + (id || "new-" + sid); }
  function readDraft(key) { try { return JSON.parse(window.sessionStorage.getItem(key)); } catch (e) { return null; } }
  function keepDraft(key, d) {
    try { if (d) window.sessionStorage.setItem(key, JSON.stringify(d)); else window.sessionStorage.removeItem(key); }
    catch (e) { /* private browsing: writing still works until the page is closed */ }
  }

  // ---------- Pages ----------
  function draw(html, focus) {
    body.innerHTML = (flash ? '<p class="pr-flash" role="status">' + esc(flash) + "</p>" : "") + html;
    flash = "";
    var h = focus && $("h1");
    if (h) h.focus();
  }
  function back(path, text) { return '<p class="pl-back"><a href="#plans' + (path ? "/" + path : "") + '">' + esc(text) + "</a></p>"; }
  function trouble() { draw('<h1 tabindex="-1">Coach’s plans</h1><p class="dash-lead">We can’t load this right now. Try reloading the page.</p>'); }

  async function listPage(no) {
    var sid = currentId(), st = byId(sid);
    if (!students.length) {
      if (who[1].failed) { trouble(); return; }
      draw('<h1 tabindex="-1">Coach’s plans</h1><p class="dash-lead">' + (isCoach
        ? 'Add your first student. Then you can write them a plan.</p><p><a class="btn" href="#students">Add a student</a></p>'
        : "Your account isn’t linked to a student yet. Caleb will set that up.</p>"));
      return;
    }
    var r = sid ? await get(sb.from("lesson_plans").select("id, title, lesson_on").eq("student_id", sid)
      .order("lesson_on", { ascending: false }).order("created_at", { ascending: false }).limit(300)) : { data: [] };
    if (no !== routeNo) return;
    var rows = r.data || [], html = '<h1 tabindex="-1">Coach’s plans</h1>';
    if (isCoach) {
      html += '<p class="dash-lead">Write a plan for one golfer. Only you, that golfer and a linked parent can see it.</p>' +
        '<div class="student-pick"><label for="plans-student">Golfer</label><select id="plans-student"><option value="">Choose a golfer</option>' +
        students.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === sid ? " selected" : "") + ">" + esc(fullName(x)) + "</option>"; }).join("") + "</select></div>" +
        (st && !r.failed ? '<p class="pl-new"><a class="btn" href="#plans/new">Write a plan for ' + esc(st.first_name) + "</a></p>" : "");
    } else {
      html += '<p class="dash-lead">Written by Caleb from ' + (students.length > 1 ? esc(st.first_name) + "’s" : "your") + " lessons. They’re private.</p>";
    }
    if (r.failed) html += "<p>We can’t load the plans right now. Try reloading the page.</p>";
    else if (rows.length) {
      html += '<ul class="pl-list">' + rows.map(function (p) {
        return '<li><a href="#plans/' + esc(p.id) + '"><strong>' + esc(p.title) + "</strong><span>" + esc(day(p.lesson_on)) + "</span></a></li>";
      }).join("") + "</ul>";
    } else if (sid) html += "<p>" + (isCoach ? "No plans for " + esc(st.first_name) + " yet." : "No plans yet. When Caleb writes one, it shows up here.") + "</p>";
    draw(html);
    var pick = $("#plans-student");
    if (pick) pick.addEventListener("change", async function () {
      coachPick = pick.value;
      await route();
      var again = $("#plans-student"); if (again) again.focus();
    });
  }

  async function onePlan(id) {
    // A bad address and a plan that isn't theirs look the same: not found.
    if (!/^[\w-]{1,40}$/.test(id)) return { failed: false, data: null };
    return get(sb.from("lesson_plans").select("id, student_id, title, body, lesson_on").eq("id", id).maybeSingle());
  }
  function notFound() { draw(back("", "All coach’s plans") + '<h1 tabindex="-1">Plan not found</h1><p class="dash-lead">It may have been removed.</p>', true); }

  async function readPage(no, id) {
    var r = await onePlan(id), p = r.data;
    if (no !== routeNo) return;
    if (r.failed) { trouble(); return; }
    if (!p) { notFound(); return; }
    var st = byId(p.student_id);
    if (isCoach) coachPick = p.student_id;
    draw(back("", "All coach’s plans") + '<article class="pl-plan"><h1 tabindex="-1">' + esc(p.title) + '</h1><p class="pl-when">' +
      (st && (isCoach || students.length > 1) ? esc(fullName(st)) + ", " : "Lesson on ") + esc(day(p.lesson_on)) + '</p><div class="pl-text">' + planHtml(p.body) + "</div></article>" +
      (isCoach ? '<div class="bs-row pl-tools"><a class="btn btn-sm" href="#plans/' + esc(p.id) + '/edit">Edit plan</a><button type="button" class="link-btn" id="plan-delete">Delete</button></div>' +
        '<div id="plan-sure" hidden><p>Delete this plan for good? ' + esc(st ? st.first_name : "The golfer") + ' won’t be able to see it anymore.</p><div class="bs-row"><button type="button" class="btn btn-sm btn-danger" id="plan-yes">Delete plan</button><button type="button" class="link-btn" id="plan-no">Keep it</button></div></div>' +
        '<p class="portal-msg" id="plan-msg" role="status" aria-live="polite" hidden></p>' : ""), true);
    if (!isCoach) return;
    var tools = $(".pl-tools"), sure = $("#plan-sure"), del = $("#plan-delete");
    del.addEventListener("click", function () { tools.hidden = true; sure.hidden = false; $("#plan-no").focus(); });
    $("#plan-no").addEventListener("click", function () { sure.hidden = true; tools.hidden = false; del.focus(); });
    $("#plan-yes").addEventListener("click", async function () {
      var btn = $("#plan-yes"), msg = $("#plan-msg");
      P.busy(btn, true, "Deleting…");
      var d = await get(sb.from("lesson_plans").delete().eq("id", p.id));
      P.busy(btn, false);
      if (d.failed) { P.say(msg, "Couldn’t delete the plan. Check your connection and try again.", "error"); return; }
      keepDraft(draftKey(p.student_id, p.id), null);
      if (no !== routeNo) return;
      flash = "Plan deleted."; go("");
    });
  }

  async function writePage(no, id) {
    var p = null;
    if (id) {
      var r = await onePlan(id);
      if (no !== routeNo) return;
      if (r.failed) { trouble(); return; }
      if (!r.data) { notFound(); return; }
      p = r.data; coachPick = p.student_id;
    }
    var sid = coachPick, st = byId(sid);
    if (!st) { go(""); return; }
    var key = draftKey(sid, id), draft = readDraft(key), v = draft || p || { title: "", body: "", lesson_on: today() };
    // A new plan gets the step boxes. An older plan written as one piece of text keeps its one box.
    var steps = v.body ? splitSteps(v.body) : STEPS.map(function () { return ""; });

    draw(back(id || "", id ? "Back to the plan" : "All coach’s plans") + '<h1 tabindex="-1">' + (id ? "Edit plan for " : "New plan for ") + esc(fullName(st)) + "</h1>" +
      (draft ? '<p class="pr-flash">This is your unsaved writing from before. <button type="button" class="link-btn" id="plan-reset">' + (id ? "Go back to the saved plan" : "Start over") + "</button></p>" : "") +
      '<form id="plan-form" class="pl-form" novalidate>' +
      '<label for="plan-title">Title</label><input id="plan-title" class="pr-input" type="text" maxlength="' + TITLE_MAX + '" autocomplete="off" value="' + esc(v.title) + '">' +
      '<label for="plan-date">Lesson date</label><input id="plan-date" class="pr-input" type="date" min="2020-01-01" max="2099-12-31" value="' + esc(v.lesson_on) + '">' +
      (steps ? STEPS.map(function (x, i) {
        return '<label for="plan-step-' + i + '">' + x.name + (x.optional ? " (optional)" : "") + '</label><p class="pl-hint" id="plan-hint-' + i + '">' + x.hint + "</p>" +
          '<textarea id="plan-step-' + i + '" class="pr-input" rows="' + (x.name === "Drill" ? 5 : 3) + '" maxlength="' + STEP_MAX + '" aria-describedby="plan-hint-' + i + '">' + "\n" + esc(steps[i]) + "</textarea>";
      }).join("") : '<label for="plan-text">The plan</label><p class="pl-hint" id="plan-hint">Type it or paste it in. Start a line with # for a heading, or - for a bullet.</p>' +
        '<textarea id="plan-text" class="pr-input" rows="14" maxlength="' + BODY_MAX + '" aria-describedby="plan-hint">' + "\n" + esc(v.body) + "</textarea>") +
      '<p class="portal-msg" id="plan-msg" role="status" aria-live="polite" hidden></p>' +
      '<div class="bs-row"><button type="submit" class="btn">' + (id ? "Save changes" : "Share with " + esc(st.first_name)) + '</button><button type="button" class="link-btn" id="plan-look" aria-expanded="false" aria-controls="plan-look-box">See how it looks</button></div></form>' +
      '<div id="plan-look-box" class="pl-look" hidden></div>', true);

    var form = $("#plan-form"), msg = $("#plan-msg"), look = $("#plan-look"), lookBox = $("#plan-look-box");
    function bodyText() {
      return steps ? joinSteps(STEPS.map(function (x, i) { return $("#plan-step-" + i).value.trim(); })) : $("#plan-text").value.trim();
    }
    function values() { return { title: $("#plan-title").value.trim(), body: bodyText(), lesson_on: $("#plan-date").value }; }
    function showLook() {
      var x = values();
      lookBox.innerHTML = '<article class="pl-plan"><h1>' + esc(x.title || "Untitled") + '</h1><div class="pl-text">' + (planHtml(x.body) || "<p>Nothing written yet.</p>") + "</div></article>";
    }
    form.addEventListener("input", function () { var x = values(); keepDraft(key, x.title || x.body ? x : null); if (!lookBox.hidden) showLook(); });
    look.addEventListener("click", function () {
      lookBox.hidden = !lookBox.hidden;
      look.setAttribute("aria-expanded", String(!lookBox.hidden));
      look.textContent = lookBox.hidden ? "See how it looks" : "Hide how it looks";
      if (!lookBox.hidden) showLook();
    });
    if (draft) $("#plan-reset").addEventListener("click", function () { keepDraft(key, null); route(); });

    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var x = values(), btn = form.querySelector("[type=submit]");
      function stop(text, field) { P.say(msg, text, "error"); $(field).focus(); }
      if (!x.title) { stop("Give the plan a title.", "#plan-title"); return; }
      if (!x.lesson_on || !$("#plan-date").checkValidity()) { stop("Pick the lesson date.", "#plan-date"); return; }
      var gap = steps ? STEPS.findIndex(function (st, i) { return !st.optional && !$("#plan-step-" + i).value.trim(); }) : -1;
      if (gap !== -1) { stop("Fill in the " + STEPS[gap].name + " box.", "#plan-step-" + gap); return; }
      if (!x.body) { stop("Write the plan first.", "#plan-text"); return; }
      P.say(msg, "");
      P.busy(btn, true, "Saving…");
      var r = await get(id ? sb.from("lesson_plans").update(x).eq("id", id).select("id").single()
        : sb.from("lesson_plans").insert(Object.assign({ student_id: sid }, x)).select("id").single());
      if (r.failed || !r.data) {
        P.busy(btn, false);
        P.say(msg, "Couldn’t save the plan. Check your connection and try again. Your writing is still here.", "error");
        return;
      }
      keepDraft(key, null);
      var links = await get(sb.from("student_access").select("user_id").eq("student_id", sid));
      if (no !== routeNo) return;
      flash = links.failed ? "Saved." : links.data.length ? "Saved. " + st.first_name + " can see it now."
        : "Saved. " + st.first_name + " has no login yet, so invite them on the Students page.";
      go(r.data.id);
    });
  }

  // ---------- Address ----------
  function route() {
    var parts = window.location.hash.replace(/^#/, "").split("/"), no = ++routeNo;
    if (parts[0] !== "plans") return Promise.resolve();
    if (!parts[1]) return listPage(no);
    if (isCoach && parts[1] === "new") return writePage(no, null);
    if (isCoach && parts[2] === "edit") return writePage(no, parts[1]);
    return readPage(no, parts[1]);
  }
  window.addEventListener("hashchange", route);
  if (sel) sel.addEventListener("change", function () { if (/^#plans/.test(window.location.hash)) go(""); });
  route();
})();
