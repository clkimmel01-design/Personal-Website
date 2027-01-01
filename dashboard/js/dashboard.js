// Student dashboard: sign-in check, tabs, profile and coach list.
(async function () {
  "use strict";
  var P = window.Portal;
  if (!P.configured) { P.notConfigured(); return; }
  var sb = P.client;

  var session = await P.requireSession();
  if (!session) return;
  var user = session.user;

  var state = { profile: null, students: [], current: null };

  function $(id) { return document.getElementById(id); }

  // ---- Load data (row-level security decides what comes back) ----
  var prof = await sb.from("profiles").select("id, email, full_name, role").eq("id", user.id).maybeSingle();
  state.profile = prof.data || { id: user.id, email: user.email, full_name: "", role: "student" };
  var isCoach = state.profile.role === "coach";

  if (!isCoach) {
    var st = await sb.from("students").select("id, first_name, last_name, birth_year, home_course").order("first_name");
    state.students = st.data || [];
    state.current = state.students[0] || null;
  }

  // ---- Header ----
  // The person's name, never their email: the name they saved on Profile, or the golfer's name on their own login.
  // A parent who hasn't saved a name yet is asked for it.
  var own = null;
  if (!isCoach && !state.profile.full_name) {
    var acc = await sb.from("student_access").select("student_id, relation").eq("user_id", user.id).eq("relation", "self");
    own = state.students.find(function (s) { return (acc.data || []).some(function (a) { return a.student_id === s.id; }); });
  }
  function showName() {
    $("user-name").textContent = state.profile.full_name || (own ? own.first_name + (own.last_name ? " " + own.last_name : "") : "Add your name");
  }
  showName();
  P.show($("portal-user"), true);
  P.show($("portal-main"), true);
  ["signout-btn", "signout-here"].forEach(function (id) { $(id).addEventListener("click", function () { sb.auth.signOut(); }); });

  // ---- Who are we looking at? (parents with more than one child can switch) ----
  if (state.students.length > 1) {
    var sel = $("student-select");
    state.students.forEach(function (s) {
      var o = document.createElement("option");
      o.value = s.id;
      o.textContent = s.first_name + (s.last_name ? " " + s.last_name : "");
      sel.appendChild(o);
    });
    sel.addEventListener("change", function () {
      state.current = state.students.find(function (s) { return s.id === sel.value; }) || null;
    });
    P.show($("student-pick"), true);
  }

  // ---- Tabs (address bar #hash keeps the place on reload) ----
  document.querySelectorAll("[data-coach]").forEach(function (el) { el.hidden = !isCoach; });
  document.querySelectorAll("[data-golfer]").forEach(function (el) { el.hidden = isCoach; });
  var tabs = ["home", "work", "mental", "tracking", "plans", "tasks", "practice", "process", "learning", "mindset", "game", "ball-striking", "putting", "speed", "operation-par", "stats", "profile"].concat(isCoach ? ["students"] : []);

  // The menu link each page sits under. Pages not listed here have their own link.
  var PARENT = {
    practice: "work", plans: "work", tasks: isCoach ? "students" : "work",
    process: "mental", learning: "mental", mindset: "mental", game: "mental",
    "ball-striking": "tracking", putting: "tracking", speed: "tracking", "operation-par": "tracking", stats: "tracking"
  };

  function openTab() {
    var path = window.location.hash.replace("#", "").split("/");
    var name = path[0] || "home";
    if (tabs.indexOf(name) === -1) name = "home";
    document.querySelectorAll(".dash-panel").forEach(function (p) { p.hidden = p.dataset.panel !== name; });
    var lit = PARENT[name] || name;
    document.querySelectorAll(".dash-nav a[data-tab]").forEach(function (a) {
      if (a.dataset.tab === lit) a.setAttribute("aria-current", lit === name ? "page" : "true");
      else a.removeAttribute("aria-current");
    });
    // The way back to the category. Deeper pages (#learning/options) have their own back links.
    var up = $("dash-up");
    if (lit !== name) {
      up.href = "#" + lit;
      up.textContent = document.querySelector('.dash-nav a[data-tab="' + lit + '"]').textContent;
    }
    P.show(up, lit !== name && !path[1]);
    if (name === "students") loadStudents();
    window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", openTab);
  openTab();

  // ---- Coach: student list + add student ----
  var studentsLoaded = false;
  var allStudents = [];

  function td(tr, text) { var c = document.createElement("td"); c.textContent = text; tr.appendChild(c); return c; }
  function fullName(first, last) { return first + (last ? " " + last : ""); }

  async function loadStudents(force) {
    if (studentsLoaded && !force) return;
    studentsLoaded = true;
    var res = await Promise.all([
      sb.from("students").select("id, first_name, last_name, phone").order("first_name"),
      sb.from("student_access").select("student_id, user_id, relation"),
      sb.from("profiles").select("id, email"),
      sb.rpc("pending_invites")
    ]);
    allStudents = res[0].data || [];
    var access = res[1].data || [];
    var pending = res[3].data || [];
    var emails = {};
    (res[2].data || []).forEach(function (p) { emails[p.id] = p.email; });

    var tbody = $("students-table").querySelector("tbody");
    tbody.textContent = "";
    allStudents.forEach(function (s) {
      var tr = document.createElement("tr");
      var links = access.filter(function (a) { return a.student_id === s.id; })
        .map(function (a) { return (emails[a.user_id] || "?") + (a.relation === "parent" ? " (parent)" : ""); });
      var open = document.createElement("a");   // their practice sessions
      open.href = "#practice/golfer/" + s.id;
      open.textContent = fullName(s.first_name, s.last_name);
      td(tr, "").appendChild(open);
      td(tr, s.phone || "");
      td(tr, links.join(", "));
      tbody.appendChild(tr);
    });
    P.show($("students-empty"), allStudents.length === 0);

    var pbody = $("pending-table").querySelector("tbody");
    pbody.textContent = "";
    pending.forEach(function (inv) {
      var tr = document.createElement("tr");
      td(tr, inv.email);
      td(tr, fullName(inv.student_first_name, inv.student_last_name) + (inv.relation === "parent" ? " (parent login)" : ""));
      td(tr, new Date(inv.invited_at).toLocaleDateString());
      var c = td(tr, "");
      var b = document.createElement("button");
      b.type = "button"; b.className = "link-btn"; b.textContent = "Resend";
      b.addEventListener("click", function () {
        sendInvite({ email: inv.email, relation: inv.relation, first_name: inv.student_first_name,
          last_name: inv.student_last_name, existing_student_id: inv.existing_student_id }, b);
      });
      c.appendChild(b);
      pbody.appendChild(tr);
    });
    P.show($("pending-empty"), pending.length === 0);

    // Student picker in the form
    var sel = $("inv-student");
    var keep = sel.value;
    sel.length = 1;
    allStudents.forEach(function (s) {
      var o = document.createElement("option");
      o.value = s.id; o.textContent = "Add a login to: " + fullName(s.first_name, s.last_name);
      sel.appendChild(o);
    });
    sel.value = keep;
  }

  async function sendInvite(payload, btn) {
    var msg = $("inv-msg");
    P.busy(btn, true, "Sending\u2026");
    var r = await sb.functions.invoke("invite-student", { body: payload });
    P.busy(btn, false);
    var data = r.data || {};
    if (r.error) {
      var detail = "";
      try { detail = (await r.error.context.json()).error; } catch (e) { /* ignore */ }
      P.say(msg, detail || "Couldn't send the invite. Please try again.", "error");
      return false;
    }
    P.say(msg, data.message || "Invite sent.", "ok");
    loadStudents(true);
    return true;
  }

  if (isCoach) {
    var form = $("invite-form");
    function syncForm() {
      var existing = $("inv-student").value;
      var parent = form.querySelector("input[name=inv-relation]:checked").value === "parent";
      P.show($("inv-new-fields"), !existing);
      $("inv-email-label").textContent = parent ? "Parent's email" : "Student's email";
    }
    $("inv-student").addEventListener("change", syncForm);
    form.querySelectorAll("input[name=inv-relation]").forEach(function (r) { r.addEventListener("change", syncForm); });
    syncForm();

    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var existing = $("inv-student").value;
      var payload = {
        email: $("inv-email").value.trim(),
        relation: form.querySelector("input[name=inv-relation]:checked").value,
        first_name: $("inv-first").value.trim(),
        last_name: $("inv-last").value.trim(),
        phone: $("inv-phone").value.trim(),
        existing_student_id: existing || null
      };
      if (!existing && !payload.first_name) { P.say($("inv-msg"), "Add the student's first name.", "error"); return; }
      if (!payload.email) { P.say($("inv-msg"), "Add an email address.", "error"); return; }
      var ok = await sendInvite(payload, $("inv-btn"));
      if (ok) { ["inv-first", "inv-last", "inv-phone", "inv-email"].forEach(function (id) { $(id).value = ""; }); $("inv-student").value = ""; syncForm(); }
    });
  }

  // ---- Profile ----
  $("full-name").value = state.profile.full_name || "";
  $("profile-email").textContent = state.profile.email || user.email;

  $("name-form").addEventListener("submit", async function (e) {
    e.preventDefault();
    var name = $("full-name").value.trim().slice(0, 80);
    var r = await sb.from("profiles").update({ full_name: name }).eq("id", user.id);
    if (r.error) { P.say($("name-msg"), "Couldn't save. Please try again.", "error"); return; }
    state.profile.full_name = name;
    showName();
      P.say($("name-msg"), "Saved.", "ok");
  });

  $("pw-form").addEventListener("submit", async function (e) {
    e.preventDefault();
    var problem = P.checkPassword($("new-pw").value, $("new-pw2").value);
    if (problem) { P.say($("pw-msg"), problem, "error"); return; }
    var r = await sb.auth.updateUser({ password: $("new-pw").value });
    if (r.error) {
      var reauth = /reauth|recent/i.test(r.error.message || "");
      P.say($("pw-msg"), reauth
        ? "For safety, sign out and back in, then change your password."
        : "Couldn't change the password. It may be too easy to guess. Try another.", "error");
      return;
    }
    $("new-pw").value = ""; $("new-pw2").value = "";
    P.say($("pw-msg"), "Password changed.", "ok");
  });

  $("signout-all").addEventListener("click", function () {
    sb.auth.signOut({ scope: "global" });
  });

  $("delete-form").addEventListener("submit", async function (e) {
    e.preventDefault();
    if ($("delete-confirm").value.trim() !== "DELETE") {
      P.say($("delete-msg"), "Type DELETE in capital letters to confirm.", "error");
      return;
    }
    if (isCoach) {
      P.say($("delete-msg"), "The coach account can't be deleted from here.", "error");
      return;
    }
    var r = await sb.rpc("delete_my_account");
    if (r.error) { P.say($("delete-msg"), "Couldn't delete the account. Please contact Caleb.", "error"); return; }
    await sb.auth.signOut({ scope: "local" });
    window.location.replace(P.pageUrl("../index.html"));
  });
})();
