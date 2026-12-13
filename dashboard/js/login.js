(function () {
  var P = window.Portal;
  if (!P.configured) { P.notConfigured(); return; }
  var sb = P.client;

  var form = document.getElementById("login-form");
  var emailEl = document.getElementById("email");
  var pwEl = document.getElementById("password");
  var msg = document.getElementById("login-msg");
  var note = document.getElementById("login-note");

  var params = new URLSearchParams(window.location.search);
  if (params.get("timeout")) P.say(note, "You were signed out after a while with no activity.", "info");
  if (params.get("reset")) P.say(note, "Password saved. Sign in with your new password.", "ok");

  // Already signed in? Go straight to the dashboard.
  sb.auth.getSession().then(function (r) {
    if (r.data && r.data.session) window.location.replace(P.pageUrl("index.html"));
  });

  function email() { return emailEl.value.trim().toLowerCase(); }

  form.addEventListener("submit", async function (e) {
    e.preventDefault();
    if (!email() || !pwEl.value) { P.say(msg, "Enter your email and password.", "error"); return; }
    var btn = document.getElementById("login-btn");
    P.busy(btn, true, "Signing in…");
    var res = await sb.auth.signInWithPassword({ email: email(), password: pwEl.value });
    P.busy(btn, false);
    if (res.error) {
      // Same message whether the email exists or not.
      var unconfirmed = /confirm/i.test(res.error.message || "");
      P.say(msg, unconfirmed
        ? "Please confirm your email first. Check your inbox for the link."
        : "That email and password didn't match. Try again or reset your password.", "error");
      return;
    }
    window.location.replace(P.pageUrl("index.html"));
  });

  document.getElementById("magic-btn").addEventListener("click", async function () {
    if (!email()) { P.say(msg, "Enter your email first, then tap the link option.", "error"); emailEl.focus(); return; }
    P.busy(this, true, "Sending…");
    // shouldCreateUser:false means this can never create a new account.
    await sb.auth.signInWithOtp({ email: email(), options: { shouldCreateUser: false, emailRedirectTo: P.pageUrl("index.html") } });
    P.busy(this, false);
    P.say(msg, "If that email has an account, a sign-in link is on its way. It works once and expires soon.", "ok");
  });

  document.getElementById("forgot-btn").addEventListener("click", async function () {
    if (!email()) { P.say(msg, "Enter your email first, then tap Forgot password.", "error"); emailEl.focus(); return; }
    P.busy(this, true, "Sending…");
    await sb.auth.resetPasswordForEmail(email(), { redirectTo: P.pageUrl("set-password.html") });
    P.busy(this, false);
    P.say(msg, "If that email has an account, a reset link is on its way. Check your inbox.", "ok");
  });
})();
