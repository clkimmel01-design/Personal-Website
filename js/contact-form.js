// Contact form on the Home page. Netlify Forms stores each message and can
// email it to Caleb. Sends in the background so the visitor stays on the page.
(function () {
  var form = document.querySelector("form.contact-form");
  if (!form) return;
  var msg = form.querySelector(".form-msg");
  var btn = form.querySelector("button[type=submit]");

  function show(text, ok) {
    msg.textContent = text;
    msg.className = "form-msg " + (ok ? "ok" : "err");
    msg.hidden = false;
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    btn.disabled = true;
    btn.textContent = "Sending...";
    var body = new URLSearchParams(new FormData(form)).toString();
    fetch("/", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body
    }).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      form.reset();
      show("Thanks! Your message was sent. I'll be in touch.", true);
    }).catch(function () {
      show("Sorry, that didn't send. Please call or email instead.", false);
    }).then(function () {
      btn.disabled = false;
      btn.textContent = "Send message";
    });
  });
})();
