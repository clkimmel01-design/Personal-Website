/* The Selection Game: rules engine.
   Builds random approach shots and works out the right answers from
   Caleb's ruleset (see the "The Selection Game: draft ruleset and plan" doc).
   No page code here, so the rules can be tested on their own. */
(function (root) {
  'use strict';

  // ---------- The preset bag (Caleb approved 2026-12-16) ----------
  // cls sets the roll range: wedge, short iron (9 to 7), long (6 iron, 5 iron, hybrid).
  var BAG = [
    { id: '4H', name: '4 hybrid', full: 200, cls: 'long' },
    { id: '5i', name: '5 iron', full: 190, cls: 'long' },
    { id: '6i', name: '6 iron', full: 180, cls: 'long' },
    { id: '7i', name: '7 iron', full: 170, cls: 'short' },
    { id: '8i', name: '8 iron', full: 160, cls: 'short' },
    { id: '9i', name: '9 iron', full: 150, cls: 'short' },
    { id: 'PW', name: 'Pitching wedge', full: 140, cls: 'wedge' },
    { id: 'GW', name: 'Gap wedge', full: 125, cls: 'wedge' },
    { id: 'SW', name: 'Sand wedge', full: 110, cls: 'wedge' },
    { id: 'LW', name: 'Lob wedge', full: 95, cls: 'wedge' }
  ];
  var THREE_QUARTER_LOSS = 10;

  // Roll after landing, [full swing, three-quarter swing]:
  // full uses the low end of the range, three-quarter the high end.
  var ROLL = { wedge: [0, 3], short: [2, 5], long: [5, 10] };

  var LIES = {
    fairway: { name: 'Fairway', power: 1, extra: [0, 0],
      read: 'Clean contact: full power, normal spin.' },
    A: { name: 'Rough A', power: 1, extra: [3, 5],
      read: 'Sitting up: full power, a little less spin, a few yards more roll.' },
    B: { name: 'Rough B', power: 0.9, extra: [5, 15],
      read: 'Halfway down: about 90% power, low spin, it rolls out.' },
    C: { name: 'Rough C', cap: 100,
      read: 'Buried: hard to get it past about 100 yards with any club.' }
  };
  var TAIL_EXTRA = [2, 4]; // extra roll downwind (5 mph or more)

  // ---------- Greens ----------
  // Yards. x: left (-) to right (+). y: distance, short (-) to long (+).
  function blob(cx, cy, rx, ry, rotDeg, dents) {
    var pts = [], n = 48, rot = rotDeg * Math.PI / 180;
    for (var i = 0; i < n; i++) {
      var a = i / n * Math.PI * 2, k = 1;
      (dents || []).forEach(function (d) {
        var da = Math.atan2(Math.sin(a - d.a), Math.cos(a - d.a));
        k -= d.depth * Math.exp(-(da * da) / (d.width * d.width));
      });
      var x = Math.cos(a) * rx * k, y = Math.sin(a) * ry * k;
      pts.push([cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)]);
    }
    return pts;
  }


  // Rounds a hard-cornered outline (Chaikin smoothing).
  function smooth(pts, passes) {
    for (var k = 0; k < (passes || 3); k++) {
      var out = [];
      for (var i = 0; i < pts.length; i++) {
        var a = pts[i], b = pts[(i + 1) % pts.length];
        out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
        out.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
      }
      pts = out;
    }
    return pts;
  }
  // A winding creek: a band across the hole, centred on y, wiggling as it goes.
  function creek(y, half, amp, x0, x1, phase) {
    var top = [], bot = [], n = 40;
    for (var i = 0; i <= n; i++) {
      var x = x0 + (x1 - x0) * i / n;
      var c = y + amp * Math.sin(x / 7 + (phase || 0));
      var w = half * (0.85 + 0.15 * Math.cos(x / 4));
      top.push([x, c + w]); bot.push([x, c - w]);
    }
    return top.concat(bot.reverse());
  }
  // A green that narrows to a point at the front (for the V bunkers).
  function shield(cx, cy, rx, ry) {
    return blob(cx, cy, rx, ry, 0).map(function (p) {
      if (p[1] >= cy) return p;
      var f = Math.max(0.12, 1 - Math.pow((cy - p[1]) / ry, 1.6));
      return [cx + (p[0] - cx) * f, p[1]];
    });
  }

  // edge: pin is near an edge. side: which edge (front, back, left, right).
  // hazard: the trouble right next to that pin.
  var GREENS = [
    {
      id: 'l-green', name: 'The Corner',
      // Upside-down L: a stem on the left, the green turns right at the back.
      shape: smooth([[-15, 0], [-3, 0], [-3, 19], [15, 19], [15, 32], [-15, 32]], 3),
      center: [-8, 22],
      hazards: [
        { type: 'bunker', name: 'the corner bunker', shape: blob(4.5, 12.5, 6, 3.6, 35) },
        { type: 'water', name: 'the creek', shape: creek(37, 2, 1.2, -32, 32, 0) }
      ],
      pins: [
        { label: 'front left', x: -9, y: 5, edge: true, side: 'front' },
        { label: 'corner', x: -1, y: 23, edge: true, side: 'front', hazard: 'the corner bunker' },
        { label: 'back right', x: 10, y: 28, edge: true, side: 'back', hazard: 'the creek' },
        { label: 'middle left', x: -9, y: 20, edge: false }
      ]
    },
    {
      id: 'creek-shallow', name: 'Creek Shallow',
      // Wide and shallow, angled so the right side sits farther away.
      // Creek in front, a bunker front middle, two bunkers behind.
      shape: blob(0, 9, 20, 6, 14),
      center: [0, 9],
      hazards: [
        { type: 'water', name: 'the creek', shape: creek(-7, 2.2, 1.4, -32, 32, 1) },
        { type: 'bunker', name: 'the front bunker', shape: blob(0, -1.2, 5.5, 2, 6) },
        { type: 'bunker', name: 'the back left bunker', shape: blob(-13, 15.5, 5, 2.2, 14) },
        { type: 'bunker', name: 'the back right bunker', shape: blob(12, 19.8, 5, 2.2, 14) }
      ],
      pins: [
        { label: 'back right', x: 13, y: 13, edge: true, side: 'back', hazard: 'the back right bunker' },
        { label: 'middle', x: 0, y: 9, edge: true, side: 'front', hazard: 'the front bunker' },
        { label: 'front left', x: -12, y: 6, edge: true, side: 'front', hazard: 'the creek' }
      ]
    },
    {
      id: 'v-bunkers', name: 'The V',
      // Two bunkers wrap the front of the green in a V.
      shape: shield(0, 17, 14, 16),
      center: [0, 19],
      hazards: [
        { type: 'bunker', name: 'the front left bunker', shape: blob(-9, 3.6, 7, 2.3, -40) },
        { type: 'bunker', name: 'the front right bunker', shape: blob(9, 3.6, 7, 2.3, 40) }
      ],
      pins: [
        { label: 'front', x: 0, y: 6, edge: true, side: 'front', hazard: 'the front bunkers' },
        { label: 'middle', x: 0, y: 19, edge: false },
        { label: 'back', x: 0, y: 28, edge: true, side: 'back' },
        { label: 'front left', x: -6, y: 12, edge: true, side: 'left', hazard: 'the front left bunker' },
        { label: 'front right', x: 6, y: 12, edge: true, side: 'right', hazard: 'the front right bunker' }
      ]
    },
    {
      id: 'water-short', name: 'Water Short',
      shape: blob(0, 18, 9, 18, 30),
      center: [0, 18],
      hazards: [
        { type: 'water', name: 'the water', shape: blob(21, -6, 12, 5, -20) },
        { type: 'bunker', name: 'the bunker', shape: blob(-15, 35, 6, 3, 30) }
      ],
      pins: [
        { label: 'front right', x: 7, y: 5, edge: true, side: 'right', hazard: 'the water' },
        { label: 'middle', x: 0, y: 18, edge: false },
        { label: 'back left', x: -8, y: 30, edge: true, side: 'back', hazard: 'the bunker' }
      ]
    },
    {
      id: 'bunker-wall', name: 'Bunker Wall',
      shape: blob(0, 10, 19, 10, 0),
      center: [0, 10],
      hazards: [
        { type: 'bunker', name: 'the front bunker', shape: blob(0, -3.6, 21, 3.2, 0, [{ a: Math.PI / 2, depth: 0.35, width: 0.6 }]) }
      ],
      pins: [
        { label: 'front left', x: -9, y: 4, edge: true, side: 'front', hazard: 'the front bunker' },
        { label: 'front right', x: 9, y: 4, edge: true, side: 'front', hazard: 'the front bunker' },
        { label: 'back middle', x: 0, y: 16, edge: true, side: 'back' }
      ]
    },
    {
      id: 'runway', name: 'The Runway',
      shape: blob(0, 20, 7, 20, 0),
      center: [0, 20],
      hazards: [
        { type: 'bunker', name: 'the left bunker', shape: blob(-10.5, 19, 3, 14, 0) },
        { type: 'bunker', name: 'the right bunker', shape: blob(10.5, 22, 3, 14, 0) }
      ],
      pins: [
        { label: 'front', x: 0, y: 5, edge: true, side: 'front' },
        { label: 'middle', x: 0, y: 20, edge: false },
        { label: 'back', x: 0, y: 34, edge: true, side: 'back' },
        { label: 'middle left', x: -4, y: 14, edge: true, side: 'left', hazard: 'the left bunker' },
        { label: 'back right', x: 4, y: 27, edge: true, side: 'right', hazard: 'the right bunker' }
      ]
    },
    {
      id: 'water-left', name: 'Water Left',
      shape: blob(0, 14, 14, 14, 0, [{ a: 0, depth: 0.3, width: 0.5 }]),
      center: [-1, 13],
      hazards: [
        { type: 'water', name: 'the water', shape: blob(-25, 14, 9, 24, 0) },
        { type: 'bunker', name: 'the bunker', shape: blob(10, 28.5, 6, 3, -30) }
      ],
      pins: [
        { label: 'left', x: -10, y: 14, edge: true, side: 'left', hazard: 'the water' },
        { label: 'middle', x: 0, y: 12, edge: false },
        { label: 'back right', x: 6, y: 23, edge: true, side: 'back', hazard: 'the bunker' }
      ]
    }
  ];

  // ---------- Helpers ----------
  function inPoly(pt, poly) {
    var x = pt[0], y = pt[1], inside = false;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      var xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  function bounds(poly) {
    var b = { minX: 1e9, maxX: -1e9, minY: 1e9, maxY: -1e9 };
    poly.forEach(function (p) {
      b.minX = Math.min(b.minX, p[0]); b.maxX = Math.max(b.maxX, p[0]);
      b.minY = Math.min(b.minY, p[1]); b.maxY = Math.max(b.maxY, p[1]);
    });
    return b;
  }
  function pick(arr, rnd) { return arr[Math.floor(rnd() * arr.length)]; }
  function weighted(pairs, rnd) {
    var total = pairs.reduce(function (a, p) { return a + p[1]; }, 0);
    var r = rnd() * total, t = 0;
    for (var i = 0; i < pairs.length; i++) { t += pairs[i][1]; if (r < t) return pairs[i][0]; }
    return pairs[pairs.length - 1][0];
  }
  function randInt(a, b, rnd) { return a + Math.floor(rnd() * (b - a + 1)); }
  function shuffle(arr, rnd) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function round(n) { return Math.round(n); }

  // ---------- Wind and elevation ----------
  var WIND_NAMES = { calm: 'Calm', into: 'Into the wind', down: 'Downwind', lr: 'Left to right', rl: 'Right to left' };
  function windFactor(w) {
    if (w.dir === 'into') return 0.01 * w.mph;     // about 1% per mph
    if (w.dir === 'down') return -0.005 * w.mph;   // about half that
    return 0;                                      // crosswind: distance about the same
  }
  // "Plays like" yardage for a real yardage.
  function playsLike(actual, wind, elev) { return actual * (1 + windFactor(wind)) + elev; }

  // ---------- Club options ----------
  function shotOptions(lieKey, wind) {
    var lie = LIES[lieKey], tail = wind.dir === 'down' && wind.mph >= 5;
    var out = [];
    BAG.forEach(function (club) {
      ['full', 'three-quarter'].forEach(function (swing, i) {
        var base = club.full - (i ? THREE_QUARTER_LOSS : 0);
        var carry = round(base * lie.power);
        var roll = ROLL[club.cls][i] + lie.extra[i] + (tail ? TAIL_EXTRA[i] : 0);
        out.push({
          key: club.id + (i ? '-34' : '-full'), club: club, swing: swing,
          label: club.name + (i ? ' three-quarter' : ' full'),
          carry: carry, roll: roll, finish: carry + roll
        });
      });
    });
    return out;
  }
  function closest(opts, target) {
    return opts.slice().sort(function (a, b) { return Math.abs(a.finish - target) - Math.abs(b.finish - target); });
  }

  // ---------- Pin light ----------
  // Red: pin by a hazard, Rough B, or a long club at an edge pin.
  // Yellow: Rough A, a long club at a middle pin, or a short iron at an edge pin.
  // Green: a wedge, or a short iron at a middle pin, from the fairway.
  function pinLight(pin, lieKey, cls) {
    if (pin.hazard || lieKey === 'B' || (cls === 'long' && pin.edge)) return 'red';
    if (lieKey === 'A' || cls === 'long') return 'yellow';
    if (cls === 'wedge' || !pin.edge) return 'green';
    return 'yellow';
  }
  var LIGHT_TEXT = {
    green: 'Green light: attack the flag',
    yellow: 'Yellow light: play between the flag and the middle',
    red: 'Red light: play to the middle of the green'
  };

  // ---------- Build a hole ----------
  function makeHole(rnd) {
    rnd = rnd || Math.random;
    for (var tries = 0; tries < 2000; tries++) {
      var green = pick(GREENS, rnd);
      var pin = weighted(green.pins.map(function (q) { return [q, q.hazard ? 0.6 / green.pins.length : 1 / green.pins.length]; }), rnd);
      var dist = randInt(85, 200, rnd);
      var lie = weighted([['fairway', 0.55], ['A', 0.15], ['B', 0.15], ['C', 0.15]], rnd);
      var dir = weighted([['calm', 0.12], ['into', 0.24], ['down', 0.2], ['lr', 0.22], ['rl', 0.22]], rnd);
      var wind = { dir: dir, mph: dir === 'calm' ? 0 : randInt(4, 20, rnd) };
      var elev = rnd() < 0.45 ? 0 : pick([-10, -8, -6, -4, 4, 6, 8, 10], rnd);
      var gb = bounds(green.shape);
      var hole = {
        green: green, pin: pin, dist: dist, lie: lie, wind: wind, elev: elev,
        front: round(dist - (pin.y - gb.minY)), back: round(dist + (gb.maxY - pin.y)),
        pinPlays: playsLike(dist, wind, elev)
      };

      if (lie === 'C') {
        if (dist < 115) continue; // Rough C only shows up when the green is out of reach
        hole.strategy = true;
        return hole;
      }

      var opts = shotOptions(lie, wind);
      var cls = closest(opts, hole.pinPlays)[0].club.cls;
      var light = pinLight(pin, lie, cls);
      var target;
      if (light === 'green') target = { kind: 'flag', x: pin.x, y: pin.y };
      else if (light === 'yellow') target = { kind: 'between', x: (pin.x + green.center[0]) / 2, y: (pin.y + green.center[1]) / 2 };
      else target = { kind: 'middle', x: green.center[0], y: green.center[1] };
      var targetActual = dist + (target.y - pin.y);
      var targetPlays = playsLike(targetActual, wind, elev);
      var ranked = closest(opts, targetPlays);
      var d0 = Math.abs(ranked[0].finish - targetPlays), d1 = Math.abs(ranked[1].finish - targetPlays);
      if (d0 > 3 || d1 < d0 + 3) continue; // only build shots with one clear best answer

      var cross = (dir === 'lr' || dir === 'rl') && wind.mph >= 5;
      var drift = cross ? round(wind.mph * 0.5 * targetActual / 150) : 0;
      if (cross && drift < 2) continue;

      hole.opts = opts; hole.light = light; hole.target = target;
      hole.targetActual = round(targetActual); hole.targetPlays = targetPlays;
      hole.best = ranked[0]; hole.drift = drift; hole.cross = cross;
      return hole;
    }
    throw new Error('Could not build a hole');
  }

  // ---------- Questions ----------
  function choice(label, correct, note, data) { return { label: label, correct: !!correct, note: note || '', data: data }; }

  function windWords(w) {
    if (w.dir === 'calm') return 'no wind';
    return w.mph + ' mph ' + { into: 'into the wind', down: 'downwind', lr: 'left to right', rl: 'right to left' }[w.dir];
  }

  function observeQuestions(h, rnd) {
    var qs = [];
    var lieQ = function () {
      var keys = ['fairway', 'A', 'B', 'C'].filter(function (k) { return k !== h.lie; });
      var wrong = shuffle(keys, rnd).slice(0, 2);
      return {
        phase: 'Observe', kind: 'lie', prompt: 'How will this lie come out?',
        choices: [choice(LIES[h.lie].read, true)].concat(wrong.map(function (k) { return choice(LIES[k].read, false); })),
        explain: 'This is ' + LIES[h.lie].name + '. ' + LIES[h.lie].read
      };
    };
    var plays = round(h.pinPlays);
    var plQ = null;
    if (Math.abs(plays - h.dist) >= 4) {
      var backwards = round(h.dist * (1 - windFactor(h.wind)) - h.elev);
      var vals = [plays, h.dist];
      [backwards, plays + 10, plays - 10, h.dist + (h.dist - plays)].forEach(function (v) {
        if (vals.length < 3 && vals.every(function (u) { return Math.abs(u - v) >= 4; })) vals.push(v);
      });
      plQ = {
        phase: 'Observe', kind: 'plays', prompt: 'The pin is ' + h.dist + ' yards. What does it play like?',
        choices: [choice(vals[0] + ' yards', true), choice(vals[1] + ' yards', false, 'That forgets the wind and elevation.'),
          choice(vals[2] + ' yards', false)],
        explain: playsLikeLine(h)
      };
    }
    if (h.lie !== 'fairway') qs.push(lieQ());
    if (plQ) qs.push(plQ);
    if (h.strategy) {
      qs.push({
        phase: 'Observe', kind: 'reach', prompt: 'Can you reach the green from here?',
        choices: [choice('No. From this lie it won’t go much past 100 yards.', true),
          choice('Yes, with the 4 hybrid.', false), choice('Yes, with a punch 7 iron.', false)],
        explain: 'Rough C caps any shot at about 100 yards, and the green is ' + h.dist + ' away.'
      });
    } else {
      qs.push({
        phase: 'Observe', kind: 'light', prompt: 'What kind of pin is this?',
        hint: {
          intro: 'Think about the club it takes to reach the pin. Wedges: PW to LW. Short irons: 9 to 7. Long clubs: 6 iron, 5 iron, hybrid.',
          lines: [
            ['red', 'Red: the pin is by a bunker or water, you\u2019re in Rough B, or it\u2019s a long club to a pin near an edge.'],
            ['yellow', 'Yellow: you\u2019re in Rough A, it\u2019s a long club to a middle pin, or a short iron to a pin near an edge.'],
            ['green', 'Green: from the fairway, a wedge with no trouble by the pin, or a short iron to a middle pin.']
          ]
        },
        choices: ['green', 'yellow', 'red'].map(function (l) { return choice(LIGHT_TEXT[l], l === h.light); }),
        explain: lightReason(h)
      });
    }
    if (qs.length < 2) qs.unshift(lieQ());
    return qs.slice(0, 2);
  }

  function lightReason(h) {
    var p = h.pin;
    if (h.light === 'red') {
      if (p.hazard) return 'Red light: the pin is right next to ' + p.hazard + '. Play to the middle and take the trouble out of play.';
      if (h.lie === 'B') return 'Red light: from Rough B you can’t control spin, so play to the middle.';
      return 'Red light: a long club to a pin near the ' + p.side + ' edge. The misses get bigger, so play to the middle.';
    }
    if (h.light === 'yellow') {
      if (h.lie === 'A') return 'Yellow light: from Rough A the ball spins a little less, so play between the flag and the middle.';
      if (!p.edge) return 'Yellow light: a long club, even to a middle pin. Play between the flag and the middle.';
      return 'Yellow light: the pin is near the ' + p.side + ' edge with a short iron. Play between the flag and the middle.';
    }
    return p.edge ? 'Green light: a wedge from the fairway with no trouble by the pin. Go at it.' : 'Green light: a middle pin from the fairway. Go at it.';
  }

  function playsLikeLine(h) {
    var parts = [];
    var wf = windFactor(h.wind);
    if (h.wind.dir === 'into') parts.push(windWords(h.wind) + ' adds about ' + round(h.dist * wf));
    if (h.wind.dir === 'down') parts.push(windWords(h.wind) + ' takes off about ' + round(-h.dist * wf));
    if (h.elev > 0) parts.push(h.elev + ' yards uphill adds ' + h.elev);
    if (h.elev < 0) parts.push(-h.elev + ' yards downhill takes off ' + (-h.elev));
    if (!parts.length) return 'No wind or elevation change, so it plays ' + h.dist + '.';
    return h.dist + ' yards: ' + parts.join(', and ') + '. It plays like about ' + round(h.pinPlays) + '.';
  }

  var TARGET_LABEL = {
    flag: 'The flag',
    between: 'Between the flag and the middle',
    middle: 'The middle of the green'
  };

  function targetPoint(h, kind) {
    var p = h.pin, c = h.green.center;
    if (kind === 'flag') return { kind: kind, x: p.x, y: p.y };
    if (kind === 'between') return { kind: kind, x: (p.x + c[0]) / 2, y: (p.y + c[1]) / 2 };
    return { kind: kind, x: c[0], y: c[1] };
  }

  function selectQuestions(h, rnd) {
    if (h.strategy) {
      return [{
        phase: 'Select', kind: 'strategy', prompt: 'What’s the play?',
        choices: [
          choice('Wedge it back to the fairway, leaving a full lob wedge (95)', true, '', 'layup'),
          choice('4 hybrid at the green', false, 'Hero shot. The grass grabs the club and it goes nowhere.', 'hero'),
          choice('7 iron punch at the green', false, 'A 7 iron can’t get through grass this thick.', 'punch')
        ],
        explain: 'From a buried lie, get back in play first. A full lob wedge from the fairway gives you a real chance at the green.'
      }];
    }
    var qs = [];
    var tq = {
      phase: 'Select', kind: 'target', prompt: 'Where do you want this ball to finish? (Target)',
      choices: ['flag', 'between', 'middle'].map(function (k) {
        var note = '';
        if (k !== h.target.kind) note = (k === 'flag' || (k === 'between' && h.target.kind === 'middle'))
          ? 'Too aggressive for this pin.' : 'Too safe. This pin is one to attack.';
        var label = TARGET_LABEL[k];
        if (k === 'middle' && h.pin.hazard) label += ', away from ' + h.pin.hazard;
        return choice(label, k === h.target.kind, note, k);
      }),
      explain: lightReason(h)
    };
    qs.push(tq);
    qs.push(clubQuestion(h, rnd));
    if (h.cross) qs.push(aimQuestion(h));
    return qs;
  }

  function clubQuestion(h, rnd) {
    var best = h.best, T = h.targetPlays;
    var actual = h.targetActual;
    var mistakes = [];
    var byKey = {}; h.opts.forEach(function (o) { byKey[o.key] = o; });
    var windMatters = Math.abs(h.pinPlays - h.dist) >= 4;
    if (windMatters) {
      var raw = closest(h.opts, actual)[0];
      var what = [];
      if (Math.abs(windFactor(h.wind) * actual) >= 3) what.push('the wind');
      if (h.elev) what.push('the elevation');
      mistakes.push({ o: raw, note: 'Forgot ' + (what.join(' and ') || 'the wind') + '.' });
    }
    if (h.lie !== 'fairway') {
      var fw = closest(shotOptions('fairway', h.wind), T)[0];
      mistakes.push({ o: byKey[fw.key], note: 'That’s the fairway club. It forgets what the rough does.' });
    }
    var sorted = h.opts.slice().sort(function (a, b) { return a.finish - b.finish; });
    var idx = sorted.indexOf(best);
    var shorterClub = h.opts.filter(function (o) { return o.swing === best.swing && o.club.full < best.club.full; })
      .sort(function (a, b) { return b.club.full - a.club.full; })[0];
    if (shorterClub) mistakes.push({ o: shorterClub, note: 'One club too little. Coming up short is the most common miss.' });
    var other = byKey[best.club.id + (best.swing === 'full' ? '-34' : '-full')];
    mistakes.push({ o: other, note: best.swing === 'full' ? 'Right club, but the three-quarter swing comes up short.' : 'Right club, but a full swing flies too far.' });
    if (sorted[idx - 1]) mistakes.push({ o: sorted[idx - 1], note: 'Not enough to get there.' });
    if (sorted[idx + 1]) mistakes.push({ o: sorted[idx + 1], note: 'Too much club.' });

    var picked = [], seen = {}; seen[best.key] = 1;
    mistakes.forEach(function (m) {
      if (picked.length < 2 && m.o && !seen[m.o.key] && Math.abs(m.o.finish - best.finish) >= 3) {
        seen[m.o.key] = 1; picked.push(m);
      }
    });
    // Fallback: the nearest other options, so there are always 3 choices.
    closest(h.opts, best.finish).forEach(function (o) {
      if (picked.length < 2 && !seen[o.key] && Math.abs(o.finish - best.finish) >= 3) {
        seen[o.key] = 1;
        picked.push({ o: o, note: o.finish < best.finish ? 'Not enough to get there.' : 'Too much club.' });
      }
    });
    var label = TARGET_LABEL[h.target.kind].toLowerCase();
    return {
      phase: 'Select', kind: 'club',
      prompt: 'Your target is ' + label + ': ' + actual + ' yards, playing like ' + round(T) + '. Which club and swing?',
      choices: [choice(best.label, true, '', best)].concat(picked.map(function (m) { return choice(m.o.label, false, m.note, m.o); })),
      explain: clubLine(h, best)
    };
  }

  function clubLine(h, o) {
    var lie = LIES[h.lie];
    var s = o.label + ' carries ' + o.carry;
    if (lie.power < 1) s += ' from ' + lie.name + ' (about ' + round(lie.power * 100) + '% power)';
    s += ' and rolls about ' + o.roll + ', finishing at ' + o.finish + '. That matches the target, which plays like ' + round(h.targetPlays) + '.';
    return s;
  }

  function aimQuestion(h) {
    var downSide = h.wind.dir === 'lr' ? 'right' : 'left';
    var upSide = downSide === 'right' ? 'left' : 'right';
    var d = h.drift;
    return {
      phase: 'Select', kind: 'aim', prompt: 'Where do you start the ball? (Aim)',
      choices: [
        choice('Aim about ' + d + ' yards ' + upSide + ' of the target', true, '', -1),
        choice('Aim right at the target', false, 'The wind will push it ' + downSide + '.', 0),
        choice('Aim about ' + d + ' yards ' + downSide + ' of the target', false, 'That’s the wrong way. The wind adds even more.', 1)
      ],
      explain: aimLine(h)
    };
  }
  function aimLine(h) {
    var downSide = h.wind.dir === 'lr' ? 'right' : 'left';
    var upSide = downSide === 'right' ? 'left' : 'right';
    return windWords(h.wind) + ' moves the ball about ' + h.drift + ' yards ' + downSide +
      '. Aim ' + h.drift + ' yards ' + upSide + ' and let the wind bring it to the target.';
  }

  function questionsFor(h, rnd) {
    rnd = rnd || Math.random;
    var qs = observeQuestions(h, rnd).concat(selectQuestions(h, rnd));
    qs.forEach(function (q) { q.choices = shuffle(q.choices, rnd); });
    return qs;
  }

  // ---------- Result ----------
  // answers: { target: 'flag'|'between'|'middle', club: option, aim: -1|0|1, strategy: 'layup'|... }
  var RESULTS = {
    birdie: { name: 'Birdie', score: -1 },
    par: { name: 'Par', score: 0 },
    bogey: { name: 'Bogey', score: 1 },
    double: { name: 'Double bogey', score: 2 }
  };

  function sideOf(h, pt) {
    var gb = bounds(h.green.shape), c = h.green.center;
    if (pt[1] < gb.minY + 1 || (pt[1] < c[1] && Math.abs(pt[0] - c[0]) < (gb.maxX - gb.minX) / 3)) return 'front';
    if (pt[1] > gb.maxY - 1 || (pt[1] > c[1] && Math.abs(pt[0] - c[0]) < (gb.maxX - gb.minX) / 3)) return 'back';
    return pt[0] < c[0] ? 'left' : 'right';
  }

  function scoreHole(h, answers, allSelectRight) {
    var res = { start: [0, h.pin.y - h.dist] };
    if (h.strategy) {
      if (answers.strategy === 'layup') {
        res.result = 'par'; res.finish = [0, h.pin.y - 95]; res.land = [0, h.pin.y - 100];
        res.why = 'Smart layup. Back in the fairway with a full lob wedge to the green.';
      } else {
        res.result = 'double';
        var short = answers.strategy === 'hero' ? 0.35 : 0.45;
        res.finish = [answers.strategy === 'hero' ? 9 : -7, h.pin.y - h.dist * (1 - short)];
        res.land = res.finish;
        res.why = 'The thick grass grabbed the club. Still in the rough and a long way back.';
      }
      return res;
    }
    var wf = windFactor(h.wind);
    var tgt = targetPoint(h, answers.target);
    var x = tgt.x, y = tgt.y;
    var c = h.green.center, p = h.pin;
    // Pin hunting on a yellow or red pin: the normal miss goes toward the trouble.
    var push = 0;
    if (answers.target === 'flag' && h.light !== 'green') push = h.light === 'red' ? 6 : 3;
    if (answers.target === 'between' && h.light === 'red') push = 3;
    if (push) {
      var dir = { front: [0, -1], back: [0, 1], left: [-1, 0], right: [1, 0] }[p.side];
      if (!dir) { var dx = p.x - c[0], dy = p.y - c[1], L = Math.hypot(dx, dy) || 1; dir = [dx / L, dy / L]; if (!dx && !dy) dir = [0, -1]; }
      x += dir[0] * push; y += dir[1] * push;
    }
    var clubErr = (answers.club.finish - h.targetPlays) / (1 + wf);
    y += clubErr;
    var aimOff = 0;
    if (h.cross) {
      var down = h.wind.dir === 'lr' ? 1 : -1;
      aimOff = (answers.aim === undefined ? -1 : answers.aim) * h.drift * down;
      x += aimOff + h.drift * down;
    }
    var fin = [x, y];
    var land = [x, y - answers.club.roll / (1 + wf)];
    res.finish = fin; res.land = land;
    res.aimPoint = [tgt.x + aimOff, tgt.y];

    var onGreen = inPoly(fin, h.green.shape);
    var inWater = h.green.hazards.some(function (z) { return z.type === 'water' && inPoly(fin, z.shape); });
    var inBunker = h.green.hazards.filter(function (z) { return z.type === 'bunker' && inPoly(fin, z.shape); })[0];
    var feet = Math.hypot(fin[0] - p.x, fin[1] - p.y) * 3;
    res.feet = round(feet);

    if (allSelectRight) {
      res.result = h.light === 'red' ? 'par' : 'birdie';
      res.why = h.light === 'red'
        ? 'On the green, safe from trouble. That’s the smart play on a red light pin.'
        : 'Right target, right club' + (h.cross ? ', right aim' : '') + '. Stiff to the flag.';
      return res;
    }
    if (onGreen) {
      res.result = 'par';
      res.why = 'On the green, ' + res.feet + ' feet away.';
    } else if (inWater) {
      res.result = 'double'; res.why = 'In the water.';
    } else {
      var side = sideOf(h, fin);
      if (p.edge && p.side === side) { res.result = 'double'; res.why = 'Short-sided' + (inBunker ? ' in ' + inBunker.name : '') + ', with very little green to work with.'; }
      else { res.result = 'bogey'; res.why = 'Missed the green ' + (side === 'front' ? 'short' : side === 'back' ? 'long' : side) + (inBunker ? ', in ' + inBunker.name : '') + ', but not short-sided.'; }
    }
    return res;
  }

  // ---------- Coach's call ----------
  function coachsCall(h) {
    var lines = [];
    if (h.strategy) {
      lines.push(LIES.C.name + ': the ball is buried. ' + LIES.C.read);
      lines.push('The green is ' + h.dist + ' yards away, so it can’t be reached from here.');
      lines.push('The play: wedge it back to the fairway to about 95 yards, a full lob wedge. Take your medicine and give yourself a real shot at the green.');
      return lines;
    }
    lines.push('Observe the yardage: ' + playsLikeLine(h));
    lines.push('Observe the lie: ' + LIES[h.lie].name + '. ' + LIES[h.lie].read);
    lines.push('Observe the pin: ' + lightReason(h));
    lines.push('Select the target: ' + TARGET_LABEL[h.target.kind].toLowerCase() + ', ' + h.targetActual + ' yards, playing like ' + round(h.targetPlays) + '.');
    lines.push('Select the club: ' + clubLine(h, h.best));
    if (h.cross) lines.push('Select the aim: ' + aimLine(h));
    return lines;
  }

  var api = {
    BAG: BAG, LIES: LIES, GREENS: GREENS, RESULTS: RESULTS, WIND_NAMES: WIND_NAMES, LIGHT_TEXT: LIGHT_TEXT,
    makeHole: makeHole, questionsFor: questionsFor, scoreHole: scoreHole, coachsCall: coachsCall,
    shotOptions: shotOptions, playsLike: playsLike, windFactor: windFactor, inPoly: inPoly, bounds: bounds,
    windWords: windWords, targetPoint: targetPoint, THREE_QUARTER_LOSS: THREE_QUARTER_LOSS
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SelectionEngine = api;
})(this);
