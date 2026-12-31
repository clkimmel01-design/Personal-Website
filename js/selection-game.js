/* The Selection Game: the page (screens, hole drawing, ball flight).
   Rules live in selection-game-engine.js. */
(function () {
  'use strict';
  var E = window.SelectionEngine;
  var app = document.getElementById('sg-app');
  var HOLES = 9;
  var NS = 'http://www.w3.org/2000/svg';
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var state = null;

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function scoreText(n) { return n === 0 ? 'E' : (n > 0 ? '+' + n : String(n)); }

  // ---------- Start screen ----------
  function startScreen() {
    app.innerHTML =
      '<section class="sg-start sg-panel">' +
        '<p class="sg-kicker">An OSVEA training game</p>' +
        '<h1 class="sg-title">The Selection Game</h1>' +
        '<p class="sg-lead">Every shot starts with a good decision. Read the shot like a tour player, then pick your target, club, and aim.</p>' +
        osveaRow(null) +
        '<ol class="sg-how">' +
          '<li><strong>Observe.</strong> Read the yardage, wind, slope, lie, and pin.</li>' +
          '<li><strong>Select.</strong> Choose where the ball should finish, the club, and where to aim.</li>' +
          '<li><strong>Watch the shot.</strong> Birdie, par, bogey, or double, then hear the Coach’s call.</li>' +
        '</ol>' +
        '<p class="sg-small">9 holes. Everyone plays the same bag. Scoring: birdie inside 8 feet, par on the green, bogey for a miss, double if short-sided or wet.</p>' +
        '<button class="sg-btn sg-btn-go" id="sg-start" type="button">Tee it up</button>' +
        '<p class="sg-small sg-start-note" id="sg-start-note"></p>' +
      '</section>';
    document.getElementById('sg-start').addEventListener('click', newRound);
    startNote();
  }

  function osveaRow(active) {
    var steps = [['O', 'Observe'], ['S', 'Select'], ['V', 'Visualize'], ['E', 'Execute'], ['A', 'Accept']];
    return '<div class="sg-osvea" aria-label="OSVEA steps">' + steps.map(function (s) {
      var cls = s[0] === 'O' || s[0] === 'S' ? 'on' : 'off';
      if (active && s[1] === active) cls += ' now';
      return '<span class="' + cls + '" title="' + s[1] + (cls.indexOf('off') === 0 ? ' (coming later)' : '') + '"><b>' + s[0] + '</b>' + s[1] + '</span>';
    }).join('') + '</div>';
  }

  // ---------- Round flow ----------
  function newRound() {
    state = { hole: 0, card: [], score: 0, obsRight: 0, obsTotal: 0 };
    nextHole();
  }

  function nextHole() {
    state.hole += 1;
    var h = E.makeHole();
    state.h = h;
    state.qs = E.questionsFor(h);
    state.qi = 0;
    state.answers = {};
    state.selectRight = true;
    state.holeObs = 0;
    state.target = null;
    renderHole();
  }

  function renderHole() {
    var h = state.h;
    app.innerHTML =
      '<div class="sg-hud">' +
        '<span class="sg-hud-title">The Selection Game</span>' +
        '<span><small>Hole</small><b>' + state.hole + '/' + HOLES + '</b></span>' +
        '<span><small>Score</small><b id="sg-score">' + scoreText(state.score) + '</b></span>' +
        '<span><small>Observe</small><b id="sg-obs">' + state.obsRight + '/' + state.obsTotal + '</b></span>' +
      '</div>' +
      '<div class="sg-grid">' +
        '<div class="sg-left">' +
          '<div class="sg-view sg-panel"><div class="sg-green-name">' + esc(h.green.name) + ' &middot; ' + esc(h.pin.label) + ' pin</div><div id="sg-svg"></div></div>' +
          infoPanel(h) +
        '</div>' +
        '<div class="sg-right">' +
          '<section class="sg-q sg-panel" id="sg-q"></section>' +
          bagPanel() +
        '</div>' +
      '</div>';
    drawHole();
    renderQuestion();
  }

  function infoPanel(h) {
    var w = h.wind, lie = E.LIES[h.lie];
    var arrowRot = { into: 180, down: 0, lr: 90, rl: -90, calm: 0 }[w.dir];
    var elev = h.elev === 0 ? 'Flat' : Math.abs(h.elev) + ' yds ' + (h.elev > 0 ? 'uphill' : 'downhill');
    var elevIcon = h.elev === 0 ? '↔' : (h.elev > 0 ? '▲' : '▼');
    return '<div class="sg-info">' +
      chip('To the pin', '<b class="sg-big">' + h.dist + '</b> yds') +
      chip('Green', 'Front ' + h.front + ' &middot; Back ' + h.back) +
      chip('Lie', '<span class="sg-lie sg-lie-' + h.lie + '">' + esc(lie.name) + '</span>') +
      chip('Wind', w.dir === 'calm' ? 'Calm' :
        '<span class="sg-arrow" style="transform:rotate(' + arrowRot + 'deg)" aria-hidden="true">↑</span> ' + w.mph + ' mph <small>' + esc(E.WIND_NAMES[w.dir]) + '</small>') +
      chip('Elevation', '<span aria-hidden="true">' + elevIcon + '</span> ' + elev) +
    '</div>';
  }
  function chip(label, value) {
    return '<div class="sg-chip"><small>' + label + '</small><span>' + value + '</span></div>';
  }

  function bagPanel() {
    var open = !(window.matchMedia && window.matchMedia('(max-width: 860px)').matches);
    return '<details class="sg-bag sg-panel"' + (open ? ' open' : '') + '><summary>Your bag</summary>' +
      '<table><thead><tr><th>Club</th><th>Full</th><th>3/4 swing</th></tr></thead><tbody>' +
      E.BAG.map(function (c) {
        return '<tr><td>' + esc(c.name) + '</td><td>' + c.full + '</td><td>' + (c.full - E.THREE_QUARTER_LOSS) + '</td></tr>';
      }).join('') +
      '</tbody></table>' +
      '<p class="sg-small">Carry yards. Full swings roll the least, three-quarter swings spin less and roll the most.</p></details>';
  }

  // ---------- Questions ----------
  function renderQuestion() {
    var q = state.qs[state.qi];
    var box = document.getElementById('sg-q');
    var letters = ['A', 'B', 'C'];
    box.innerHTML =
      osveaRow(q.phase) +
      '<p class="sg-step">' + q.phase + ' &middot; question ' + (state.qi + 1) + ' of ' + state.qs.length + '</p>' +
      '<h2 class="sg-prompt">' + esc(q.prompt) + '</h2>' +
      (q.hint ? '<div class="sg-hint"><p class="sg-hint-title">Coach\u2019s hint</p><p>' + esc(q.hint.intro) + '</p><ul>' +
        q.hint.lines.map(function (l) { return '<li><span class="sg-dot sg-dot-' + l[0] + '" aria-hidden="true"></span>' + esc(l[1]) + '</li>'; }).join('') +
        '</ul></div>' : '') +
      '<div class="sg-choices">' + q.choices.map(function (c, i) {
        return '<button type="button" class="sg-choice" data-i="' + i + '"><span class="sg-key">' + letters[i] + '</span><span>' + esc(c.label) + '</span></button>';
      }).join('') + '</div>' +
      '<div class="sg-feedback" id="sg-fb"></div>';
    Array.prototype.forEach.call(box.querySelectorAll('.sg-choice'), function (b) {
      b.addEventListener('click', function () { answer(+b.getAttribute('data-i')); });
    });
    var first = box.querySelector('.sg-choice');
    if (first && state.qi > 0) first.focus({ preventScroll: true });
  }

  function answer(i) {
    var q = state.qs[state.qi];
    if (q.done) return;
    q.done = true;
    var c = q.choices[i];
    var box = document.getElementById('sg-q');
    Array.prototype.forEach.call(box.querySelectorAll('.sg-choice'), function (b, j) {
      b.disabled = true;
      if (q.choices[j].correct) b.classList.add('right');
      else if (j === i) b.classList.add('wrong');
    });
    if (q.phase === 'Observe') {
      state.obsTotal += 1; state.holeObs += 1;
      if (c.correct) state.obsRight += 1;
      document.getElementById('sg-obs').textContent = state.obsRight + '/' + state.obsTotal;
    } else {
      if (!c.correct) state.selectRight = false;
      state.answers[q.kind] = c.data;
      if (q.kind === 'target') { state.target = q.choices.filter(function (x) { return x.correct; })[0].data; drawHole(); }
      if (q.kind === 'aim') drawHole();
    }
    var last = state.qi === state.qs.length - 1;
    var fb = document.getElementById('sg-fb');
    fb.innerHTML =
      '<p class="sg-verdict ' + (c.correct ? 'ok' : 'no') + '">' + (c.correct ? 'Correct!' : 'Not quite.') + '</p>' +
      (!c.correct && c.note ? '<p>' + esc(c.note) + '</p>' : '') +
      '<p>' + esc(q.explain) + '</p>' +
      '<button type="button" class="sg-btn" id="sg-next">' + (last ? 'Hit the shot' : 'Next question') + '</button>';
    var next = document.getElementById('sg-next');
    next.addEventListener('click', function () {
      if (last) hitShot();
      else { state.qi += 1; renderQuestion(); }
    });
    next.focus({ preventScroll: true });
  }

  // ---------- The shot ----------
  function hitShot() {
    var h = state.h;
    var res = E.scoreHole(h, state.answers, state.selectRight);
    state.res = res;
    var info = E.RESULTS[res.result];
    state.score += info.score;
    state.card.push({ hole: state.hole, green: h.green.name, pin: h.pin.label, result: res.result });
    var box = document.getElementById('sg-q');
    box.innerHTML = '<p class="sg-step">Ball in the air…</p>';
    drawHole(function () { showResult(res, info); });
  }

  function showResult(res, info) {
    var h = state.h;
    document.getElementById('sg-score').textContent = scoreText(state.score);
    var last = state.hole >= HOLES;
    var box = document.getElementById('sg-q');
    box.innerHTML =
      '<div class="sg-result sg-res-' + res.result + '">' + info.name + (res.result === 'birdie' ? '!' : '') + '</div>' +
      '<p class="sg-why">' + esc(res.why) + '</p>' +
      '<h3 class="sg-call-title">Coach’s call</h3>' +
      '<ul class="sg-call">' + E.coachsCall(h).map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>' +
      '<button type="button" class="sg-btn sg-btn-go" id="sg-next">' + (last ? 'See your scorecard' : 'Next hole') + '</button>';
    var next = document.getElementById('sg-next');
    next.addEventListener('click', function () { if (last) scorecard(); else nextHole(); });
    next.focus({ preventScroll: true });
  }

  function scorecard() {
    var pct = state.obsTotal ? Math.round(state.obsRight / state.obsTotal * 100) : 0;
    var counts = { birdie: 0, par: 0, bogey: 0, double: 0 };
    state.card.forEach(function (r) { counts[r.result] += 1; });
    app.innerHTML =
      '<section class="sg-panel sg-card">' +
        '<p class="sg-kicker">Round complete</p>' +
        '<h1 class="sg-title">' + scoreText(state.score) + '</h1>' +
        '<p class="sg-lead">You read ' + state.obsRight + ' of ' + state.obsTotal + ' Observe questions right (' + pct + '%).</p>' +
        '<div class="sg-counts">' + ['birdie', 'par', 'bogey', 'double'].map(function (k) {
          return '<span class="sg-res-' + k + '"><b>' + counts[k] + '</b>' + E.RESULTS[k].name + (counts[k] === 1 ? '' : 's') + '</span>';
        }).join('') + '</div>' +
        '<div class="scroll"><table class="sg-scorecard"><thead><tr><th>Hole</th><th>Green</th><th>Pin</th><th>Result</th></tr></thead><tbody>' +
        state.card.map(function (r) {
          return '<tr><td>' + r.hole + '</td><td>' + esc(r.green) + '</td><td>' + esc(r.pin) + '</td><td><span class="sg-tag sg-res-' + r.result + '">' + E.RESULTS[r.result].name + '</span></td></tr>';
        }).join('') + '</tbody></table></div>' +
        '<div class="sg-save" id="sg-save" aria-live="polite"></div>' +
        '<button class="sg-btn sg-btn-go" id="sg-again" type="button">Play again</button>' +
      '</section>';
    document.getElementById('sg-again').addEventListener('click', newRound);
    saveRound();
    window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
  }

  // ---------- Save to the student portal ----------
  var S = window.SelectionSave;
  var LOGIN = 'dashboard/login.html', PORTAL = 'dashboard/index.html#game';

  function saveRound() {
    var box = document.getElementById('sg-save');
    if (!box) return;
    if (!S || !S.available) { box.innerHTML = ''; return; }
    box.innerHTML = '<p class="sg-small">Checking your student portal…</p>';
    var round = { card: state.card.slice(), score: state.score, obsRight: state.obsRight, obsTotal: state.obsTotal };
    S.status().then(function (st) {
      if (!st.signedIn) {
        box.innerHTML = '<p>Caleb’s students: <a href="' + LOGIN + '">sign in</a> before your next round to save your scores to your portal.</p>';
      } else if (st.coach) {
        round.coachUserId = st.userId;
        doSave(box, round, st.students[0]);
      } else if (!st.students.length) {
        box.innerHTML = '<p class="sg-small">Your account isn’t linked to a student yet, so this round isn’t saved.</p>';
      } else if (st.students.length === 1) {
        doSave(box, round, st.students[0]);
      } else {
        box.innerHTML = '<p>Save this round for:</p><div class="sg-save-pick">' + st.students.map(function (k, i) {
          return '<button type="button" class="sg-btn" data-i="' + i + '">' + esc(k.name) + '</button>';
        }).join('') + '</div>';
        Array.prototype.forEach.call(box.querySelectorAll('button'), function (b) {
          b.addEventListener('click', function () { doSave(box, round, st.students[+b.getAttribute('data-i')]); });
        });
      }
    });
  }

  function doSave(box, round, student) {
    box.innerHTML = '<p class="sg-small">Saving…</p>';
    round.studentId = student.id;
    S.save(round).then(function () {
      box.innerHTML = '<p class="sg-saved">✓ Saved to ' + (student.name === 'You' ? 'your' : esc(student.name) + '’s') + ' portal. <a href="' + PORTAL + '">See your rounds</a></p>';
    }, function (err) {
      if (window.console) console.error('Selection Game save failed', err);
      box.innerHTML = '<p>Couldn’t save this round. <button type="button" class="sg-link" id="sg-retry">Try again</button></p>';
      document.getElementById('sg-retry').addEventListener('click', function () { doSave(box, round, student); });
    });
  }

  function startNote() {
    if (!S || !S.available) return;
    S.status().then(function (st) {
      var el = document.getElementById('sg-start-note');
      if (!el) return;
      if (st.signedIn && st.students.length) el.innerHTML = '✓ You’re signed in. Your round will be saved to your student portal.';
      else if (!st.signedIn) el.innerHTML = 'Caleb’s students: <a href="' + LOGIN + '">sign in</a> to save your rounds to your portal.';
    });
  }

  // ---------- Drawing the hole ----------
  function el(name, attrs, parent) {
    var n = document.createElementNS(NS, name);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }

  function drawHole(done) {
    var h = state.h, host = document.getElementById('sg-svg');
    var ballY = h.pin.y - h.dist;
    var TOP = 46, BREAK = 12, BALL = 40;
    function S(x, y) {
      if (y >= -BREAK) return [x, -Math.min(y, TOP - 1)];
      var t = (-BREAK - y) / (-BREAK - ballY);
      return [x, BREAK + Math.max(0, Math.min(1, t)) * (BALL - BREAK)];
    }
    function pts(poly) { return poly.map(function (p) { var s = S(p[0], p[1]); return s[0].toFixed(2) + ',' + s[1].toFixed(2); }).join(' '); }

    var svg = el('svg', { viewBox: '-32 -' + TOP + ' 64 ' + (TOP + 44), role: 'img',
      'aria-label': 'Top-down view: ' + h.green.name + ' green, ' + h.pin.label + ' pin, ball ' + h.dist + ' yards away' });
    var defs = el('defs', {}, svg);
    var pat = el('pattern', { id: 'sg-mow', width: 6, height: 6, patternUnits: 'userSpaceOnUse' }, defs);
    el('rect', { width: 6, height: 3, fill: 'rgba(255,255,255,.06)' }, pat);
    var gpat = el('pattern', { id: 'sg-gmow', width: 4, height: 4, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(35)' }, defs);
    el('rect', { width: 4, height: 2, fill: 'rgba(255,255,255,.07)' }, gpat);

    el('rect', { x: -32, y: -TOP, width: 64, height: TOP + 44, fill: '#3a7434' }, svg);
    var fw = el('polygon', { points: '-10,44 10,44 13,4 -13,4', fill: '#57a046' }, svg);
    el('polygon', { points: fw.getAttribute('points'), fill: 'url(#sg-mow)' }, svg);
    // Break marks: the gap between the ball and the green is not to scale.
    el('path', { d: 'M-12,15 q3,-1.5 6,0 t6,0 t6,0 t6,0 M-12,17 q3,-1.5 6,0 t6,0 t6,0 t6,0', fill: 'none', stroke: 'rgba(255,255,255,.55)', 'stroke-width': 0.5 }, svg);

    h.green.hazards.forEach(function (z) {
      el('polygon', { points: pts(z.shape), fill: z.type === 'water' ? '#2f7fc4' : '#efe1b4',
        stroke: z.type === 'water' ? '#9fd0f5' : '#d6c18a', 'stroke-width': 0.6, 'stroke-linejoin': 'round' }, svg);
    });
    el('polygon', { points: pts(h.green.shape), fill: '#4f9a40', stroke: '#4f9a40', 'stroke-width': 3, 'stroke-linejoin': 'round' }, svg);
    el('polygon', { points: pts(h.green.shape), fill: '#7cc55c' }, svg);
    el('polygon', { points: pts(h.green.shape), fill: 'url(#sg-gmow)' }, svg);

    // Target and aim markers (after the player answers them)
    if (state.target && !h.strategy) {
      var t = E.targetPoint(h, state.target), ts = S(t.x, t.y);
      el('circle', { cx: ts[0], cy: ts[1], r: 2.6, fill: 'none', stroke: '#fff', 'stroke-width': 0.5, 'stroke-dasharray': '1 0.8' }, svg);
      el('text', { x: ts[0] + 3.2, y: ts[1] + 0.9, class: 'sg-svg-label' }, svg).textContent = 'Target';
      if (state.answers.aim !== undefined && h.cross) {
        var down = h.wind.dir === 'lr' ? 1 : -1;
        var ax = t.x + state.answers.aim * h.drift * down, as = S(ax, t.y), b0 = S(0, ballY);
        el('line', { x1: b0[0], y1: b0[1], x2: as[0], y2: as[1], stroke: 'rgba(255,255,255,.75)', 'stroke-width': 0.35, 'stroke-dasharray': '1.2 1' }, svg);
        el('path', { d: 'M' + (as[0] - 1.4) + ',' + as[1] + 'h2.8M' + as[0] + ',' + (as[1] - 1.4) + 'v2.8', stroke: '#f5c542', 'stroke-width': 0.5 }, svg);
        el('text', { x: as[0] - 1.5, y: as[1] - 2, class: 'sg-svg-label', 'text-anchor': 'end' }, svg).textContent = 'Aim';
      }
    }

    // Pin
    var ps = S(h.pin.x, h.pin.y);
    el('ellipse', { cx: ps[0], cy: ps[1], rx: 0.9, ry: 0.6, fill: '#173016' }, svg);
    el('line', { x1: ps[0], y1: ps[1], x2: ps[0], y2: ps[1] - 7, stroke: '#fff', 'stroke-width': 0.4 }, svg);
    el('polygon', { points: ps[0] + ',' + (ps[1] - 7) + ' ' + (ps[0] + 3.6) + ',' + (ps[1] - 6) + ' ' + ps[0] + ',' + (ps[1] - 5), fill: '#f5c542' }, svg);

    // Wind badge
    var wg = el('g', { transform: 'translate(-25.5,30)' }, svg);
    el('circle', { r: 4.2, fill: 'rgba(10,30,15,.72)', stroke: 'rgba(255,255,255,.4)', 'stroke-width': 0.3 }, wg);
    if (h.wind.dir === 'calm') {
      el('text', { y: 0.9, 'text-anchor': 'middle', class: 'sg-svg-wind' }, wg).textContent = 'CALM';
    } else {
      var rot = { into: 180, down: 0, lr: 90, rl: -90 }[h.wind.dir];
      el('path', { d: 'M0,2.6 V-2.4 M-1.6,-0.8 L0,-2.6 L1.6,-0.8', fill: 'none', stroke: '#f5c542', 'stroke-width': 0.7, 'stroke-linecap': 'round', transform: 'rotate(' + rot + ')' }, wg);
      el('text', { y: 7, 'text-anchor': 'middle', class: 'sg-svg-wind' }, wg).textContent = h.wind.mph + ' MPH';
    }

    // Ball and distance label
    var b = S(0, ballY);
    el('text', { x: 3, y: b[1] + 0.9, class: 'sg-svg-label' }, svg).textContent = h.dist + ' yds to pin';
    var trail = el('polyline', { points: '', fill: 'none', stroke: 'rgba(255,255,255,.8)', 'stroke-width': 0.4, 'stroke-dasharray': '0.1 0.9', 'stroke-linecap': 'round' }, svg);
    var shadow = el('ellipse', { cx: b[0], cy: b[1] + 0.4, rx: 1, ry: 0.5, fill: 'rgba(0,0,0,.3)' }, svg);
    var ball = el('circle', { cx: b[0], cy: b[1], r: 0.95, fill: '#fff', stroke: '#c9c9c9', 'stroke-width': 0.2 }, svg);

    host.innerHTML = '';
    host.appendChild(svg);

    if (!done) return;
    var res = state.res;
    var land = S(res.land[0], res.land[1]), fin = S(res.finish[0], res.finish[1]);
    var drift = h.cross ? (h.wind.dir === 'lr' ? 1 : -1) : 0;
    // Curve the flight with the wind: the control point sits upwind of the line.
    var ctrl = [(b[0] + land[0]) / 2 - drift * 4, (b[1] + land[1]) / 2];
    var path = [];
    function place(p, lift) {
      ball.setAttribute('cx', p[0]); ball.setAttribute('cy', p[1] - lift);
      ball.setAttribute('r', 0.95 + lift * 0.12);
      shadow.setAttribute('cx', p[0]); shadow.setAttribute('cy', p[1] + 0.4);
      path.push(p[0].toFixed(2) + ',' + p[1].toFixed(2));
      trail.setAttribute('points', path.join(' '));
    }
    if (reduceMotion) { place(land, 0); place(fin, 0); done(); return; }
    var FLY = 1500, ROLL = 600, t0 = null;
    function frame(ts) {
      if (t0 === null) t0 = ts;
      var e = ts - t0;
      if (e < FLY) {
        var u = e / FLY, k = 1 - u;
        var p = [k * k * b[0] + 2 * k * u * ctrl[0] + u * u * land[0], k * k * b[1] + 2 * k * u * ctrl[1] + u * u * land[1]];
        place(p, Math.sin(Math.PI * u) * 4);
      } else if (e < FLY + ROLL) {
        var v = (e - FLY) / ROLL, ease = 1 - (1 - v) * (1 - v);
        place([land[0] + (fin[0] - land[0]) * ease, land[1] + (fin[1] - land[1]) * ease], 0);
      } else {
        place(fin, 0);
        done();
        return;
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  // Keyboard: A/B/C or 1/2/3 to answer.
  document.addEventListener('keydown', function (ev) {
    if (!state || !state.qs || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    var q = state.qs[state.qi];
    if (!q || q.done || !document.getElementById('sg-q') || !document.querySelector('.sg-choice')) return;
    var map = { a: 0, b: 1, c: 2, 1: 0, 2: 1, 3: 2 };
    var i = map[ev.key.toLowerCase()];
    if (i !== undefined) { ev.preventDefault(); answer(i); }
  });

  startScreen();
})();
