// Practice: builds one practice session at a time. No page code here, so it can be tested
// on its own (open practice-engine.test.html in a browser). The page is practice.js.
//
// Caleb: the parts to edit are LIBRARY (drills), TESTS and LEVEL_SETTINGS, right below.
(function (root) {
  "use strict";

  // Places a golfer can practice.
  var BAY = "trackman", RANGE = "range", SHORT = "short_game", GREEN = "putting_green", HOME = "home";
  var ANY = [BAY, RANGE, SHORT, GREEN, HOME];
  var B = "beginner", I = "intermediate", A = "advanced";
  var ALL = [B, I, A];

  // =========================================================================
  // LEVEL_SETTINGS
  // COACH TO SET: every number here is a PLACEHOLDER, not a real standard.
  // Windows are the full size of the target. "goals" is the score to aim for on each test
  // (null = show no goal). Changing a window makes old and new scores harder to compare.
  // =========================================================================
  var LEVEL_SETTINGS = {
    beginner: {                       // COACH TO SET
      startWindowDeg: 5,              // start line, TrackMan: degrees left or right that still count
      startGateYds: 20,               // start line, no TrackMan: width of the gate 150 yards away (set by Caleb)
      curveSideYds: 20,               // curve, TrackMan: yards left or right that still count
      curveZoneYds: 40,               // curve, no TrackMan: full width of the target zone
      pressureZoneYds: 40,            // pressure, full shots: full width of the target zone
      goals: { contact_smash: null, contact_center: 4, start_window: 4, start_gate: 4, curve_window: 4, curve_zone: 4,
        speed: null, carry: null, wedge_spread: null, wedge_close: 3, chipping: 3, bunkers: 3, putting: 12,
        course_trackman: null, course_game: null, osvea: 6, pressure_shots: 3, pressure_putts: 3 }
    },
    intermediate: {                   // COACH TO SET
      startWindowDeg: 3, startGateYds: 10, curveSideYds: 15, curveZoneYds: 30, pressureZoneYds: 30,
      goals: { contact_smash: null, contact_center: 6, start_window: 6, start_gate: 6, curve_window: 6, curve_zone: 6,
        speed: null, carry: null, wedge_spread: null, wedge_close: 5, chipping: 5, bunkers: 5, putting: 16,
        course_trackman: null, course_game: null, osvea: 8, pressure_shots: 5, pressure_putts: 5 }
    },
    advanced: {                       // COACH TO SET
      startWindowDeg: 2, startGateYds: 5, curveSideYds: 10, curveZoneYds: 20, pressureZoneYds: 20,
      goals: { contact_smash: null, contact_center: 8, start_window: 8, start_gate: 8, curve_window: 8, curve_zone: 8,
        speed: null, carry: null, wedge_spread: null, wedge_close: 7, chipping: 7, bunkers: 7, putting: 20,
        course_trackman: null, course_game: null, osvea: 10, pressure_shots: 7, pressure_putts: 7 }
    }
  };

  // How weekly practice hours turn into sessions: how many a week, and how long each one is.
  // COACH TO SET: this split is a PLACEHOLDER. minutes must be 30, 45, 60 or 90.
  var WEEKLY_PLAN = [
    { hours: 1, name: "1 hour", sessions: 2, minutes: 30 },
    { hours: 2, name: "2 hours", sessions: 2, minutes: 60 },
    { hours: 3, name: "3 hours", sessions: 3, minutes: 60 },
    { hours: 4, name: "4 hours", sessions: 4, minutes: 60 },
    { hours: 5, name: "5 hours", sessions: 5, minutes: 60 },
    { hours: 6, name: "6 or more", sessions: 4, minutes: 90 }
  ];

  // Minutes per block. For 30 minutes there is no technique block.
  // When a session has no technique block, those minutes go to practice.
  var BLOCK_MINUTES = {
    30: { warmup: 6, technique: 0, practice: 15, test: 6, note: 3 },
    45: { warmup: 8, technique: 7, practice: 19, test: 7, note: 4 },
    60: { warmup: 10, technique: 10, practice: 25, test: 10, note: 5 },
    90: { warmup: 15, technique: 15, practice: 37, test: 15, note: 8 }
  };
  var MIN_PRACTICE = 10;   // a long test never squeezes game-like practice below this

  // =========================================================================
  // LIBRARY: every drill. DRAFT wording for Caleb to review.
  //   type    technique (one thing about the swing) or practice (game-like, every ball has a result)
  //   needs   the places where the drill works
  //   numbers true = also needs TrackMan or a launch monitor
  //   levels  who it suits
  // =========================================================================
  var LIBRARY = {
    warmup: [
      { id: "warm_full", name: "Get loose, then build up", type: "warmup", needs: [BAY, RANGE], levels: ALL,
        howTo: "Start with slow practice swings. Then hit easy half shots with a short club, and build up to full swings. Stop if anything hurts." },
      { id: "warm_short", name: "Small shots first", type: "warmup", needs: [SHORT], levels: ALL,
        howTo: "Roll a few putts to feel the speed of the green. Then hit easy chips to different spots. Don't aim at a hole yet." },
      { id: "warm_putt", name: "Feel the speed", type: "warmup", needs: [GREEN], levels: ALL,
        howTo: "Putt to the edge of the green from three different distances. No hole yet, only speed. Then make a few very short putts." },
      { id: "warm_home", name: "Loosen up at home", type: "warmup", needs: [HOME], levels: ALL,
        howTo: "Make sure you have room to swing. Turn slowly side to side, then make easy practice swings or roll a few short putts. Stop if anything hurts." }
    ],

    ball_striking: {
      contact: [
        { id: "contact_towel", name: "Miss the towel", type: "technique", needs: [BAY, RANGE, HOME], levels: ALL,
          howTo: "Lay a small towel flat on the ground, about one clubhead length behind the ball. Hit easy shots without touching the towel. If you touch it, make the next swing shorter and slower. At home, use a net." },
        { id: "contact_half", name: "Waist-high swings", type: "technique", needs: [BAY, RANGE, HOME], levels: [B, I],
          howTo: "Swing back to waist height and through to waist height. Listen for a clean click. Hit three clean ones in a row before you make the swing longer. At home, use a net." },
        { id: "contact_finish", name: "Pause at the finish", type: "technique", needs: [BAY, RANGE, HOME], levels: [I, A],
          howTo: "Hit three-quarter shots and hold your finish for three seconds. If you lose your balance, the next swing is slower. At home, use a net." },
        { id: "contact_three_clubs", name: "Three-club shuffle", type: "practice", needs: [BAY, RANGE, HOME], levels: ALL,
          howTo: "Pick a short, a middle and a long club. Change club after every ball. Score 1 point for each ball you hit in the middle of the face. Play rounds of 9 balls and try to beat your last round. At home, use a net." },
        { id: "contact_targets", name: "New target every ball", type: "practice", needs: [BAY, RANGE], levels: ALL,
          howTo: "Pick a new target and the right club for it before every ball. Score 2 points for solid contact that finishes near the target, 1 for solid contact only, 0 for a miss. Play 10 balls and write down your total." },
        { id: "contact_clean_run", name: "Clean run", type: "practice", needs: [BAY, RANGE, HOME], levels: ALL,
          howTo: "Change your swing length every ball: half, three-quarter, full. Count how many solid hits you get in a row. A miss sends you back to zero. Try to beat your longest run. At home, use a net." }
      ],
      start_line: [
        { id: "start_tracks", name: "Railroad tracks", type: "technique", needs: [BAY, RANGE], levels: ALL,
          howTo: "Lay one club on the ground pointing at your target, just outside the ball. Lay another where your toes go, so the two run side by side. Hit easy shots and watch only where each ball starts." },
        { id: "start_spot", name: "Spot in front", type: "technique", needs: [BAY, RANGE], levels: ALL,
          howTo: "Stand behind the ball and pick a mark on the ground a few feet in front of it, in line with your target. Aim the club at that mark. Swing easy and see if the ball starts over it." },
        { id: "start_call", name: "Call it: left, middle, right", type: "practice", needs: [BAY, RANGE], levels: ALL,
          howTo: "Before each ball, say where it will start: left, middle or right of your target. Change your call every time. Score 1 point when the ball starts where you said. Play 9 balls and try to beat your score." },
        { id: "start_gates", name: "Moving gates", type: "practice", needs: [BAY, RANGE], levels: ALL,
          howTo: "Pick two things in the distance to make a gate. Try to start the ball between them. Change the gate and the club after every ball. Score 1 point each time it starts inside. Play rounds of 9." },
        { id: "start_tee_shots", name: "First tee shots", type: "practice", needs: [BAY, RANGE], levels: ALL,
          howTo: "Picture six different holes. For each one, choose a club and a fairway, go through your full routine, and hit one ball. No second tries. Count how many started on your line." }
      ],
      curve: [
        { id: "curve_face_check", name: "Check the clubface", type: "technique", needs: [BAY, RANGE], levels: [B, I],
          howTo: "Swing back to waist height and stop. The front edge of the club should be close to the angle of your back. Fix it, then hit an easy shot from there. Watch if the ball curves less." },
        { id: "curve_both", name: "Curve it both ways", type: "technique", needs: [BAY, RANGE], levels: [I, A],
          howTo: "Hit three balls that curve left, three that curve right, then three as straight as you can. Change only one thing at a time so you learn what makes the ball curve." },
        { id: "curve_shrink", name: "Shrinking zone", type: "practice", needs: [BAY, RANGE], levels: ALL,
          howTo: "Pick a wide landing zone. Land two in a row inside it and make the zone smaller. Miss two in a row and make it bigger. Change club every ball. Note the smallest zone you reach." },
        { id: "curve_fairway_green", name: "Fairway, then green", type: "practice", needs: [BAY, RANGE], levels: ALL,
          howTo: "Hit a tee shot at a fairway you picture, then an approach shot at a green. That is one hole. Score 1 point for each ball that finishes inside. Play six holes, with new targets each time." },
        { id: "curve_call", name: "Call your curve", type: "practice", needs: [BAY, RANGE], levels: [I, A],
          howTo: "Before each ball, say which way it will curve and where it will land. Change the call every ball. Score 1 point for the right curve and 1 for the right spot. Play 9 balls." }
      ]
    },

    distance: {
      speed: [
        { id: "speed_gears", name: "Three gears", type: "technique", needs: [BAY, RANGE], numbers: true, levels: ALL,
          howTo: "Make one slow swing, one medium and one fast, keeping your balance each time. Check your club speed after each one. Rest between sets and stop if anything hurts." },
        { id: "speed_finish", name: "Swing to a full finish", type: "technique", needs: [BAY, RANGE], numbers: true, levels: ALL,
          howTo: "Hit easy drivers and turn all the way through until your chest faces the target. Hold it for three seconds. Then keep the same finish and swing a little faster." },
        { id: "speed_fast_fair", name: "Fast, then fairway", type: "practice", needs: [BAY, RANGE], numbers: true, levels: ALL,
          howTo: "Hit one ball as fast as you can in balance. Hit the next one into a fairway you picture. Score 1 point if the fast one beats your last fast one, and 1 if the other finds the fairway. Play five rounds, resting between them." },
        { id: "speed_only_fair", name: "Only fairways count", type: "practice", needs: [BAY, RANGE], numbers: true, levels: ALL,
          howTo: "Picture a new fairway for each ball. Your club speed only counts if the ball finishes in that fairway. Hit six balls and write down your best speed that counted. Then try to beat it." },
        { id: "speed_three_clubs", name: "Beat your number", type: "practice", needs: [BAY, RANGE], numbers: true, levels: ALL,
          howTo: "Pick three clubs and change after every ball. Keep track of your best speed with each one. Score 1 point every time you beat a best with a solid hit at your target." }
      ],
      carry: [
        { id: "carry_tempo", name: "Same swing, three times", type: "technique", needs: [BAY, RANGE], numbers: true, levels: ALL,
          howTo: "Use one club and a smooth swing. Count \"one\" going back and \"two\" coming through. Hit three balls with the same count and see how close the three carry numbers are. Carry is how far the ball flies before it lands." },
        { id: "carry_solid", name: "Smooth and solid", type: "technique", needs: [BAY, RANGE], numbers: true, levels: ALL,
          howTo: "Hit one ball at an easy pace and one at your normal pace. Compare the carry numbers. Find the pace that gives you a solid hit most often." },
        { id: "carry_guess", name: "Guess, then look", type: "practice", needs: [BAY, RANGE], numbers: true, levels: ALL,
          howTo: "Change club and target every ball. Before you look at the screen, guess how far it carried. Score 1 point when you are within 10 yards. Play 10 balls." },
        { id: "carry_random", name: "Random yardage", type: "practice", needs: [BAY, RANGE], numbers: true, levels: ALL,
          howTo: "Pick a random yardage you can reach. Choose the club, hit one ball and note how many yards off you were. New yardage every ball. After 9 balls, add up the misses. Lower is better." },
        { id: "carry_gaps", name: "Up and down the bag", type: "practice", needs: [BAY, RANGE], numbers: true, levels: ALL,
          howTo: "Hit one ball with each of four clubs, shortest to longest, each at its own target. Score 1 point each time a longer club carries farther than the one before. Then go back down the bag." }
      ]
    },

    short_game: {
      wedges: [
        { id: "wedge_clock", name: "Three swing lengths", type: "technique", needs: [BAY, RANGE, SHORT], levels: ALL,
          howTo: "Use one wedge. Swing back to your waist, then to your chest, then to your shoulders. Hit three balls with each and see how far they fly. Keep the same smooth pace every time." },
        { id: "wedge_shuffle", name: "Yardage shuffle", type: "practice", needs: [BAY, RANGE, SHORT], levels: ALL,
          howTo: "Pick three distances you have room for, such as 50, 75 and 100 yards. Change distance after every ball. Score 2 points if it lands very close, 1 if it would be on the green. Play 9 balls." },
        { id: "wedge_beat", name: "Beat the last one", type: "practice", needs: [BAY, RANGE, SHORT], levels: ALL,
          howTo: "Pick a target and hit one ball. Pick a new target for the next ball and try to finish closer to it than you did last time. Count how many times in a row you get closer." },
        { id: "wedge_holes", name: "Wedge holes", type: "practice", needs: [BAY, RANGE, SHORT], levels: ALL,
          howTo: "Play six short holes. Pick a new distance and wedge each time and hit only one ball. Inside about 15 feet is a birdie, on the green is a par, anything else is a bogey. Keep score." }
      ],
      chipping: [
        { id: "chip_towel", name: "Land it on the towel", type: "technique", needs: [SHORT], levels: ALL,
          howTo: "Lay a towel on the green where you want the ball to land. Put a little more weight on your front foot and brush the grass. Land five balls on the towel, then move it." },
        { id: "chip_nine", name: "Nine-hole chipping", type: "practice", needs: [SHORT], levels: ALL,
          howTo: "Drop one ball in nine different spots. Chip it, then putt until it's in. Two shots or fewer is a par. Keep your score for all nine." },
        { id: "chip_clubs", name: "Three clubs, one hole", type: "practice", needs: [SHORT], levels: ALL,
          howTo: "Chip to the same hole with three different clubs, one ball each. Then move to a new spot and a new hole. Score 1 point for the club that finishes closest and see which club wins." },
        { id: "chip_lies", name: "Good spot, bad spot", type: "practice", needs: [SHORT], levels: ALL,
          howTo: "Go back and forth between easy grass and thick grass, with a new hole each time. Score 1 point when the ball stops within one club length of the hole. Play 10 balls." }
      ],
      bunkers: [
        { id: "bunker_line", name: "Line in the sand", type: "technique", needs: [SHORT], levels: ALL,
          howTo: "Draw a line in the sand and make swings that start the splash on the line. No ball yet. When you hit the line three times in a row, put a ball just in front of it." },
        { id: "bunker_out", name: "Out in one", type: "practice", needs: [SHORT], levels: [B, I],
          howTo: "Drop one ball in a new spot each time. Score 1 point if it gets out and 2 if it stays on the green. Play 9 balls and try to beat your score." },
        { id: "bunker_three", name: "Short, middle, long", type: "practice", needs: [SHORT], levels: ALL,
          howTo: "Pick a short, a middle and a long target. Change target after every ball. Score 1 point when the ball finishes on the green near that target. Play 9 balls." },
        { id: "bunker_save", name: "Splash and putt", type: "practice", needs: [SHORT], levels: ALL,
          howTo: "Hit one bunker shot from a new spot, then putt until it's in. Three shots or fewer is a win. Play six holes and count your wins." }
      ],
      putting: [
        { id: "putt_gate", name: "Putter gate", type: "technique", needs: [GREEN, SHORT, HOME], levels: ALL,
          howTo: "Put two tees or coins on the ground, a little wider than your putter. Make short putts through the gate without touching them. At home, putt to a cup or a chair leg." },
        { id: "putt_eighteen", name: "One ball, new spot", type: "practice", needs: [GREEN, SHORT, HOME], levels: ALL,
          howTo: "Play nine holes with one ball. Start from a different distance each time and putt until it's in. Two putts is par. Keep your score and try to beat it." },
        { id: "putt_circle", name: "Around the hole", type: "practice", needs: [GREEN, SHORT, HOME], levels: ALL,
          howTo: "Pick four spots around the hole, about one big step away. Putt one ball from each spot. Make all four and take a step back. Miss one and stay there. Note how far back you get." },
        { id: "putt_lag", name: "Long putt, short putt", type: "practice", needs: [GREEN, SHORT], levels: ALL,
          howTo: "Hit one long putt to a new hole, then putt until it's in. Score 1 point for two putts, 2 for one putt, and take away 1 for three putts. Play nine holes." }
      ]
    },

    scoring: {
      course: [
        { id: "course_range", name: "Play a course on the range", type: "practice", needs: [BAY, RANGE], levels: ALL,
          howTo: "Picture a course you know. Hit the tee shot, then the approach shot you would have left. One ball each, no second tries. Score 1 point for every shot that would be safe. Play six holes." },
        { id: "course_wide", name: "Pick the safe side", type: "practice", needs: [BAY, RANGE], levels: ALL,
          howTo: "For each ball, pretend there is trouble on one side. Pick a target that leaves room for a miss. Change the club and the trouble side every ball. Score 1 point if you miss the trouble. Play 10 balls." },
        { id: "course_simple", name: "Choose the simple shot", type: "practice", needs: [SHORT], levels: ALL,
          howTo: "Drop a ball in a new spot. Name two shots you could play and choose the one you'd bet on. Hit it and putt out. Three shots or fewer is a win. Play nine spots." },
        { id: "course_leave", name: "Plan the next putt", type: "practice", needs: [GREEN, SHORT], levels: ALL,
          howTo: "Before each long putt, say where you want the ball to stop if it misses. Score 1 point if it stops there and 1 if you make the next one. New hole every time. Play nine holes." },
        { id: "course_plan", name: "Plan your next round", type: "practice", needs: [HOME], levels: ALL,
          howTo: "Draw or picture six holes you know. For each one, write the club, the target and the side to stay away from. Then find one hole where a safer plan could save you a shot." },
        { id: "course_replay", name: "Replay your last round", type: "practice", needs: [HOME], levels: ALL,
          howTo: "Think back to three holes that cost you shots. For each one, say what you chose and what you'd choose now. Score 1 point for each hole where a different choice would have helped." }
      ],
      osvea: [
        { id: "osvea_out_loud", name: "Five steps out loud", type: "practice", needs: ANY, levels: ALL,
          howTo: "Say each step as you do it: Options, Selection, Visualization, Execution, Acceptance. New target every ball. Score 1 point only if you did all five. Play 9 balls. At home, use putts or practice swings." },
        { id: "osvea_one_ball", name: "One ball, full routine", type: "practice", needs: ANY, levels: ALL,
          howTo: "Change the target and the club every time. Step away after each shot and start again from behind the ball. Score 1 point if you chose, pictured and committed before you moved. Play six shots." },
        { id: "osvea_let_go", name: "Let it go", type: "practice", needs: ANY, levels: ALL,
          howTo: "After every shot, good or bad, take three slow breaths and put the club away before the next one. Change targets each time. Score 1 point if you started the next shot with a clear head. Play six shots." }
      ],
      pressure: [
        { id: "pressure_finish", name: "Three to finish", type: "practice", needs: ANY, levels: ALL,
          howTo: "Pick three different targets. You have to hit all three in a row to finish. Miss one and start again from the first. Count how many tries it takes. At home, use putts." },
        { id: "pressure_one_chance", name: "One chance", type: "practice", needs: ANY, levels: ALL,
          howTo: "Picture the last hole of a round you care about. Go through your full routine and hit one shot. Rest for a minute, then pick a new shot. Score 1 point if you'd be happy with it. Play six shots." },
        { id: "pressure_points", name: "Win or lose points", type: "practice", needs: ANY, levels: ALL,
          howTo: "Start with 5 points. Pick a new target every ball. Hit it and win 1 point. Miss it and lose 1. Reach 10 and you win. Drop to zero and you start over." }
      ]
    }
  };

  // =========================================================================
  // TESTS: for each part, the versions in order. The first one that fits the place and the
  // TrackMan answer is used. Every key gets its own chart, so never reuse or rename a key.
  //   trackman  true = needs TrackMan or a launch monitor
  //   scoreFrom how the one charted number is made:
  //             { use: "field" } that field, { sum: [...] } added up, { average: [...] } the average
  //   minMinutes (optional) the shortest time the test really takes
  // howTo and note text is DRAFT for Caleb to review.
  // =========================================================================
  function outOf10(id, label) { return { id: id, label: label, kind: "int", min: 0, max: 10 }; }
  function number(id, label, min, max, places) { return { id: id, label: label, kind: "decimal", min: min, max: max, places: places || 0 }; }

  var TESTS = {
    contact: [
      { key: "contact_smash", trackman: true, needs: [BAY, RANGE], label: "Solid contact, 10 balls", unit: "smash factor", higherIsBetter: true, places: 2,
        fields: [number("average", "Average smash factor", 0.5, 1.6, 2)], scoreFrom: { use: "average" },
        howTo: function () { return "Hit 10 balls with one club. Use the same club every time you take this test. Then find the average Smash Factor on the screen. It shows how solid your hits were."; } },
      { key: "contact_center", trackman: false, needs: [BAY, RANGE, HOME], label: "Center hits", unit: "out of 10", higherIsBetter: true,
        fields: [outOf10("hits", "Hits in the center of the face")], scoreFrom: { use: "hits" },
        howTo: function () { return "Put foot spray or tape on the clubface so you can see each mark. Hit 10 balls with one club and count the marks in the center. Use the same club every time you take this test."; } }
    ],
    start_line: [
      { key: "start_window", trackman: true, needs: [BAY, RANGE], label: "Started on line", unit: "out of 10", higherIsBetter: true,
        fields: [outOf10("hits", "Balls that started on line")], scoreFrom: { use: "hits" },
        howTo: function (s) { return "Hit 10 balls at one target. After each ball, look at Launch Direction on the screen. It counts if the number is " + s.startWindowDeg + " degrees or less, left or right."; } },
      { key: "start_gate", trackman: false, needs: [RANGE], label: "Through the gate", unit: "out of 10", higherIsBetter: true,
        fields: [outOf10("hits", "Balls that started through the gate")], scoreFrom: { use: "hits" },
        howTo: function (s) { return "Pick two things about 150 yards away and about " + s.startGateYds + " yards apart. That is your gate. Hit 10 balls and count the ones that start between them, even if they curve later."; } }
    ],
    curve: [
      { key: "curve_window", trackman: true, needs: [BAY, RANGE], label: "Close to the target line", unit: "out of 10", higherIsBetter: true,
        fields: [outOf10("hits", "Balls that landed close to the line")], scoreFrom: { use: "hits" },
        howTo: function (s) { return "Hit 10 balls at one target. After each ball, look at Carry Side on the screen. That is how far left or right it landed. It counts if the number is " + s.curveSideYds + " yards or less."; } },
      { key: "curve_zone", trackman: false, needs: [RANGE], label: "Inside the target zone", unit: "out of 10", higherIsBetter: true,
        fields: [outOf10("hits", "Balls that landed in the zone")], scoreFrom: { use: "hits" },
        howTo: function (s) { return "Pick a landing zone about " + s.curveZoneYds + " yards wide. Hit 10 balls and count the ones that land inside it."; } }
    ],
    speed: [
      { key: "speed", trackman: true, needs: [BAY, RANGE], label: "Club speed, 5 swings", unit: "mph", higherIsBetter: true, places: 1,
        fields: [number("best", "Best club speed (mph)", 20, 160, 1), number("average", "Average club speed (mph)", 20, 160, 1)], scoreFrom: { use: "average" },
        howTo: function () { return "Hit 5 balls with your driver, resting between swings. Write down your best Club Speed and the average of all 5. Your score is the average."; } }
    ],
    carry: [
      { key: "carry", trackman: true, needs: [BAY, RANGE], label: "Carry, 5 balls", unit: "yards", higherIsBetter: true, places: 1,
        fields: [number("best", "Best carry (yards)", 5, 400, 1), number("average", "Average carry (yards)", 5, 400, 1)], scoreFrom: { use: "average" },
        howTo: function () { return "Hit 5 balls with one club. Use the same club every time you take this test. Write down your best Carry and the average of all 5. Your score is the average."; } }
    ],
    wedges: [
      { key: "wedge_spread", trackman: true, needs: [BAY, RANGE], label: "Wedge distance gap", unit: "yards apart", higherIsBetter: false, places: 1,
        fields: [number("y50", "Gap at 50 yards", 0, 100, 1), number("y75", "Gap at 75 yards", 0, 100, 1), number("y100", "Gap at 100 yards", 0, 100, 1)],
        scoreFrom: { average: ["y50", "y75", "y100"] },
        howTo: function () { return "Hit 3 balls each to 50, 75 and 100 yards. For each distance, take your longest Carry minus your shortest. That is the gap. Your score is the average gap, and lower is better."; } },
      { key: "wedge_close", trackman: false, needs: [RANGE, SHORT], label: "Wedges inside 15 feet", unit: "out of 10", higherIsBetter: true,
        fields: [outOf10("hits", "Balls inside 15 feet")], scoreFrom: { use: "hits" },
        howTo: function () { return "Hit 10 wedge shots to a target. Count the ones that finish within 15 feet, which is about five big steps. Use the same distances every time you take this test."; } }
    ],
    chipping: [
      { key: "chipping", trackman: false, needs: [SHORT], label: "Chip and one putt", unit: "out of 10", higherIsBetter: true,
        fields: [outOf10("hits", "Times you needed only one chip and one putt")], scoreFrom: { use: "hits" },
        howTo: function () { return "Chip one ball from 10 different spots, then putt it. Count the times you were done in one chip and one putt or better."; } }
    ],
    bunkers: [
      { key: "bunkers", trackman: false, needs: [SHORT], label: "Bunker shots inside 10 feet", unit: "out of 10", higherIsBetter: true,
        fields: [outOf10("hits", "Balls on the green, inside 10 feet")], scoreFrom: { use: "hits" },
        howTo: function () { return "Hit 10 bunker shots to one hole. Count the ones that stop on the green within 10 feet of it, which is about three big steps."; } }
    ],
    putting: [
      { key: "putting", trackman: false, needs: [GREEN, SHORT, HOME], label: "Putts made", unit: "out of 30", higherIsBetter: true,
        fields: [outOf10("ft3", "Made from 3 feet, out of 10"), outOf10("ft6", "Made from 6 feet, out of 10"), outOf10("ft10", "Made from 10 feet, out of 10")],
        scoreFrom: { sum: ["ft3", "ft6", "ft10"] },
        howTo: function () { return "Hit 10 putts from 3 feet, 10 from 6 feet and 10 from 10 feet. Count how many you make from each."; } }
    ],
    course: [
      { key: "course_trackman", trackman: true, needs: [BAY], minMinutes: 30, label: "9 holes on TrackMan", unit: "to par", higherIsBetter: false,
        fields: [{ id: "score", label: "Your 9-hole score", kind: "topar", min: -9, max: 36 }], scoreFrom: { use: "score" },
        howTo: function () { return "Play 9 holes on a TrackMan course. Pick a safe target on every shot. Use the same course and tees each time, so your scores compare."; } },
      { key: "course_game", trackman: false, needs: ANY, label: "The Selection Game", unit: "to par", higherIsBetter: false,
        fields: [{ id: "score", label: "Your Selection Game score", kind: "topar", min: -18, max: 36 }], scoreFrom: { use: "score" },
        howTo: function () { return "Play one 9-hole round of The Selection Game on this website. You'll find it under Mental in the menu. Then come back and enter your score."; } }
    ],
    osvea: [
      { key: "osvea", trackman: false, needs: ANY, label: "Full routines", unit: "out of 10", higherIsBetter: true,
        fields: [outOf10("hits", "Shots with all five steps")], scoreFrom: { use: "hits" },
        howTo: function () { return "Hit 10 shots, each at a new target. Count only the shots where you did all five steps: Options, Selection, Visualization, Execution, Acceptance. Where the ball goes doesn't matter. At home, use putts or practice swings."; } }
    ],
    pressure: [
      { key: "pressure_shots", trackman: false, needs: [BAY, RANGE], label: "Longest streak, full shots", unit: "in a row", higherIsBetter: true,
        fields: [{ id: "streak", label: "Most in a row", kind: "int", min: 0, max: 50 }], scoreFrom: { use: "streak" },
        howTo: function (s) { return "Pick a target zone about " + s.pressureZoneYds + " yards wide. Each time you land one inside, change to the next longer club. Miss and go back to your shortest club. Your score is the most you hit in a row."; } },
      { key: "pressure_putts", trackman: false, needs: [GREEN, SHORT, HOME], label: "Longest streak, putts", unit: "in a row", higherIsBetter: true,
        fields: [{ id: "streak", label: "Most makes in a row", kind: "int", min: 0, max: 50 }], scoreFrom: { use: "streak" },
        howTo: function () { return "Start 2 feet from the hole. Each time you make it, move back 1 foot. Miss and go back to 2 feet. Your score is the most you make in a row."; } }
    ]
  };

  // ---------- Names shown on the page ----------
  var GOALS = [
    { id: "ball_striking", name: "Ball striking", parts: [
      { id: "contact", name: "Contact", about: "Hit it solid" }, { id: "start_line", name: "Start line", about: "Start it where you aim" }, { id: "curve", name: "Curve", about: "Control how it bends" }] },
    { id: "distance", name: "Distance", parts: [
      { id: "speed", name: "Speed", about: "Swing faster" }, { id: "carry", name: "Carry", about: "Fly it farther" }] },
    { id: "short_game", name: "Short game", parts: [
      { id: "wedges", name: "Wedge distances", about: "Hit the right yardage" }, { id: "chipping", name: "Chipping", about: "Get it close" },
      { id: "bunkers", name: "Bunkers", about: "Get out of the sand" }, { id: "putting", name: "Putting", about: "Make more putts" }] },
    { id: "scoring", name: "Scoring", parts: [
      { id: "course", name: "Course management", about: "Make smart choices" }, { id: "osvea", name: "OSVEA routine", about: "Same five steps every shot" },
      { id: "pressure", name: "Pressure", about: "Play well when it counts" }] }
  ];
  var PLACES = [
    { id: BAY, name: "TrackMan bay" }, { id: RANGE, name: "Driving range" }, { id: SHORT, name: "Short game area" },
    { id: GREEN, name: "Putting green" }, { id: HOME, name: "Home" }
  ];
  var LEVELS = [{ id: B, name: "Beginner" }, { id: I, name: "Intermediate" }, { id: A, name: "Advanced" }];
  var MINUTES = [30, 45, 60, 90];

  // ---------- Helpers ----------
  function byId(list, id) { return list.filter(function (x) { return x.id === id; })[0] || null; }
  function has(list, x) { return list.indexOf(x) !== -1; }
  function weekPlan(hours) { return WEEKLY_PLAN.filter(function (w) { return w.hours === Number(hours); })[0] || null; }
  function goalOf(id) { return byId(GOALS, id); }
  function partOf(goal, part) { var g = goalOf(goal); return g && byId(g.parts, part); }
  function usesTrackman(input) { return input.place === BAY || input.trackman === true; }   // a TrackMan bay always has one

  function fitting(goal, part, type, input) {
    return LIBRARY[goal][part].filter(function (d) {
      return d.type === type && has(d.needs, input.place) && has(d.levels, input.level) && (!d.numbers || usesTrackman(input));
    });
  }

  // Turns a TESTS entry into the test a session carries: plain data, so it can be saved.
  function makeTest(t, level) {
    var s = LEVEL_SETTINGS[level], goal = s.goals[t.key];
    return { key: t.key, label: t.label, unit: t.unit, higherIsBetter: t.higherIsBetter, places: t.places || 0,
      goal: goal === undefined ? null : goal, howTo: t.howTo(s), fields: t.fields.map(function (f) { return Object.assign({}, f); }),
      scoreFrom: JSON.parse(JSON.stringify(t.scoreFrom)) };
  }
  function testByKey(key, level) {
    var found = null;
    Object.keys(TESTS).forEach(function (part) {
      TESTS[part].forEach(function (t) { if (t.key === key) found = t; });
    });
    return found && LEVEL_SETTINGS[level] ? makeTest(found, level) : null;
  }

  // Block minutes for this session, or null when the test needs more time than there is.
  function timesFor(input, hasTechnique, test) {
    var m = Object.assign({}, BLOCK_MINUTES[input.minutes]);
    if (!hasTechnique) { m.practice += m.technique; m.technique = 0; }
    var extra = Math.max(0, (test.minMinutes || 0) - m.test);
    if (extra && m.practice - extra < MIN_PRACTICE) return null;
    m.test += extra; m.practice -= extra;
    return m;
  }

  // Places where this part has both a drill and a test (with or without TrackMan).
  function placesFor(goal, part) {
    return PLACES.map(function (p) { return p.id; }).filter(function (place) {
      return [true, false].some(function (tm) {
        return ALL.every(function (lv) { return !problem({ goal: goal, part: part, minutes: 60, place: place, trackman: tm, level: lv }); });
      });
    });
  }

  // "" when a session can be built, or a friendly sentence saying what to change.
  function problem(input) {
    if (!goalOf(input.goal)) return "Choose a goal.";
    if (!partOf(input.goal, input.part)) return "Choose what to work on.";
    if (!BLOCK_MINUTES[input.minutes]) return "Choose how long you have.";
    if (!byId(PLACES, input.place)) return "Choose where you'll practice.";
    if (!has(ALL, input.level)) return "Choose your level.";
    if (input.goal === "distance" && !usesTrackman(input)) {
      return "Distance practice needs TrackMan or a launch monitor, so you can see your numbers. Try Ball striking instead.";
    }
    if (!fitting(input.goal, input.part, "practice", input).length || !pickTest(input)) {
      return partOf(input.goal, input.part).name + " doesn't work there. Choose another place.";
    }
    return "";
  }

  function pickTest(input) {
    var technique = wantsTechnique(input);
    return TESTS[input.part].filter(function (t) {
      return has(t.needs, input.place) && (!t.trackman || usesTrackman(input)) && timesFor(input, technique, t);
    })[0] || null;
  }
  // Which of the golfer's places to use for this session, or "" if none works.
  // It stays with places that give the same (first choice) test, so the scores keep comparing,
  // and takes turns between those.
  function pickPlace(input, places) {
    var fits = places.map(function (place) {
      var at = Object.assign({}, input, { place: place });
      return problem(at) ? null : { place: place, rank: TESTS[input.part].indexOf(pickTest(at)) };
    }).filter(Boolean);
    var best = Math.min.apply(null, fits.map(function (f) { return f.rank; }));
    fits = fits.filter(function (f) { return f.rank === best; });
    return fits.length ? fits[Math.floor(input.turn || 0) % fits.length].place : "";
  }
  function wantsTechnique(input) {
    return input.goal !== "scoring" && BLOCK_MINUTES[input.minutes].technique > 0 && fitting(input.goal, input.part, "technique", input).length > 0;
  }

  // ---------- Build a session ----------
  // input: { goal, part, minutes, place, trackman, level, turn }
  //   turn (optional) = how many sessions they have done on this part. It rotates the drills,
  //   so two sessions in a row aren't the same. The same input always gives the same session.
  function buildSession(input) {
    var wrong = problem(input);
    if (wrong) return { error: wrong, suggest: input.goal === "distance" && byId(PLACES, input.place) && !usesTrackman(input) ? "ball_striking" : null };

    var turn = Math.max(0, Math.floor(input.turn || 0));
    var chosen = pickTest(input), test = makeTest(chosen, input.level);
    var technique = wantsTechnique(input) ? fitting(input.goal, input.part, "technique", input) : [];
    var m = timesFor(input, technique.length > 0, chosen);
    var blocks = [];
    function add(type, minutes, id, title, howTo) { blocks.push({ type: type, minutes: minutes, drillId: id, title: title, howTo: howTo }); }
    function addDrill(type, minutes, d) { add(type, minutes, d.id, d.name, d.howTo); }

    addDrill("warmup", m.warmup, LIBRARY.warmup.filter(function (w) { return has(w.needs, input.place); })[0]);
    if (technique.length) addDrill("technique", m.technique, technique[turn % technique.length]);

    // One game per session (Caleb, 2026-12-27): one thing to play and one test to save, nothing more.
    // The turn picks a different game next time.
    var games = fitting(input.goal, input.part, "practice", input);
    addDrill("practice", m.practice, games[turn % games.length]);

    add("test", m.test, test.key, test.label, test.howTo);
    add("note", m.note, "note", "Write it down", "Tap the good habits you did today. Then write down your best shot.");
    return { blocks: blocks, test: test };
  }

  // ---------- Test results ----------
  function round(n, places) { var k = Math.pow(10, places || 0); return Math.round((n + Number.EPSILON) * k) / k; }

  // raw = what was typed, by field id. Gives { result, score } or { error, field }.
  function readResult(test, raw) {
    var result = {}, bad = null;
    test.fields.forEach(function (f) {
      if (bad) return;
      var text = String(raw[f.id] === undefined || raw[f.id] === null ? "" : raw[f.id]).trim().replace(",", ".");
      if (text === "") { bad = { field: f.id, error: "Fill in: " + f.label + "." }; return; }
      var ok = f.kind === "decimal" ? /^\d+(\.\d+)?$/.test(text) : /^-?\d+$/.test(text), n = Number(text);
      if (!ok || n < f.min || n > f.max) {
        bad = { field: f.id, error: f.label + ": enter a " + (f.kind === "decimal" ? "" : "whole ") + "number from " + f.min + " to " + f.max + "." };
        return;
      }
      result[f.id] = f.kind === "decimal" ? round(n, f.places) : n;
    });
    if (!bad && result.best !== undefined && result.average !== undefined && result.average > result.best) {
      bad = { field: "average", error: "Your average can't be higher than your best. Check the two numbers." };
    }
    return bad || { result: result, score: scoreFrom(test, result) };
  }
  function scoreFrom(test, result) {
    var how = test.scoreFrom, list = how.use ? [how.use] : how.sum || how.average;
    var total = list.reduce(function (n, id) { return n + result[id]; }, 0);
    return round(how.average ? total / list.length : total, test.places);
  }
  function scoreText(test, score) {
    var n = Number(score);
    if (test.unit === "to par") return n === 0 ? "Even par" : (n > 0 ? n + " over par" : -n + " under par");
    return n.toFixed(test.places) + " " + test.unit;
  }

  var api = {
    LIBRARY: LIBRARY, TESTS: TESTS, LEVEL_SETTINGS: LEVEL_SETTINGS, BLOCK_MINUTES: BLOCK_MINUTES, WEEKLY_PLAN: WEEKLY_PLAN, weekPlan: weekPlan,
    GOALS: GOALS, PLACES: PLACES, LEVELS: LEVELS, MINUTES: MINUTES,
    goalOf: goalOf, partOf: partOf, usesTrackman: usesTrackman, placesFor: placesFor, pickPlace: pickPlace, problem: problem,
    buildSession: buildSession, testByKey: testByKey, readResult: readResult, scoreText: scoreText
  };
  root.PracticeEngine = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
