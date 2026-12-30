// Shared helpers for the student portal pages.
(function () {
  "use strict";

  var cfg = window.PORTAL_CONFIG || {};
  var configured = Boolean(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && window.supabase);

  var client = configured
    ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
      })
    : null;

  var MIN_PASSWORD = 10;

  function show(el, on) { if (el) el.hidden = !on; }

  // Netlify keeps an old copy of the site for every pull request. They look like the real portal
  // and use the same sign-ins, but miss newer pages and can't send invites. So say so at the top.
  function testCopyBar() {
    if (!/\.netlify\.app$/.test(window.location.hostname)) return;
    var bar = document.createElement("p"), link = document.createElement("a");
    bar.className = "test-copy";
    bar.textContent = "This is a test copy. Some things are missing or won't work. ";
    link.href = "https://calebkimmel.com/dashboard/";
    link.textContent = "Open the real portal";
    bar.appendChild(link);
    document.body.insertBefore(bar, document.body.firstChild);
  }
  testCopyBar();

  // Small status line under a form. Always plain text, never HTML.
  function say(el, text, kind) {
    if (!el) return;
    el.textContent = text || "";
    el.className = "portal-msg" + (kind ? " is-" + kind : "");
    el.hidden = !text;
  }

  function busy(btn, on, label) {
    if (!btn) return;
    if (on) { btn.dataset.label = btn.textContent; btn.textContent = label || "Please wait…"; }
    else if (btn.dataset.label) { btn.textContent = btn.dataset.label; }
    btn.disabled = on;
  }

  function pageUrl(name) {
    return new URL(name, window.location.href).href;
  }

  // Shown on every portal page until config.js is filled in.
  function notConfigured() {
    var box = document.getElementById("portal-setup");
    var main = document.getElementById("portal-main");
    show(box, true);
    show(main, false);
  }

  function checkPassword(pw, again) {
    if (!pw || pw.length < MIN_PASSWORD) return "Use at least " + MIN_PASSWORD + " characters.";
    if (again !== undefined && pw !== again) return "The two passwords don't match.";
    return "";
  }

  // Sign out after a stretch with no clicks, keys or scrolling.
  function idleSignOut() {
    var mins = Number(cfg.IDLE_SIGN_OUT_MINUTES) || 0;
    if (!client || mins <= 0) return;
    var timer;
    function reset() {
      clearTimeout(timer);
      timer = setTimeout(function () {
        client.auth.signOut().finally(function () {
          window.location.replace(pageUrl("login.html?timeout=1"));
        });
      }, mins * 60 * 1000);
    }
    ["click", "keydown", "scroll", "touchstart"].forEach(function (ev) {
      window.addEventListener(ev, reset, { passive: true });
    });
    reset();
  }

  // Email links (invite, reset, sign-in link) arrive as ?token_hash=...&type=...
  // The page checks the token itself, so email scanners that open links can't use it up.
  async function consumeEmailLink() {
    if (!client) return { used: false };
    var params = new URLSearchParams(window.location.search);
    var tokenHash = params.get("token_hash");
    var type = params.get("type");
    if (!tokenHash || !type) return { used: false };
    var res = await client.auth.verifyOtp({ token_hash: tokenHash, type: type });
    history.replaceState(null, "", window.location.pathname + window.location.hash);
    return { used: true, error: res.error || null };
  }

  async function requireSession() {
    if (!client) return null;
    await consumeEmailLink();
    var res = await client.auth.getSession();
    var session = res && res.data && res.data.session;
    if (!session) {
      window.location.replace(pageUrl("login.html"));
      return null;
    }
    client.auth.onAuthStateChange(function (event) {
      if (event === "SIGNED_OUT") window.location.replace(pageUrl("login.html"));
    });
    idleSignOut();
    return session;
  }

  window.Portal = {
    client: client,
    configured: configured,
    MIN_PASSWORD: MIN_PASSWORD,
    say: say,
    busy: busy,
    show: show,
    pageUrl: pageUrl,
    notConfigured: notConfigured,
    checkPassword: checkPassword,
    consumeEmailLink: consumeEmailLink,
    requireSession: requireSession
  };
})();
