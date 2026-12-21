/* Putting Lab: page code (PREVIEW). The measuring is done in putting-engine.js. */
(function () {
  'use strict';
  var E = window.PuttingEngine, $ = function (id) { return document.getElementById('pl-' + id); };
  var video = $('video'), draw = $('draw'), pen = draw.getContext('2d');
  var work = document.createElement('canvas'), ctx = work.getContext('2d', { willReadFrequently: true });
  var tracker = new E.Tracker(), stream = null, step = 'off', putts = [], times = [], lastT = 0, busyText = '', audio = null, lock = null, sample = false;

  // ---------- camera ----------
  function grab(x, y, w, h, s) {
    var cw = Math.max(1, Math.round(w * s)), ch = Math.max(1, Math.round(h * s));
    if (work.width !== cw || work.height !== ch) { work.width = cw; work.height = ch; }
    ctx.drawImage(video, x, y, w, h, 0, 0, cw, ch);
    return ctx.getImageData(0, 0, cw, ch);
  }
  function fail(text) { $('error').textContent = text; $('error').hidden = false; }

  async function start() {
    $('error').hidden = true;
    try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch (e) { /* no sound is fine */ }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return fail('This browser can’t use the camera. Open this page in Safari or Chrome on your phone.');
    if (!('requestVideoFrameCallback' in HTMLVideoElement.prototype)) return fail('This browser is too old to time the video frames. Update your phone, or use the latest Safari or Chrome.');
    $('start').disabled = true;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 60 } } });
      video.srcObject = stream;
      await video.play();
    } catch (e) {
      stopTracks();
      $('start').disabled = false;
      return fail(e.name === 'NotAllowedError' ? 'Camera access is blocked. Allow the camera for this site in your browser settings, then tap Start camera again.'
        : e.name === 'NotFoundError' ? 'No camera found. Open this page on your phone.' : 'The camera didn’t start. Close other apps that use it, then try again.');
    }
    $('start').disabled = false;
    if (sample) { sample = false; putts = []; showResults(); }
    stream.getVideoTracks()[0].addEventListener('ended', stop);
    $('intro').hidden = true; $('live').hidden = false;
    keepAwake();
    redo();
    times = []; lastT = 0;
    video.requestVideoFrameCallback(frame);
    $('live').scrollIntoView();
  }
  async function keepAwake() { try { lock = await navigator.wakeLock.request('screen'); } catch (e) { /* not supported */ } }
  function stopTracks() { if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; video.srcObject = null; }
  function stop() {
    step = 'off'; stopTracks();
    if (lock) { lock.release().catch(function () {}); lock = null; }
    $('live').hidden = true; $('intro').hidden = false;
  }
  function redo() { tracker.resetSheet(); step = 'sheet'; next(null); say('Step 1 of 3', 'Lay the sheet on your line', 'Put the printed sheet flat where the ball will go, arrow toward the target. All four black squares need to be in view.', 0); }

  function next(label, go) { $('next').hidden = !label; $('next').textContent = label || ''; $('next').onclick = go || null; }
  function say(a, b, c, p) {
    var key = a + b + c;
    if (key !== busyText) { busyText = key; $('step').textContent = a; $('do').textContent = b; $('tip').textContent = c; }
    $('bar').style.width = Math.round((p || 0) * 100) + '%';
  }
  function beep(f, len) {
    if (!audio) return;
    var o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = f; g.gain.setValueAtTime(0.25, audio.currentTime); g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + len);
    o.connect(g); g.connect(audio.destination); o.start(); o.stop(audio.currentTime + len);
  }

  // ---------- every frame ----------
  function frame(now, meta) {
    if (step === 'off') return;
    video.requestVideoFrameCallback(frame);
    var W = video.videoWidth, H = video.videoHeight, t = meta.captureTime ? meta.captureTime / 1000 : meta.mediaTime;
    if (!W || t <= lastT) { if (t < lastT - 1) lastT = 0; return; }
    lastT = t;
    times.push(t); while (times.length > 60) times.shift();
    if (draw.width !== W >> 1) { draw.width = W >> 1; draw.height = H >> 1; $('stage').style.aspectRatio = W + ' / ' + H; }
    pen.setTransform(0.5, 0, 0, 0.5, 0, 0); pen.clearRect(0, 0, W, H);
    if (W > H) { say('Step 1 of 3', 'Turn your phone upright', 'The camera needs the tall view to see your whole stroke.', 0); return; }
    if (step === 'sheet') sheet(W, H);
    else if (step === 'square') square(W, H, t);
    else if (step === 'putt') putt(W, H, t);
    if (times.length > 30 && times.length % 15 === 0 || Math.random() < 0.03) meter(W, H);
  }
  function meter(W, H) {
    if (times.length < 20) return;
    var fps = Math.round((times.length - 1) / (times[times.length - 1] - times[0]));
    $('meta').textContent = W + ' × ' + H + ', ' + fps + ' frames a second' + (fps < 45 ? '. Low frame rate: numbers will be rougher. Add light and close other apps.' : '');
  }

  function sheet(W, H) {
    var r = tracker.findSheet(grab, W, H);
    Object.keys(r.corners).forEach(function (k) { outline(r.corners[k], '#8fdc5a'); });
    if (!r.done) {
      say('Step 1 of 3', r.found === 4 ? 'Hold still' : 'Lay the sheet on your line',
        r.bent ? 'The sheet looks bent. Flatten the corners.' : r.found && r.found < 4 ? r.found + ' of 4 black squares found. Check that nothing covers them.' : 'Put the printed sheet flat where the ball will go, arrow toward the target. All four black squares need to be in view.', r.progress);
      return;
    }
    beep(700, 0.15);
    var c = r.camera, C = E.CAMERA, fix = [];
    if (c) {
      if (c.heightFt < C.heightRange[0]) fix.push('Raise the phone to about 3 feet (it’s at ' + c.heightFt.toFixed(1) + ').');
      if (c.heightFt > C.heightRange[1]) fix.push('Lower the phone to about 3 feet (it’s at ' + c.heightFt.toFixed(1) + ').');
      if (c.backFt < C.backRange[0]) fix.push('Move it back to about 3½ feet behind the sheet (it’s at ' + c.backFt.toFixed(1) + ').');
      if (c.backFt > C.backRange[1]) fix.push('Move it closer, about 3½ feet behind the sheet (it’s at ' + c.backFt.toFixed(1) + ').');
      if (Math.abs(c.sideFt) > 0.7) fix.push('Move it ' + (c.sideFt > 0 ? 'left' : 'right') + ' so it’s straight behind your line.');
    }
    if (!fix.length) return toSquare();
    step = 'spot';
    say('Step 1 of 3', 'Move the phone', fix.join(' '), 1);
    next('Check again', redo);
    var skip = document.createElement('button');
    skip.type = 'button'; skip.className = 'pl-link'; skip.textContent = 'Use it here anyway';
    skip.onclick = function () { skip.remove(); toSquare(); };
    $('next').after(skip);
    $('redo').addEventListener('click', function () { skip.remove(); }, { once: true });
    $('next').addEventListener('click', function () { skip.remove(); }, { once: true });
  }
  function toSquare() { next(null); step = 'square'; say('Step 2 of 3', 'Square your putter', SQUARE, 0); }
  var SQUARE = 'Leave the sheet down. Set the putter face flush on the thick line, with the middle of the face on the center line. Hold it still.';

  function square(W, H, t) {
    var r = tracker.squareFace(grab, W, H, t);
    if (r.pose) outline(r.pose.corners, '#8fdc5a');
    if (!r.done) return say('Step 2 of 3', r.turned ? 'Turn the sticker' : r.seen ? 'Hold still' : 'Square your putter', r.turned ? 'The sticker is sideways. Its arrow side should face the ball.' : SQUARE, r.progress);
    beep(700, 0.15);
    step = 'lift';
    say('Step 3 of 3', 'Take the sheet away', 'Don’t bump the phone. Put a ball where the lines crossed, then tap Ready.', 1);
    next('Ready to putt', function () { next(null); tracker.resetPutt(); step = 'putt'; });
  }

  var TEXT = {
    place: ['Set up to the ball', 'Rest the putter behind the ball and stay still until you hear the beep.'],
    ready: ['Putt when ready', 'Ball and putter found.'],
    stroke: ['Putt when ready', 'Ball and putter found.'],
    launched: ['Rolling', ''],
    done: ['Got it', 'Set up the next ball on the same spot.']
  };
  var was = '', problem = '';
  function putt(W, H, t) {
    var r = tracker.watch(grab, W, H, t);
    if (r.putter) outline(r.putter.corners, '#8fdc5a');
    if (r.ball) { pen.beginPath(); pen.arc(r.ball.px[0], r.ball.px[1], r.ball.r + 6, 0, 7); pen.strokeStyle = '#f5c542'; pen.lineWidth = 5; pen.stroke(); }
    if (r.state === 'ready' && was === 'place') { beep(1000, 0.2); problem = ''; }
    was = r.state;
    if (r.result) {
      if (r.result.error) { problem = r.result.error + ' Try that one again.'; beep(250, 0.4); }
      else { problem = ''; putts.push(r.result); showResults(); speak(r.result); }
    }
    var x = TEXT[r.state], tip = r.state === 'place' && r.putter && !r.ball ? 'I can see the putter but not the ball. Use a white ball on a darker surface.' : r.state === 'place' && r.ball && !r.putter ? 'I can see the ball but not the sticker. Make sure nothing covers it.' : x[1];
    say('Putt ' + (putts.length + (r.state === 'done' && !problem ? 0 : 1)), problem && r.state === 'done' ? 'Missed that one' : x[0], problem && (r.state === 'done' || r.state === 'place') ? problem : tip, r.state === 'place' ? 0 : 1);
  }
  function outline(c, color) {
    pen.beginPath(); c.forEach(function (p, i) { pen[i ? 'lineTo' : 'moveTo'](p[0], p[1]); }); pen.closePath();
    pen.strokeStyle = color; pen.lineWidth = 5; pen.stroke();
  }

  // ---------- results ----------
  function lefty() { return $('hand').value === 'L'; }
  function side(v) { return Math.abs(v) < 0.05 ? '0.0°' : Math.abs(v).toFixed(1) + '° ' + (v > 0 ? 'right' : 'left'); }
  function open(v) { return Math.abs(v) < 0.3 ? 'square' : (v > 0) !== lefty() ? 'open' : 'closed'; }
  function inOut(v) { return Math.abs(v) < 0.5 ? 'straight' : (v > 0) !== lefty() ? 'in to out' : 'out to in'; }
  function mph(v) { return (v * 2.23694).toFixed(1) + ' mph'; }
  function strike(v) { var a = Math.abs(v); return a < 4 ? 'Center' : ((v > 0) !== lefty() ? 'Toe' : 'Heel') + (a < 10 ? ', slightly' : ''); }
  function miss(p) { return Math.abs(120 * Math.tan(p.start * Math.PI / 180)); }

  function sentence(p) {
    if (Math.abs(p.start) < 0.3) return 'Started on line.';
    return 'Started ' + side(p.start) + '. On a straight 10-footer that finishes about ' + miss(p).toFixed(1) + ' inches ' + (p.start > 0 ? 'right' : 'left') + ' of center.';
  }
  function speak(p) {
    if (!$('voice').checked || !window.speechSynthesis) return;
    var f = Math.abs(p.face) < 0.3 ? 'Face square.' : 'Face ' + Math.abs(p.face).toFixed(1) + ' degrees ' + open(p.face) + '.';
    speechSynthesis.speak(new SpeechSynthesisUtterance(f + ' Tempo ' + p.tempo.toFixed(1) + ' to 1.'));
  }
  // Top view. Angles are drawn 4 times bigger so small ones can be seen.
  function picture(p) {
    var g = 4;
    return '<svg viewBox="0 0 300 300" role="img" aria-label="Top view of impact: face ' + side(p.face) + ', path ' + side(p.path) + ', ball started ' + side(p.start) + '">' +
      '<path d="M150 20V285" stroke="#9aa39b" stroke-width="2" stroke-dasharray="5 6"/>' +
      '<g transform="translate(150 180)">' +
      '<g transform="rotate(' + (p.path * g).toFixed(1) + ')"><path d="M0 92V22" stroke="#b7791f" stroke-width="5" stroke-linecap="round"/></g>' +
      '<g transform="rotate(' + (p.start * g).toFixed(1) + ' 0 -11)"><path d="M0 -24V-132M-8 -121 0 -134 8 -121" stroke="#1c211d" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>' +
      '<g transform="rotate(' + (p.face * g).toFixed(1) + ')"><path d="M-46 2H46V12L34 30H-34L-46 12Z" fill="#1A3E24"/></g>' +
      '<circle cy="-11" r="11" fill="#fff" stroke="#1c211d" stroke-width="2"/></g>' +
      '<g font-size="13" font-weight="600"><text x="12" y="24" fill="#1c211d">Ball start</text><text x="12" y="42" fill="#1A3E24">Putter face</text><text x="12" y="60" fill="#8a5a10">Putter path</text></g>' +
      '<text x="12" y="290" font-size="12" fill="#5b625c">Angles drawn 4x</text></svg>';
  }
  function item(k, v, s) { return '<div><dt>' + k + '</dt><dd>' + v + '<small>' + (s || '&nbsp;') + '</small></dd></div>'; }

  function showResults() {
    $('results').hidden = !putts.length;
    if (!putts.length) return;
    var p = putts[putts.length - 1];
    $('title').textContent = sample ? 'Sample putt (not yours)' : 'Last putt';
    $('last').innerHTML = '<div class="pl-last">' + picture(p) + '<div><p class="pl-say">' + sentence(p) + '</p><dl class="pl-nums">' +
      item('Face at impact', side(p.face), open(p.face)) + item('Putter path', side(p.path), inOut(p.path)) +
      item('Tempo', p.tempo.toFixed(1) + ' : 1', p.backTime.toFixed(2) + ' s back, ' + p.downTime.toFixed(2) + ' s down') +
      item('Backstroke', (p.backLength / 25.4).toFixed(1) + ' in', '') + item('Ball speed', mph(p.ballSpeed), 'putter ' + mph(p.putterSpeed)) +
      item('Face at address', side(p.faceAddress), open(p.faceAddress)) + item('Strike', strike(p.strike), 'estimate') + '</dl></div></div>';
    var cols = [['Face', 'face', side], ['Path', 'path', side], ['Start', 'start', side], ['Tempo', 'tempo', function (v) { return v.toFixed(1); }], ['Backstroke', 'backLength', function (v) { return (v / 25.4).toFixed(1) + ' in'; }], ['Ball speed', 'ballSpeed', mph]];
    var row = function (name, f, tag) { return '<tr><td>' + name + '</td>' + cols.map(function (c) { return '<td>' + f(c) + '</td>'; }).join('') + '</tr>'; };
    var vals = function (c) { return putts.map(function (q) { return q[c[1]]; }); };
    var spread = { face: '°', path: '°', start: '°' };
    $('session').innerHTML = '<div class="pl-scroll"><table class="pl-table"><thead><tr><th>Putt</th>' + cols.map(function (c) { return '<th>' + c[0] + '</th>'; }).join('') + '</tr></thead><tbody>' +
      putts.map(function (q, i) { return row(i + 1, function (c) { return c[2](q[c[1]]); }); }).reverse().join('') + '</tbody>' +
      (putts.length > 1 ? '<tfoot>' + row('Average', function (c) { return c[2](E.mean(vals(c))); }) +
        row('Varies by', function (c) { var s = E.sd(vals(c)); return '± ' + (spread[c[1]] ? s.toFixed(1) + '°' : c[2](s)); }) + '</tfoot>' : '') + '</table></div>';
  }
  function showSample() {
    sample = true;
    var base = { faceAddress: 0.4, rotation: -4, putterSpeed: 1.25, backTime: 0.62, downTime: 0.3, strike: 5 };
    putts = [[0.4, -0.6, 0.3, 2.0, 236, 2.02], [1.6, 0.4, 1.4, 2.1, 241, 2.05], [-0.3, -1.1, -0.4, 1.9, 229, 1.98], [1.1, 0.7, 1.0, 2.1, 233, 2.0]].map(function (v) {
      return Object.assign({}, base, { face: v[0], path: v[1], start: v[2], tempo: v[3], backLength: v[4], ballSpeed: v[5], downTime: 0.62 / v[3] });
    });
    showResults();
    $('results').scrollIntoView({ behavior: 'smooth' });
  }

  $('start').onclick = start; $('stop').onclick = stop; $('redo').onclick = redo; $('sample').onclick = showSample;
  $('hand').onchange = showResults;
  $('clear').onclick = function () { putts = []; sample = false; showResults(); };
  document.addEventListener('visibilitychange', function () { if (!document.hidden && stream) keepAwake(); });
})();
