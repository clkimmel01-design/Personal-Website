(async function () {
  var P = window.Portal;
  if (!P.configured) { P.notConfigured(); return; }
  var sb = P.client;

  var hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  var linkError = hash.get("error") || new URLSearchParams(window.location.search).get("error");

  var link = await P.consumeEmailLink();
  if (link.error) linkError = link.error.message || "invalid";

  var res = await sb.auth.getSession();
  var session = res.data && res.data.session;
  P.show(document.getElementById("checking"), false);

  if (linkError || !session) {
    P.show(document.getElementById("bad-link"), true);
    return;
  }

  // Remove the one-time tokens from the address bar.
  history.replaceState(null, "", window.location.pathname);

  document.getElementById("who").textContent = session.user.email;
  var form = document.getElementById("pw-form");
  P.show(form, true);

  document.getElementById("show-pw").addEventListener("change", function () {
    var t = this.checked ? "text" : "password";
    document.getElementById("pw1").type = t;
    document.getElementById("pw2").type = t;
  });

  form.addEventListener("submit", async function (e) {
    e.preventDefault();
    var msg = document.getElementById("pw-msg");
    var pw1 = document.getElementById("pw1").value;
    var pw2 = document.getElementById("pw2").value;
    var problem = P.checkPassword(pw1, pw2);
    if (problem) { P.say(msg, problem, "error"); return; }

    var btn = document.getElementById("pw-btn");
    P.busy(btn, true, "Saving…");
    var r = await sb.auth.updateUser({ password: pw1 });
    P.busy(btn, false);
    if (r.error) {
      var weak = /weak|pwned|leak|characters/i.test(r.error.message || "");
      P.say(msg, weak
        ? "That password is too easy to guess or has shown up in a data leak. Try a different one."
        : "Couldn't save the password. Please try again.", "error");
      return;
    }
    P.say(msg, "Password saved. Opening your dashboard…", "ok");
    window.location.replace(P.pageUrl("index.html"));
  });
})();
