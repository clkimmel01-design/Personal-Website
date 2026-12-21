/* Putting Lab: tracking engine (PREVIEW).
   Turns camera frames into putting numbers. Everything runs on the phone; no frame is saved or sent.

   How it works
     1. The printed floor sheet has four markers a known distance apart. Seeing them once gives a
        map from picture pixels to millimetres on the floor (x = right, y = toward the target).
     2. The putter wears one marker. With the face flush on the sheet's line we store how the
        sticker sits, so a crooked sticker does not matter.
     3. Every plane parallel to the floor is the same map, only scaled. So angles are right even
        though the sticker rides above the floor; lengths are fixed using the sticker's known size.
   No page code here, so it can be tested on its own (needs AR from js-aruco2). */
(function (root) {
  'use strict';

  var PUTTER_MM = 40, SHEET_MM = 50, PUTTER_ID = 4;
  // Sheet marker centres, mm. ids 0..3: far left, far right, near right, near left.
  var SHEET = [[-73, 105], [73, 105], [73, -105], [-73, -105]];
  // Best camera spot (from the geometry study): 3 ft high, 3.5 ft behind the ball.
  var CAMERA = { heightFt: 3, backFt: 3.5, heightRange: [2.4, 3.7], backRange: [2.9, 4.4] };
  var BALL_MM = 42.67;

  // Five codes from the ArUco 4x4 set, far apart from each other.
  root.AR.DICTIONARIES.PUTTING = { nBits: 16, tau: 3, codeList: [[181, 50], [15, 154], [51, 45], [153, 70], [84, 158]] };

  // ---------- small maths ----------
  function solve(A, b) {
    var n = b.length, i, j, k;
    for (i = 0; i < n; i++) {
      var p = i;
      for (j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j;
      var t = A[i]; A[i] = A[p]; A[p] = t; t = b[i]; b[i] = b[p]; b[p] = t;
      if (Math.abs(A[i][i]) < 1e-14) return null;
      for (j = i + 1; j < n; j++) {
        var f = A[j][i] / A[i][i];
        for (k = i; k < n; k++) A[j][k] -= f * A[i][k];
        b[j] -= f * b[i];
      }
    }
    for (i = n - 1; i >= 0; i--) {
      for (j = i + 1; j < n; j++) b[i] -= A[i][j] * b[j];
      b[i] /= A[i][i];
    }
    return b;
  }
  // Least-squares homography from -> to (points already scaled to about 1).
  function homography(from, to) {
    var N = [], r = [], i, j;
    for (i = 0; i < 8; i++) { N.push([0, 0, 0, 0, 0, 0, 0, 0]); r.push(0); }
    function add(row, v) { for (i = 0; i < 8; i++) { r[i] += row[i] * v; for (j = 0; j < 8; j++) N[i][j] += row[i] * row[j]; } }
    from.forEach(function (p, k) {
      var q = to[k];
      add([p[0], p[1], 1, 0, 0, 0, -q[0] * p[0], -q[0] * p[1]], q[0]);
      add([0, 0, 0, p[0], p[1], 1, -q[1] * p[0], -q[1] * p[1]], q[1]);
    });
    var h = solve(N, r);
    return h && h.concat([1]);
  }
  function apply(h, x, y) {
    var w = h[6] * x + h[7] * y + h[8];
    return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w];
  }
  function median(a) { var s = a.slice().sort(function (x, y) { return x - y; }); return s.length ? s[s.length >> 1] : NaN; }
  function mean(a) { return a.reduce(function (s, v) { return s + v; }, 0) / a.length; }
  function sd(a) { var m = mean(a); return Math.sqrt(a.reduce(function (s, v) { return s + (v - m) * (v - m); }, 0) / Math.max(1, a.length - 1)); }
  function wrap(d) { while (d > 180) d -= 360; while (d <= -180) d += 360; return d; }
  // Straight-line fit v = a + b*t
  function line(ts, vs) {
    var mt = mean(ts), mv = mean(vs), n = 0, d = 0;
    ts.forEach(function (t, i) { n += (t - mt) * (vs[i] - mv); d += (t - mt) * (t - mt); });
    var b = d ? n / d : 0;
    return { a: mv - b * mt, b: b };
  }
  // Curve fit, returns value and slope at t = 0
  function curve0(ts, vs) {
    var A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], r = [0, 0, 0];
    ts.forEach(function (t, k) {
      var p = [1, t, t * t];
      for (var i = 0; i < 3; i++) { r[i] += p[i] * vs[k]; for (var j = 0; j < 3; j++) A[i][j] += p[i] * p[j]; }
    });
    var s = solve(A, r);
    return s ? { v: s[0], slope: s[1] } : null;
  }

  // ---------- sub-pixel marker corners ----------
  function sampler(img) {
    var d = img.data, w = img.width, h = img.height;
    function g(x, y) { var i = (y * w + x) * 4; return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; }
    return function (x, y) {
      if (x < 0 || y < 0 || x >= w - 1 || y >= h - 1) return -1;
      var x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0;
      return (g(x0, y0) * (1 - fx) + g(x0 + 1, y0) * fx) * (1 - fy) + (g(x0, y0 + 1) * (1 - fx) + g(x0 + 1, y0 + 1) * fx) * fy;
    };
  }
  // Finds each black-to-white side exactly, fits a line to it, and crosses the lines.
  function refine(at, c, passes, wide) {
    for (var pass = 0; pass < passes; pass++) {
      var cx = 0, cy = 0, lines = [], i, k;
      for (i = 0; i < 4; i++) { cx += c[i][0] / 4; cy += c[i][1] / 4; }
      for (i = 0; i < 4; i++) {
        var a = c[i], b = c[(i + 1) % 4], ex = b[0] - a[0], ey = b[1] - a[1], L = Math.hypot(ex, ey);
        if (L < 8) return null;
        var nx = ey / L, ny = -ex / L, out = nx * ((a[0] + b[0]) / 2 - cx) + ny * ((a[1] + b[1]) / 2 - cy);
        if (out < 0) { nx = -nx; ny = -ny; out = -out; }
        // One marker square across is out/3, and the white border is about as wide.
        var reach = Math.max(2, out / 3 * (wide && pass === 0 ? 1.2 : 0.9)), pts = [];
        for (k = 0; k < 14; k++) {
          var t = 0.12 + 0.76 * k / 13, px = a[0] + ex * t, py = a[1] + ey * t, sw = 0, so = 0, prev = null;
          for (var o = -reach; o <= reach + 1e-6; o += 0.5) {
            var v = at(px + nx * o, py + ny * o);
            if (v < 0) { prev = null; continue; }
            if (prev !== null && v - prev > 1.5) { sw += v - prev; so += (v - prev) * (o - 0.25); }
            prev = v;
          }
          if (sw > 25) pts.push([px + nx * so / sw, py + ny * so / sw]);
        }
        if (pts.length < 7) return null;
        var ln = fitLine(pts);
        pts = pts.filter(function (p) { return Math.abs((p[0] - ln[0]) * -ln[3] + (p[1] - ln[1]) * ln[2]) < 1.2; });
        if (pts.length < 6) return null;
        lines.push(fitLine(pts));
      }
      var n = [];
      for (i = 0; i < 4; i++) { var q = cross(lines[(i + 3) % 4], lines[i]); if (!q) return null; n.push(q); }
      c = n;
    }
    return c;
  }
  function fitLine(p) {
    var mx = 0, my = 0, xx = 0, xy = 0, yy = 0;
    p.forEach(function (q) { mx += q[0] / p.length; my += q[1] / p.length; });
    p.forEach(function (q) { var x = q[0] - mx, y = q[1] - my; xx += x * x; xy += x * y; yy += y * y; });
    var th = 0.5 * Math.atan2(2 * xy, xx - yy);
    return [mx, my, Math.cos(th), Math.sin(th)];
  }
  function cross(a, b) {
    var d = a[2] * b[3] - a[3] * b[2];
    if (Math.abs(d) < 0.1) return null;
    var t = ((b[0] - a[0]) * b[3] - (b[1] - a[1]) * b[2]) / d;
    return [a[0] + a[2] * t, a[1] + a[3] * t];
  }

  // ---------- the tracker ----------
  // grab(x, y, w, h, scale) must return ImageData for that part of the current frame.
  function Tracker() {
    this.det = new root.AR.Detector({ dictionaryName: 'PUTTING', maxHammingDistance: 1 });
    this.resetSheet();
  }
  var T = Tracker.prototype;

  T.resetSheet = function () { this.map = null; this.sheetHist = []; this.resetSquare(); };
  T.resetSquare = function () { this.square = null; this.sqHist = []; this.last = null; this.resetPutt(); };
  T.resetPutt = function () { this.putter = []; this.ball = []; this.state = 'place'; this.launchT = 0; this.doneT = 0; this.address = null; };

  T._detect = function (grab, x, y, w, h, scale) {
    var img = grab(x, y, w, h, scale), at = sampler(img), out = [];
    this.det.detectImage(img.width, img.height, img.data).forEach(function (m) {
      var c = refine(at, m.corners.map(function (p) { return [p.x, p.y]; }), 2);
      if (c) out.push({ id: m.id, corners: c.map(function (p) { return [p[0] / scale + x, p[1] / scale + y]; }) });
    });
    return { list: out, at: at };
  };

  // Step 1: look for the floor sheet. Returns { found: n, progress: 0..1, done }
  T.findSheet = function (grab, W, H) {
    var self = this, by = {}, r = this._detect(grab, 0, 0, W, H, W > 800 ? 0.75 : 1);
    r.list.forEach(function (m) { if (m.id < 4) by[m.id] = m.corners; });
    var n = Object.keys(by).length;
    if (n < 4) { this.sheetHist = []; return { found: n, corners: by, progress: 0 }; }
    var flat = []; for (var i = 0; i < 4; i++) flat = flat.concat(by[i]);
    var hist = this.sheetHist, prev = hist[hist.length - 1];
    if (prev && flat.some(function (p, k) { return Math.hypot(p[0] - prev[k][0], p[1] - prev[k][1]) > 3; })) hist.length = 0;
    hist.push(flat);
    if (hist.length < 15) return { found: 4, corners: by, progress: hist.length / 15 };
    var avg = flat.map(function (_, k) { return [median(hist.map(function (f) { return f[k][0]; })), median(hist.map(function (f) { return f[k][1]; }))]; });
    var world = [], s = SHEET_MM / 2;
    SHEET.forEach(function (c) { world.push([c[0] - s, c[1] + s], [c[0] + s, c[1] + s], [c[0] + s, c[1] - s], [c[0] - s, c[1] - s]); });
    var nz = function (p) { return [(p[0] - W / 2) / H, (p[1] - H / 2) / H]; };
    var wn = world.map(function (p) { return [p[0] / 100, p[1] / 100]; }), inn = avg.map(nz);
    var toFloor = homography(inn, wn), toImg = homography(wn, inn), worst = 0;
    if (!toFloor || !toImg) { hist.length = 0; return { found: 4, corners: by, progress: 0 }; }
    inn.forEach(function (p, k) { var q = apply(toFloor, p[0], p[1]); worst = Math.max(worst, 100 * Math.hypot(q[0] - wn[k][0], q[1] - wn[k][1])); });
    if (worst > 4) { hist.length = 0; return { found: 4, corners: by, progress: 0, bent: true }; }
    this.map = {
      floor: function (x, y) { var q = apply(toFloor, (x - W / 2) / H, (y - H / 2) / H); return [q[0] * 100, q[1] * 100]; },
      image: function (x, y) { var q = apply(toImg, x / 100, y / 100); return [q[0] * H + W / 2, q[1] * H + H / 2]; }
    };
    this.camera = cameraSpot(toImg);
    self.resetSquare();
    return { found: 4, corners: by, progress: 1, done: true, camera: this.camera, fitMm: worst };
  };

  // Works out where the phone is from the floor map (assumes a normal, undistorted lens).
  function cameraSpot(h) {
    var a = [h[0], h[3], h[6]], b = [h[1], h[4], h[7]], c = [h[2], h[5], h[8]];
    var num = (b[0] * b[0] + b[1] * b[1]) - (a[0] * a[0] + a[1] * a[1]), den = a[2] * a[2] - b[2] * b[2], f2 = num / den;
    if (!(f2 > 0.2 && f2 < 9)) return null;
    var f = Math.sqrt(f2), A = [a[0] / f, a[1] / f, a[2]], B = [b[0] / f, b[1] / f, b[2]], C = [c[0] / f, c[1] / f, c[2]];
    var k = (Math.hypot(A[0], A[1], A[2]) + Math.hypot(B[0], B[1], B[2])) / 2;
    A = A.map(function (v) { return v / k; }); B = B.map(function (v) { return v / k; }); C = C.map(function (v) { return v / k; });
    var N = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]];
    var dot = function (p, q) { return p[0] * q[0] + p[1] * q[1] + p[2] * q[2]; };
    return { heightFt: Math.abs(dot(N, C)) / 3.048, backFt: dot(B, C) / 3.048, sideFt: -dot(A, C) / 3.048 };
  }

  T._pose = function (corners, t) {
    var m = this.map, f = corners.map(function (p) { return m.floor(p[0], p[1]); });
    var ux = (f[0][0] + f[1][0] - f[2][0] - f[3][0]) / 2, uy = (f[0][1] + f[1][1] - f[2][1] - f[3][1]) / 2; // sticker "forward"
    var rx = (f[1][0] + f[2][0] - f[0][0] - f[3][0]) / 2, ry = (f[1][1] + f[2][1] - f[0][1] - f[3][1]) / 2; // sticker "right"
    // Angle comes from the two side edges only. They run along the stroke, so motion blur leaves them
    // sharp; the front and back edges smear into the sticker's pattern and read up to 2 degrees off.
    var a1 = Math.atan2(ux, uy) * 180 / Math.PI;
    return {
      t: t, corners: corners, yaw: a1, size: Math.hypot(rx, ry), // width only: length stretches when the putter tilts
      x: (f[0][0] + f[1][0] + f[2][0] + f[3][0]) / 4, y: (f[0][1] + f[1][1] + f[2][1] + f[3][1]) / 4
    };
  };

  function P0(P, L) { return P || L; }

  // Brightness of the sticker along its forward direction, averaged across its middle.
  function stripe(at, m, x, y, zoom, pose, size, half) {
    var a = pose.yaw * Math.PI / 180, fx = Math.sin(a), fy = Math.cos(a), out = [];
    for (var u = -half; u <= half; u++) {
      var s = 0, n = 0;
      for (var v = -0.4; v <= 0.401; v += 0.1) {
        var q = m.image(pose.x + fx * u + fy * v * size, pose.y + fy * u - fx * v * size), g = at((q[0] - x) * zoom, (q[1] - y) * zoom);
        if (g >= 0) { s += g; n++; }
      }
      out.push(n > 4 ? s / n : NaN);
    }
    return out;
  }
  function boxBlur(a, b) {
    if (b < 1) return a;
    return a.map(function (_, i) {
      var s = 0, n = 0;
      for (var k = -b / 2; k <= b / 2 + 1e-6; k += 1) { var j = Math.min(a.length - 1, Math.max(0, i + k)), f = j | 0, c = Math.min(a.length - 1, f + 1); s += a[f] + (a[c] - a[f]) * (j - f); n++; }
      return s / n;
    });
  }

  // Follows the sticker from one frame to the next, even when it is a blur.
  // Along the stroke: slides a copy of the sticker's own light/dark pattern, blurred to match.
  // Across the stroke: finds the two side edges, which blur does not touch. Those give the angle.
  T._follow = function (at, x, y, zoom, g, t) {
    var m = this.map, size = this.square.size, R = 18, core = Math.round(size / 2 + 4), pose = { x: g.x, y: g.y, yaw: g.yaw }, width = size, fit = 0;
    for (var pass = 0; pass < 3; pass++) {
      var reach = pass ? 5 : R, sig = stripe(at, m, x, y, zoom, pose, size, core + reach), best = { c: -1 };
      for (var bi = 0; bi < this.blurs.length; bi++) {
        var tpl = this.blurs[bi], mid = (tpl.length - 1) / 2, cs = [];
        for (var sh = -reach; sh <= reach; sh++) {
          var sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0, n = 0;
          for (var u = -core; u <= core; u++) {
            var A = sig[u + sh + core + reach], B = tpl[mid + u];
            if (A !== A) continue;
            sa += A; sb += B; saa += A * A; sbb += B * B; sab += A * B; n++;
          }
          cs.push(n < core * 1.6 ? -1 : (sab - sa * sb / n) / Math.sqrt(Math.max(1e-6, (saa - sa * sa / n) * (sbb - sb * sb / n))));
        }
        for (var k = 0; k < cs.length; k++) if (cs[k] > best.c) {
          var l = cs[k - 1], h = cs[k + 1], d = l > -1 && h > -1 ? 0.5 * (l - h) / (l - 2 * cs[k] + h) : 0;
          best = { c: cs[k], sh: k - reach + (Math.abs(d) <= 1 ? d : 0) };
        }
      }
      if (best.c < 0.8) return null;
      fit = best.c;
      var a = pose.yaw * Math.PI / 180, fx = Math.sin(a), fy = Math.cos(a);
      pose.x += fx * best.sh; pose.y += fy * best.sh;
      var sides = [];
      for (var sd2 = -1; sd2 <= 1; sd2 += 2) {
        var us = [], es = [], span = pass ? 5 : 7;
        for (u = -0.36 * size; u <= 0.361 * size; u += 0.06 * size) {
          var sw = 0, so = 0, prev = null;
          for (var o = -span; o <= span; o += 0.5) {
            var off = sd2 * (size / 2 + o), q = m.image(pose.x + fx * u + fy * off, pose.y + fy * u - fx * off), v = at((q[0] - x) * zoom, (q[1] - y) * zoom);
            if (v < 0) { prev = null; continue; }
            if (prev !== null && v - prev > 1.5) { sw += v - prev; so += (v - prev) * (o - 0.25); }
            prev = v;
          }
          if (sw > 20) { us.push(u); es.push(so / sw); }
        }
        if (us.length < 7) return null;
        var ln = line(us, es), ku = [], ke = [];
        us.forEach(function (uu, i) { if (Math.abs(es[i] - ln.a - ln.b * uu) < 1) { ku.push(uu); ke.push(es[i]); } });
        if (ku.length < 6) return null;
        ln = line(ku, ke); sides.push([sd2 * ln.a, sd2 * ln.b]);
      }
      var lat = (sides[0][0] + sides[1][0]) / 2;
      pose.x += fy * lat; pose.y -= fx * lat;
      pose.yaw = wrap(pose.yaw + Math.atan((sides[0][1] + sides[1][1]) / 2) * 180 / Math.PI);
      width = size + sides[1][0] - sides[0][0];
    }
    if (Math.abs(width / size - 1) > 0.12) return null;
    var c = this._corners(pose, size);
    return { t: t, x: pose.x, y: pose.y, yaw: pose.yaw, size: width, corners: c, fit: fit };
  };
  T._corners = function (p, size) {
    var a = p.yaw * Math.PI / 180, fx = Math.sin(a), fy = Math.cos(a), h = size / 2, m = this.map;
    return [[-h, h], [h, h], [h, -h], [-h, -h]].map(function (c) { return m.image(p.x + fy * c[0] + fx * c[1], p.y - fx * c[0] + fy * c[1]); });
  };

  // Finds the putter sticker. Looks near where it should be first, so it keeps up at 60 fps.
  T._putter = function (grab, W, H, t) {
    var L = this.last, guess = null, i;
    if (L && t - L.t > 0.25) L = this.last = null;
    if (L) {
      var P = this.prev, dt = t - L.t, vx = 0, vy = 0;
      if (P && L.t - P.t < 0.08 && L.t > P.t) { vx = (L.corners[0][0] - P.corners[0][0]) / (L.t - P.t); vy = (L.corners[0][1] - P.corners[0][1]) / (L.t - P.t); }
      guess = L.corners.map(function (p) { return [p[0] + vx * dt, p[1] + vy * dt]; });
      if (this.square) {
        var k = P && L.t - P.t < 0.08 && L.t > P.t ? dt / (L.t - P.t) : 0;
        var g = { x: L.x + (L.x - P0(P, L).x) * k, y: L.y + (L.y - P0(P, L).y) * k, yaw: L.yaw };
        guess = this._corners(g, this.square.size);
      }
    }
    var x = 0, y = 0, w = W, h = H, scale = 1;
    if (!guess) {
      // Lost or first look: search only the floor around the ball, zoomed in enough to read the sticker.
      var m = this.map, box = [[-220, 230], [220, 230], [220, -430], [-220, -430]].map(function (p) { return m.image(p[0], p[1]); });
      var bx = box.map(function (p) { return p[0]; }), by = box.map(function (p) { return p[1]; });
      x = Math.max(0, Math.floor(Math.min.apply(null, bx))); y = Math.max(0, Math.floor(Math.min.apply(null, by)));
      w = Math.min(W, Math.ceil(Math.max.apply(null, bx))) - x; h = Math.min(H, Math.ceil(Math.max.apply(null, by))) - y;
      if (w < 24 || h < 24) return null;
      var a = m.image(-20, 0), b = m.image(20, 0);
      scale = Math.max(1, Math.min(2, 64 / Math.hypot(a[0] - b[0], a[1] - b[1])));
    } else {
      var xs = guess.map(function (p) { return p[0]; }), ys = guess.map(function (p) { return p[1]; });
      var side = Math.max(Math.max.apply(null, xs) - Math.min.apply(null, xs), 20), pad = side * 1.1;
      x = Math.max(0, Math.floor(Math.min.apply(null, xs) - pad)); y = Math.max(0, Math.floor(Math.min.apply(null, ys) - pad));
      w = Math.min(W - x, Math.ceil(side + 2 * pad)); h = Math.min(H - y, Math.ceil(Math.max.apply(null, ys) - Math.min.apply(null, ys) + 2 * pad));
      if (w < 24 || h < 24) { this.last = null; return null; }
      scale = side < 70 ? 2 : 1;
    }
    if (g) {
      var near = this._follow(sampler(grab(x, y, w, h, scale)), x, y, scale, g, t);
      if (near) { this.prev = this.last; this.last = near; return near; }
    }
    var r = this._detect(grab, x, y, w, h, scale), c = null;
    for (i = 0; i < r.list.length; i++) if (r.list[i].id === PUTTER_ID) c = r.list[i].corners;
    if (!c && guess) {
      // Too blurred to read the code: follow the black square's edges instead.
      c = refine(r.at, guess.map(function (p) { return [(p[0] - x) * scale, (p[1] - y) * scale]; }), 3, true);
      if (c) c = c.map(function (p) { return [p[0] / scale + x, p[1] / scale + y]; });
    }
    if (!c) return null;
    var pose = this._pose(c, t);
    if (this.square) pose = this._follow(sampler(grab(x, y, w, h, scale)), x, y, scale, pose, t) || pose;
    else { // still being squared: remember what the sticker looks like
      var half = Math.round(pose.size / 2 + 24); pose.look = stripe(sampler(grab(x, y, w, h, scale)), this.map, x, y, scale, pose, pose.size, half);
    }
    if (this.square && Math.abs(pose.size / this.square.size - 1) > 0.12) return null;
    this.prev = this.last; this.last = pose;
    return pose;
  };

  // Step 2: putter face flush on the line. Returns { seen, progress, done }
  T.squareFace = function (grab, W, H, t) {
    var p = this._putter(grab, W, H, t), h = this.sqHist;
    if (!p) { if (!this.last) h.length = 0; return { seen: false, progress: 0 }; }
    if (Math.abs(p.yaw) > 15) { h.length = 0; return { seen: true, turned: true, pose: p, progress: 0 }; }
    var prev = h[h.length - 1];
    if (prev && (Math.abs(wrap(p.yaw - prev.yaw)) > 2 || Math.hypot(p.x - prev.x, p.y - prev.y) > 2)) h.length = 0;
    h.push(p);
    if (h.length < 45) return { seen: true, pose: p, progress: h.length / 45 };
    var y0 = h[0].yaw;
    this.square = {
      yaw: y0 + mean(h.map(function (q) { return wrap(q.yaw - y0); })), size: mean(h.map(function (q) { return q.size; })),
      x: mean(h.map(function (q) { return q.x; })), y: mean(h.map(function (q) { return q.y; }))
    };
    var looks = h.slice(-25).map(function (q) { return q.look; }), len = Math.min.apply(null, looks.map(function (l) { return l.length; }));
    var look = []; for (var i = 0; i < len; i++) look.push(mean(looks.map(function (l) { return l[i + (l.length - len) / 2]; }).filter(function (v) { return v === v; })));
    // Copies of the pattern for each amount of blur and tilt (tilt makes it look longer or shorter).
    var blurs = this.blurs = [], c0 = (look.length - 1) / 2;
    [1, 0.94, 1.06, 1.12].forEach(function (st) {
      var l = look.map(function (_, i) { var j = Math.min(look.length - 1.001, Math.max(0, c0 + (i - c0) / st)), f = j | 0; return look[f] + (look[f + 1] - look[f]) * (j - f); });
      [0, 4, 8, 12, 16, 20, 25, 30].forEach(function (b) { blurs.push(boxBlur(l, b)); });
    });
    this.lift = this.square.size / PUTTER_MM; // sticker is nearer the camera than the floor, so it looks bigger
    this.steadiness = sd(h.map(function (q) { return wrap(q.yaw - y0); }));
    this.resetPutt();
    return { seen: true, pose: p, progress: 1, done: true, steadiness: this.steadiness };
  };

  // Finds a white ball in the lane in front of the putter.
  T._ball = function (grab, W, H, t, pose) {
    var m = this.map, front = pose ? this._face(pose)[1] + 8 : -40, lo = Math.max(front, -60), hi = 620, half = 130;
    var corners = [[-half, lo], [half, lo], [half, hi], [-half, hi]].map(function (p) { return m.image(p[0], p[1]); });
    var x0 = Infinity, y0 = Infinity, x1 = 0, y1 = 0;
    corners.forEach(function (p) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); });
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(W, Math.ceil(x1)); y1 = Math.min(H, Math.ceil(y1));
    if (x1 - x0 < 30 || y1 - y0 < 20) return null;
    var scale = Math.min(1, 320 / (x1 - x0)), img = grab(x0, y0, x1 - x0, y1 - y0, scale), d = img.data, w = img.width, h = img.height, n = w * h;
    var lum = this._lum && this._lum.length >= n ? this._lum : (this._lum = new Uint8Array(n)), histo = new Uint32Array(256), i;
    for (i = 0; i < n; i++) {
      var a = d[4 * i], b = d[4 * i + 1], c = d[4 * i + 2], mx = Math.max(a, b, c), mn = Math.min(a, b, c);
      lum[i] = mx - mn > 0.38 * mx ? mn : (a + 2 * b + c) >> 2; // coloured pixels (grass, mat) count as dark
      histo[lum[i]]++;
    }
    var acc = 0, med = 0, top = 255, k;
    for (k = 0; k < 256; k++) { acc += histo[k]; if (acc >= n / 2) { med = k; break; } }
    for (acc = 0, k = 255; k >= 0; k--) { acc += histo[k]; if (acc >= Math.max(12, n * 0.0008)) { top = k; break; } }
    if (top - med < 45) return null;
    var thr = med + 0.5 * (top - med), seen = new Uint8Array(n), stack = [], best = null, L = this.ball[this.ball.length - 1];
    for (i = 0; i < n; i++) {
      if (seen[i] || lum[i] < thr) continue;
      var area = 0, sx = 0, sy = 0, xa = w, xb = 0, ya = h, yb = 0;
      stack.push(i); seen[i] = 1;
      while (stack.length) {
        var q = stack.pop(), qx = q % w, qy = (q / w) | 0; area++; sx += qx; sy += qy;
        if (qx < xa) xa = qx; if (qx > xb) xb = qx; if (qy < ya) ya = qy; if (qy > yb) yb = qy;
        if (qx > 0 && !seen[q - 1] && lum[q - 1] >= thr) { seen[q - 1] = 1; stack.push(q - 1); }
        if (qx < w - 1 && !seen[q + 1] && lum[q + 1] >= thr) { seen[q + 1] = 1; stack.push(q + 1); }
        if (qy > 0 && !seen[q - w] && lum[q - w] >= thr) { seen[q - w] = 1; stack.push(q - w); }
        if (qy < h - 1 && !seen[q + w] && lum[q + w] >= thr) { seen[q + w] = 1; stack.push(q + w); }
      }
      if (area < 20) continue;
      var ix = x0 + (sx / area + 0.5) / scale, iy = y0 + (sy / area + 0.5) / scale, f = m.floor(ix, iy);
      if (Math.abs(f[0]) > half || f[1] < lo || f[1] > hi) continue;
      var e = m.floor(ix + 1, iy), mm = Math.hypot(e[0] - f[0], e[1] - f[1]), wide = (xb - xa + 1) / scale * mm, tall = (yb - ya + 1) / scale * mm;
      if (wide < 24 || wide > 62 || tall > 130 || tall < 20 || area < 0.45 * (xb - xa + 1) * (yb - ya + 1)) continue;
      var score = Math.abs(wide - BALL_MM) + (L && t - L.t < 0.3 ? 0.15 * Math.hypot(f[0] - L.x, f[1] - L.y) : 0.1 * Math.hypot(f[0], f[1] - 21));
      if (!best || score < best.score) best = { t: t, x: f[0], y: f[1], px: [ix, iy], r: (xb - xa + 1) / scale / 2, score: score };
    }
    return best;
  };

  // Things above the floor look farther away than they are. This slides them back to their true spot.
  T._drop = function (x, y, lift) {
    var c = this.camera, cx = c ? c.sideFt * 304.8 : 0, cy = c ? -c.backFt * 304.8 : -CAMERA.backFt * 304.8;
    return [cx + (x - cx) / lift, cy + (y - cy) / lift];
  };
  // Middle of the putter face, true mm.
  T._face = function (p, lift) {
    var a = wrap(p.yaw - this.square.yaw) * Math.PI / 180, o = this._drop(this.square.x, this.square.y, this.lift), q = this._drop(p.x, p.y, lift || this.lift);
    return [q[0] - o[0] * Math.cos(a) - o[1] * Math.sin(a), q[1] + o[0] * Math.sin(a) - o[1] * Math.cos(a)];
  };

  // Step 3: call for every frame. Returns { state, putter, ball, result? }
  // state: place (need ball and putter), ready, stroke, launched, done
  T.watch = function (grab, W, H, t) {
    var p = this._putter(grab, W, H, t), b = this._ball(grab, W, H, t, p || this.last), out = { putter: p, ball: b };
    if (p) this.putter.push(p);
    if (b) this.ball.push(b);
    while (this.putter.length && t - this.putter[0].t > 5) this.putter.shift();
    while (this.ball.length && t - this.ball[0].t > 5) this.ball.shift();

    if (this.state === 'done') {
      if (t - this.doneT > 1.5) this.resetPutt();
    } else if (this.state === 'launched') {
      var lb = this.ball[this.ball.length - 1];
      if (t - this.launchT > 0.7 || t - lb.t > 0.12 || lb.y > 580) {
        out.result = analyze(this);
        this.state = 'done'; this.doneT = t;
      }
    } else {
      var rec = this.putter.filter(function (q) { return t - q.t < 0.4; }), still = false;
      if (p && rec.length > 8 && t - rec[0].t > 0.3) {
        var ys = rec.map(function (q) { return q.y; }), xs = rec.map(function (q) { return q.x; });
        still = Math.max.apply(null, ys) - Math.min.apply(null, ys) < 4 && Math.max.apply(null, xs) - Math.min.apply(null, xs) < 4;
      }
      var face = p && this._face(p), lastBall = this.ball[this.ball.length - 1];
      if (still && lastBall && face[1] < lastBall.y + 15 && lastBall.y - face[1] < 90 && Math.abs(face[0] - lastBall.x) < 60) {
        this.state = 'ready';
        var calm = Math.max.apply(null, ys) - Math.min.apply(null, ys) < 1.5;
        if (calm || !this.address) this.address = { t: t, x: median(rec.map(function (q) { return q.x; })), y: median(rec.map(function (q) { return q.y; })), from: rec[0].t, yaw: rec[0].yaw + mean(rec.map(function (q) { return wrap(q.yaw - rec[0].yaw); })) };
      } else if (this.state === 'ready' && p && p.y < this.address.y - 15) this.state = 'stroke';
      if (this.state === 'stroke') {
        var rest = this._rest(), self = this;
        if (rest) {
          var away = this.ball.filter(function (q) { return q.t > self.address.t && q.y > rest.y + 30; });
          if (away.length >= 2) { this.state = 'launched'; this.launchT = away[0].t; }
        }
      }
    }
    out.state = this.state;
    return out;
  };

  // Where the ball sat: seen clearly while the putter is back.
  T._rest = function () {
    var a = this.address, self = this, back = {};
    this.putter.forEach(function (q) { if (q.t > a.t && self._face(q)[1] < self._face(a)[1] - 50) back[q.t] = 1; });
    var s = this.ball.filter(function (b) { return back[b.t]; }).slice(0, 12);
    return s.length < 3 ? null : { x: median(s.map(function (b) { return b.x; })), y: median(s.map(function (b) { return b.y; })), n: s.length };
  };

  // ---------- turn one stroke into numbers ----------
  function analyze(T) {
    var A = T.address, rest = T._rest(), sq = T.square;
    var high = (T.camera ? T.camera.heightFt : CAMERA.heightFt) * 304.8, ballLift = high / (high - BALL_MM / 2);
    rest = T._drop(rest.x, rest.y, ballLift); rest = { x: rest[0], y: rest[1] };
    var run = T.ball.map(function (b) { var q = T._drop(b.x, b.y, ballLift); return { t: b.t, x: q[0], y: q[1] }; }).filter(function (b) { return b.t > A.t && b.y > rest.y + 18 && b.y < rest.y + 480; });
    if (run.length < 3) return { error: 'The ball was only seen in ' + run.length + ' frames after impact.' };
    var by = line(run.map(function (b) { return b.t; }), run.map(function (b) { return b.y; }));
    if (by.b < 100) return { error: 'The ball did not roll toward the target.' };
    var ti = (rest.y - by.a) / by.b;
    var bx = line([rest.y, rest.y, rest.y].concat(run.map(function (b) { return b.y; })), [rest.x, rest.x, rest.x].concat(run.map(function (b) { return b.x; })));
    var stroke = T.putter.filter(function (q) { return q.t >= A.from && q.t < ti - 0.001; });
    // The last stretch before impact: at least 7 frames, so slower cameras still work.
    var near = stroke.slice(-Math.max(7, stroke.filter(function (q) { return q.t > ti - 0.11; }).length)).filter(function (q) { return q.t > ti - 0.26; });
    if (near.length < 4) return { error: 'The putter was only seen in ' + near.length + ' frames before impact.' };
    var tt = near.map(function (q) { return q.t - ti; });
    var yaw = line(tt, near.map(function (q) { return wrap(q.yaw - sq.yaw); }));
    var top = stroke.reduce(function (m, q) { return q.y < m.y ? q : m; });
    // The putter rises on the way back. Its apparent size at the top says how much; assume a smooth arc between.
    var turn = stroke.filter(function (q) { return Math.abs(q.t - top.t) < 0.06; });
    var topLift = Math.min(1.09, Math.max(T.lift, median(turn.map(function (q) { return q.size; })) / PUTTER_MM));
    function liftAt(q) { var f = (q.y - A.y) / (top.y - A.y); return T.lift + (topLift - T.lift) * f * f; }
    var faces = near.map(function (q) { return T._face(q, liftAt(q)); });
    // Path is the shape of the track (sideways against forward), so uneven frame timing can't bend it.
    var last = faces[faces.length - 1][1], hit = last + (tt.length ? -tt[tt.length - 1] : 0) * line(tt.slice(-3), faces.slice(-3).map(function (f) { return f[1]; })).b;
    var fx = curve0(faces.map(function (f) { return (f[1] - hit) / 100; }), faces.map(function (f) { return f[0]; })), fy = curve0(tt, faces.map(function (f) { return f[1]; }));
    var started = A.t;
    for (var i = 0; i < stroke.length; i++) if (stroke[i].y > A.y - 1.5 && stroke[i].t < top.t) started = stroke[i].t;
    var f0 = T._face(A), f1 = T._face(top, topLift), topYaw = mean(turn.map(function (q) { return wrap(q.yaw - sq.yaw); }));
    var addrFace = wrap(A.yaw - sq.yaw), path = Math.atan(fx.slope / 100) * 180 / Math.PI;
    return {
      face: yaw.a,                                       // deg, + = right of target
      path: path,                                        // deg, + = moving right
      faceToPath: yaw.a - path,
      start: Math.atan(bx.b) * 180 / Math.PI,            // deg, ball start direction
      faceAddress: addrFace,
      rotation: yaw.a - topYaw,          // deg the face turned from top to impact
      putterSpeed: fy.slope / 1000, // m/s
      ballSpeed: Math.hypot(1, bx.b) * (run.length > 7 ? curve0(run.map(function (b) { return b.t - ti; }), run.map(function (b) { return b.y; })).slope : by.b) / 1000,
      backLength: Math.hypot(f1[0] - f0[0], f1[1] - f0[1]),   // mm
      backTime: top.t - started, downTime: ti - top.t, tempo: (top.t - started) / (ti - top.t),
      strike: rest.x - fx.v,                             // mm, + = right of face middle
      frames: { putter: near.length, ball: run.length }, fps: (stroke.length - 1) / (stroke[stroke.length - 1].t - stroke[0].t)
    };
  }

  root.PuttingEngine = { Tracker: Tracker, CAMERA: CAMERA, SHEET: SHEET, SHEET_MM: SHEET_MM, PUTTER_MM: PUTTER_MM, PUTTER_ID: PUTTER_ID, sd: sd, mean: mean };
})(typeof window !== 'undefined' ? window : globalThis);
