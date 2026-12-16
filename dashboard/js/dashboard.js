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
  $("user-name").textContent = state.profile.full_name || state.profile.email;
  P.show($("portal-user"), true);
  P.show($("portal-main"), true);
  $("signout-btn").addEventListener("click", function () { sb.auth.signOut(); });

  // ---- Who are we looking at? (parents with more than one child can switch) ----
  function renderCurrent() {
    var first = state.current ? state.current.first_name : (state.profile.full_name || "").split(" ")[0];
    $("hello").textContent = first ? "Welcome, " + first : "Welcome";
    if (isCoach) {
      $("hello-lead").textContent = "Coach view. Open Students to see everyone with portal access.";
    } else if (!state.current) {
      $("hello-lead").textContent = "Your account isn't linked to a student yet. Caleb will set that up.";
    }
  }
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
      renderCurrent();
    });
    P.show($("student-pick"), true);
  }
  renderCurrent();

  // ---- Tabs (address bar #hash keeps the place on reload) ----
  document.querySelectorAll("[data-coach]").forEach(function (el) { el.hidden = !isCoach; });
  var tabs = ["home", "strokes", "mental", "learning", "game", "profile"].concat(isCoach ? ["students"] : []);

  function openTab() {
    var name = window.location.hash.replace("#", "") || "home";
    if (tabs.indexOf(name) === -1) name = "home";
    document.querySelectorAll(".dash-panel").forEach(function (p) { p.hidden = p.dataset.panel !== name; });
    document.querySelectorAll(".dash-nav a").forEach(function (a) {
      if (a.dataset.tab === name) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
    if (name === "students") loadStudents();
    window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", openTab);
  openTab();

  // ---- Coach: student list ----
  var studentsLoaded = false;
  async function loadStudents() {
    if (studentsLoaded) return;
    studentsLoaded = true;
    var res = await Promise.all([
      sb.from("students").select("id, first_name, last_name, birth_year").order("first_name"),
      sb.from("student_access").select("student_id, user_id, relation"),
      sb.from("profiles").select("id, email")
    ]);
    var students = res[0].data || [];
    var access = res[1].data || [];
    var emails = {};
    (res[2].data || []).forEach(function (p) { emails[p.id] = p.email; });

    var tbody = $("students-table").querySelector("tbody");
    tbody.textContent = "";
    students.forEach(function (s) {
      var tr = document.createElement("tr");
      var links = access.filter(function (a) { return a.student_id === s.id; })
        .map(function (a) { return (emails[a.user_id] || "?") + " (" + a.relation + ")"; });
      [s.first_name + (s.last_name ? " " + s.last_name : ""), s.birth_year || "", links.join(", ")]
        .forEach(function (v) { var td = document.createElement("td"); td.textContent = v; tr.appendChild(td); });
      tbody.appendChild(tr);
    });
    P.show($("students-empty"), students.length === 0);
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
    $("user-name").textContent = name || state.profile.email;
    renderCurrent();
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
