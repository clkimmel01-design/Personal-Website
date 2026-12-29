// Tests for practice-engine.js. Open practice-engine.test.html to run them.
(function () {
  "use strict";
  var E = window.PracticeEngine;
  var list = document.getElementById("results"), passed = 0, failed = 0;

  function test(name, fn) {
    var li = document.createElement("li"), problem = "";
    try { fn(); passed++; } catch (e) { failed++; problem = e.message; }
    li.textContent = (problem ? "FAIL: " : "PASS: ") + name + (problem ? " (" + problem + ")" : "");
    list.appendChild(li);
  }
  function ok(value, message) { if (!value) throw new Error(message || "not true"); }
  function same(a, b, message) {
    if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((message ? message + ": " : "") + "got " + JSON.stringify(a) + ", expected " + JSON.stringify(b));
  }
  function build(changes) {
    return E.buildSession(Object.assign({ goal: "ball_striking", part: "contact", minutes: 60, place: "range", trackman: false, level: "beginner" }, changes));
  }
  function minutesOf(s, type) { return s.blocks.filter(function (b) { return b.type === type; }).reduce(function (n, b) { return n + b.minutes; }, 0); }
  function drill(id) {
    var found = null;
    E.GOALS.forEach(function (g) { g.parts.forEach(function (p) { E.LIBRARY[g.id][p.id].forEach(function (d) { if (d.id === id) found = d; }); }); });
    return found;
  }
  // Calls fn(input) for every combination of choices.
  function everyInput(fn) {
    E.GOALS.forEach(function (g) { g.parts.forEach(function (p) { E.PLACES.forEach(function (pl) { E.MINUTES.forEach(function (m) {
      E.LEVELS.forEach(function (l) { [true, false].forEach(function (tm) { [0, 1, 2, 3].forEach(function (turn) {
        fn({ goal: g.id, part: p.id, place: pl.id, minutes: m, level: l.id, trackman: tm, turn: turn });
      }); }); });
    }); }); }); });
  }

  test("There are 4 goals with the right parts, and Mechanics isn't one", function () {
    same(E.GOALS.map(function (g) { return [g.name].concat(g.parts.map(function (p) { return p.name; })); }), [
      ["Ball striking", "Contact", "Start line", "Curve"], ["Distance", "Speed", "Carry"],
      ["Short game", "Wedge distances", "Chipping", "Bunkers", "Putting"], ["Scoring", "Course management", "OSVEA routine", "Pressure"]]);
  });
  test("60 minutes = warm-up 10, technique 10, practice 25, test 10, note 5", function () {
    var s = build();
    same(["warmup", "technique", "practice", "test", "note"].map(function (t) { return minutesOf(s, t); }), [10, 10, 25, 10, 5]);
  });
  test("Every session has exactly one game and one test", function () {
    everyInput(function (i) {
      var s = E.buildSession(i);
      if (!s.error) ["practice", "test"].forEach(function (t) { same(s.blocks.filter(function (b) { return b.type === t; }).length, 1, t + " " + JSON.stringify(i)); });
    });
  });
  test("Weekly hours: the sessions add up to the hours chosen", function () {
    E.WEEKLY_PLAN.forEach(function (w) {
      same(w.sessions * w.minutes, w.hours * 60, w.name);
      ok(E.MINUTES.indexOf(w.minutes) !== -1, w.name);
    });
    same(E.weekPlan("3").sessions, 3); same(E.weekPlan(""), null);
  });
  test("30 minutes has no technique block", function () { same(minutesOf(build({ minutes: 30 }), "technique"), 0); });
  test("Scoring never has a technique block", function () {
    everyInput(function (i) { if (i.goal === "scoring") { var s = E.buildSession(i); if (!s.error) same(minutesOf(s, "technique"), 0); } });
  });
  test("Every session adds up to the time chosen, in the right order", function () {
    var count = 0, order = ["warmup", "technique", "practice", "test", "note"];
    everyInput(function (i) {
      var s = E.buildSession(i);
      if (s.error) return;
      count++;
      var what = JSON.stringify(i);
      same(s.blocks.reduce(function (n, b) { return n + b.minutes; }, 0), i.minutes, what);
      ok(s.blocks.every(function (b, k) { return b.minutes > 0 && b.title && b.howTo && (!k || order.indexOf(b.type) >= order.indexOf(s.blocks[k - 1].type)); }), what);
      ok(minutesOf(s, "practice") > 0 && minutesOf(s, "test") > 0 && minutesOf(s, "note") > 0, what);
      if (i.goal !== "scoring" && i.minutes > 30) ok(minutesOf(s, "technique") > 0, what);
    });
    ok(count > 0, "nothing was built");
  });
  test("Drills always match the place, the level and the TrackMan answer, with no repeats", function () {
    everyInput(function (i) {
      var s = E.buildSession(i), seen = {};
      if (s.error) return;
      s.blocks.forEach(function (b) {
        if (b.type !== "technique" && b.type !== "practice") return;
        var d = drill(b.drillId), what = b.drillId + " " + JSON.stringify(i);
        ok(d.type === b.type && d.needs.indexOf(i.place) !== -1 && d.levels.indexOf(i.level) !== -1, what);
        ok(!d.numbers || E.usesTrackman(i), what);
        ok(!seen[d.id], "repeated " + what);
        seen[d.id] = true;
      });
    });
  });
  test("Every place offered for a part works at every level and length", function () {
    E.GOALS.forEach(function (g) { g.parts.forEach(function (p) {
      var places = E.placesFor(g.id, p.id);
      ok(places.length, p.name + " has no place");
      places.forEach(function (pl) { E.MINUTES.forEach(function (m) { E.LEVELS.forEach(function (l) {
        var s = E.buildSession({ goal: g.id, part: p.id, place: pl, minutes: m, level: l.id, trackman: true });
        ok(!s.error, [p.name, pl, m, l.id, s.error].join(" "));
      }); }); });
    }); });
  });
  test("Distance without TrackMan says so and suggests Ball striking", function () {
    var s = build({ goal: "distance", part: "speed" });
    ok(/launch monitor/.test(s.error) && /Ball striking/.test(s.error));
    same(s.suggest, "ball_striking");
  });
  test("A TrackMan bay always counts as having TrackMan", function () { same(build({ place: "trackman", trackman: false }).test.key, "contact_smash"); });
  test("The test changes with the TrackMan answer", function () {
    same(build({ trackman: true }).test.key, "contact_smash");
    same(build({ trackman: false }).test.key, "contact_center");
  });
  test("A 9-hole TrackMan round is only used when there is time for it", function () {
    var long = build({ goal: "scoring", part: "course", place: "trackman", minutes: 60 });
    same(long.test.key, "course_trackman"); same(minutesOf(long, "test"), 30);
    same(build({ goal: "scoring", part: "course", place: "trackman", minutes: 30 }).test.key, "course_game");
  });
  test("Places that don't fit give a friendly message", function () { ok(/doesn't work there/.test(build({ goal: "short_game", part: "bunkers", place: "home" }).error)); });
  test("With several places, one is used, and the test stays the same so scores compare", function () {
    function at(part, goal, places, turn, tm) { return E.pickPlace({ goal: goal, part: part, minutes: 60, level: "beginner", trackman: tm || false, turn: turn }, places); }
    same([0, 1, 2].map(function (t) { return at("putting", "short_game", ["putting_green", "home"], t); }), ["putting_green", "home", "putting_green"]);
    same([0, 1].map(function (t) { return at("contact", "ball_striking", ["home", "trackman"], t); }), ["trackman", "trackman"]);
    same(at("speed", "distance", ["range", "trackman"], 0), "trackman");
    same(at("speed", "distance", ["range"], 0), ""); same(at("bunkers", "short_game", ["home"], 0), ""); same(at("putting", "short_game", [], 0), "");
  });
  test("Missing choices are named", function () { ok(E.buildSession({}).error); ok(/how long/.test(build({ minutes: 20 }).error)); });
  test("The same choices give the same session, and the next turn changes the drills", function () {
    same(build({ turn: 1 }), build({ turn: 1 }));
    ok(JSON.stringify(build({ turn: 0 }).blocks) !== JSON.stringify(build({ turn: 1 }).blocks));
  });
  test("A session can be saved as plain data and is small enough for the database", function () {
    everyInput(function (i) {
      var s = E.buildSession(i);
      if (s.error) return;
      same(JSON.parse(JSON.stringify(s)), s);
      ok(JSON.stringify(s).length < 15000);
    });
  });
  test("Every test has a unique key, and a goal setting at every level", function () {
    var keys = [];
    Object.keys(E.TESTS).forEach(function (p) { E.TESTS[p].forEach(function (t) { keys.push(t.key); }); });
    same(keys.length, keys.filter(function (k, i) { return keys.indexOf(k) === i; }).length);
    E.LEVELS.forEach(function (l) { keys.forEach(function (k) { ok(E.LEVEL_SETTINGS[l.id].goals[k] !== undefined, l.id + " " + k); }); });
  });
  test("Scores: one number from the results", function () {
    function score(key, raw) { return E.readResult(E.testByKey(key, "beginner"), raw).score; }
    same(score("putting", { ft3: "9", ft6: "5", ft10: "2" }), 16);
    same(score("wedge_spread", { y50: "6", y75: "9", y100: "13" }), 9.3);
    same(score("speed", { best: "95.2", average: "92,4" }), 92.4);
    same(score("contact_smash", { average: "1.38" }), 1.38);
    same(score("course_game", { score: "-2" }), -2);
    same(score("contact_center", { hits: "0" }), 0);
  });
  test("Bad entries are refused", function () {
    function error(key, raw) { return E.readResult(E.testByKey(key, "beginner"), raw).error; }
    ok(error("contact_center", {})); ok(error("contact_center", { hits: "11" })); ok(error("contact_center", { hits: "4.5" }));
    ok(error("contact_center", { hits: "abc" })); ok(error("putting", { ft3: "9", ft6: "5" }));
    ok(error("speed", { best: "90", average: "95" }));
  });
  test("Scores read well", function () {
    same(E.scoreText(E.testByKey("course_game", "beginner"), 3), "3 over par");
    same(E.scoreText(E.testByKey("course_game", "beginner"), 0), "Even par");
    same(E.scoreText(E.testByKey("contact_center", "beginner"), 7), "7 out of 10");
    same(E.scoreText(E.testByKey("contact_smash", "beginner"), "1.4"), "1.40 smash factor");
  });

  document.getElementById("summary").textContent = failed ? failed + " of " + (passed + failed) + " tests failed." : "All " + passed + " tests passed.";
  document.title = (failed ? "FAIL " : "PASS ") + document.title;
})();
