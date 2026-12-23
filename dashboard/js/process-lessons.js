// The Process (OSVEA): lesson text and quiz questions.
// DRAFT wording for Caleb to review. Change any text here; the page that shows it is learning.js.
// Source: Caleb's "OSVEA Research" document and player handbook. OSVEA was created by Iain Highfield.
//
// Each question: q = question, a = answers, c = position of the right answer (0 is first), why = explanation.
window.PROCESS_MODULE = {
  id: "process",
  title: "The Process",
  lead: "Five steps you run on every shot, from tee balls to tap-ins. Learn them one at a time, then put them together.",
  credit: "OSVEA was created by performance coach Iain Highfield.",
  passMark: 8,
  lessons: [
    {
      id: "start",
      badge: "1",
      title: "Why process beats score",
      mins: 4,
      big: "You can't control your score. You can control how you play each shot.",
      body:
        "<p>Ever hit it great on the range, then lose it on the first tee? Your swing didn't disappear on the drive over. Something got in its way.</p>" +
        '<p class="ln-formula">Performance = Potential &minus; Interference</p>' +
        "<p><strong>Potential</strong> is the skill you've built in practice. <strong>Interference</strong> is doubt, fear, overthinking and worrying about your score. On the course, your job is to turn down the interference.</p>" +
        "<h3>Outcome or process?</h3>" +
        "<p>An <strong>outcome</strong> is what happens: your score, a lucky bounce, a lip-out. Your <strong>process</strong> is what you do on purpose: your target, your routine, your breathing. Put your attention there.</p>" +
        "<h3>Find Point X</h3>" +
        "<p>Your energy level matters too. Too low and you get sloppy. Too high and you get tight and quick. The sweet spot in the middle is <strong>Point X</strong>. The Process helps you get there and stay there.</p>",
      activities: ["sort", "curve"],
      course: "Before your next round, pick one process goal, such as \"I'll choose a clear target on every shot.\" After the round, grade that goal before you add up your score.",
      quiz: [
        { q: "Which of these is a process goal?", a: ["Shoot under 80", "Beat your playing partner", "Pick a clear target on every shot", "Make four birdies"], c: 2,
          why: "You fully control picking a target. The other three also depend on bounces, putts and other players." },
        { q: "In \"Performance = Potential − Interference\", what is interference?", a: ["Doubt, fear and worry about the score", "Wind and rain", "A lack of practice", "Slow play in front of you"], c: 0,
          why: "Interference is the noise in your own head. It hides skill you already have." },
        { q: "Your heart is racing and you're squeezing the club. Where are you on the curve?", a: ["Too low. Do some jumping jacks", "Right at Point X. Keep going", "Too high. Slow your breathing down"], c: 2,
          why: "Tight and fast means you've gone past Point X. Slow belly breaths help bring you back." }
      ]
    },
    {
      id: "options",
      badge: "O",
      title: "Options",
      mins: 4,
      big: "Observe first. Then list two or three shots that could work.",
      body:
        "<p>Stand behind the ball, before you touch a club. Good players don't guess here. They gather facts, and the facts show them their options.</p>" +
        "<h3>The 5-point check</h3>" +
        "<ol><li><strong>Lie.</strong> Is the ball sitting up, sitting down or buried? Is your stance flat or on a slope?</li>" +
        "<li><strong>Wind and air.</strong> Look at the treetops, because that's where your ball will fly. Is the shot uphill or downhill?</li>" +
        "<li><strong>True distance.</strong> Start with the yardage, then adjust it for wind, slope and lie.</li>" +
        "<li><strong>Danger and safe miss.</strong> Where can't you go? Where is a miss still okay?</li>" +
        "<li><strong>Two or three shots.</strong> For example: a high soft one, a low runner, or your stock shot to the middle of the green.</li></ol>",
      activities: ["observe"],
      course: "On your next nine holes, say all five checks out loud before you pull a club. It feels slow at first. It gets quick.",
      quiz: [
        { q: "Where is the best place to read the wind for a full iron shot?", a: ["The grass at your feet", "The treetops", "The flag on the last green", "Your shirt sleeve"], c: 1,
          why: "Trees and mounds can block the wind at ground level. Your ball flies up where the treetops are." },
        { q: "The pin is 140 yards away, uphill and into the wind. How does it play?", a: ["Longer than 140", "Exactly 140", "Shorter than 140"], c: 0,
          why: "Uphill and into the wind both add yards, so you need more club than the number says." },
        { q: "When should you go through the 5-point check?", a: ["Over the ball", "After a bad shot", "Only in tournaments", "Behind the ball, before you pull a club"], c: 3,
          why: "All the thinking happens behind the ball. Once you step in, the thinking is done." }
      ]
    },
    {
      id: "selection",
      badge: "S",
      title: "Selection",
      mins: 4,
      big: "One club. One shot. One target. Then the debate is over.",
      body:
        "<p>You have two or three options. Now choose one, and choose the simplest shot you can hit with confidence.</p>" +
        "<h3>Ask the 10-shot question</h3>" +
        "<p>\"If I hit 10 shots here, where is the widest, safest spot, so almost none of them end up in big trouble?\"</p>" +
        "<p>Nobody hits it in the same place every time. Your shots land in a <strong>spread</strong>. A smart target fits the whole spread, not only your best one.</p>" +
        "<h3>The commitment rule</h3>" +
        "<p>When your hand pulls the club, the decision is made. If you're over the ball and still stuck between a 7-iron and an 8-iron, <strong>step back and start again</strong>. Even a little doubt can make you slow down or steer the swing.</p>",
      activities: ["spread"],
      course: "For one round, aim at the middle of the green on every approach shot. Count how many times you're putting next.",
      quiz: [
        { q: "What are the three things you commit to?", a: ["Grip, stance and posture", "One club, one shot and one target", "Tempo, turn and finish", "Birdie, par or bogey"], c: 1,
          why: "Club, shot and target. If you can name all three, you've finished Selection." },
        { q: "You're over the ball and think, \"Maybe this is the 8-iron.\" What now?", a: ["Swing harder to be safe", "Swing before the doubt grows", "Step back and choose again"], c: 2,
          why: "Doubt means Selection isn't finished. Stepping back costs a few seconds and can save a stroke." },
        { q: "The pin is tucked next to water. What's usually the smart target?", a: ["A spot where your whole spread stays dry", "The pin, because you practiced this", "The edge closest to the water", "Wherever your playing partner aimed"], c: 0,
          why: "Picture all 10 shots. A target that keeps the whole spread dry takes the big number away." }
      ]
    },
    {
      id: "visualization",
      badge: "V",
      title: "Visualization",
      mins: 3,
      big: "See it, feel it or hear it before you hit it.",
      body:
        "<p>Options and Selection are the thinking steps. Visualization is the bridge from thinking to playing. You give your body a picture to follow.</p>" +
        "<h3>Burn the line</h3>" +
        "<p>Look at your target and picture a bright tracer line in the sky: where it starts, how it curves, how high it goes, where it lands and how it rolls out. Then make one smooth practice swing that would hit <em>that</em> shot.</p>" +
        "<h3>Ask the time question</h3>" +
        "<p>\"How long will this ball take to reach the target?\" It's hard to think about your elbow while you answer that. It also works really well on long putts.</p>" +
        "<p>Not everyone sees clear pictures, and that's fine. You might <strong>feel</strong> the swing or <strong>hear</strong> the strike. Use whichever is strongest for you.</p>",
      activities: ["tracer"],
      course: "On the putting green, look at the hole and guess how many seconds the ball will take to get there. Putt, and count. Do 10 from different distances.",
      quiz: [
        { q: "What does \"burn the line\" mean?", a: ["Picture the full flight of the ball to the target", "Swing as hard as you can", "Draw a line on your ball", "Take a divot in front of the ball"], c: 0,
          why: "You picture the start line, curve, height, landing spot and roll, like a tracer on TV." },
        { q: "You don't see clear pictures in your head. What should you do?", a: ["Skip this step", "Think about your swing positions", "Feel the swing or hear the strike instead"], c: 2,
          why: "Visualization can be a picture, a feeling or a sound. Use the one that's strongest for you." },
        { q: "Why ask \"How long will this ball take to get there?\"", a: ["To speed up play", "To quiet swing thoughts and focus on the target", "To work out the wind", "To pick your club"], c: 1,
          why: "The question pulls your attention out of your swing and onto the target." }
      ]
    },
    {
      id: "execution",
      badge: "E",
      title: "Execution",
      mins: 4,
      big: "Step in with one simple cue, and let the swing go.",
      body:
        "<p>The planning is done. Now your job is to swing freely. But part of your brain is always looking for danger. We call it <strong>the Chimp</strong>. It sees the water and yells, \"Don't hit it in there!\"</p>" +
        "<h3>Why \"don't\" doesn't work</h3>" +
        "<p>Try this: don't think of a pink elephant. You just pictured one. \"Don't go left\" works the same way. It puts left in your head, and your body gets tight.</p>" +
        "<h3>Use a Chimp Killer</h3>" +
        "<p>You won't win an argument with the Chimp, so give your mind <strong>one simple, positive job</strong> instead. Hold on to it from the moment you step in until you finish your swing.</p>",
      activities: ["cue"],
      course: "Hit 10 balls while counting \"1... 2...\" out loud: 1 on the way back, 2 through the ball. Change your target every time.",
      quiz: [
        { q: "Which one is a Chimp Killer?", a: ["\"Don't slice it\"", "\"Stay away from the water\"", "\"Smooth... 1... 2...\"", "\"I need par here\""], c: 2,
          why: "It's simple and positive, and it's something you do. The others bring up trouble or the score." },
        { q: "How many cues should you use over the ball?", a: ["One", "Three", "As many as you can remember"], c: 0,
          why: "One is enough to keep your mind busy. More than one turns back into thinking." },
        { q: "What's the problem with \"Don't go left\"?", a: ["It takes too long to say", "It's against the rules", "It only works for left-handers", "It puts \"left\" in your head and makes you tense"], c: 3,
          why: "Your mind pictures the thing you're trying to avoid. Tell yourself what you want instead." }
      ]
    },
    {
      id: "acceptance",
      badge: "A",
      title: "Acceptance",
      mins: 4,
      big: "The shot isn't over at impact. It's over when you let it go.",
      body:
        "<p>Three feet from the hole or plugged in a bunker, the ball is where it is. Getting angry can't move it. It only follows you to the next shot.</p>" +
        "<h3>Close the shot</h3>" +
        "<ol><li>Watch the ball until it stops.</li><li>Take three slow belly breaths.</li><li>Put the club away. When it's in the bag, the shot is finished.</li></ol>" +
        "<h3>Then ask three quick questions</h3>" +
        "<ol><li><strong>Smart target?</strong> Did I check the conditions and pick well?</li><li><strong>Clear picture?</strong> Did I see the shot and use my cue?</li><li><strong>Breathe and accept?</strong> Have I let it go?</li></ol>" +
        "<p>Acceptance doesn't mean you don't care. It means the next shot gets all of you. Do it after good shots too.</p>",
      activities: ["breathe"],
      course: "Pick your \"shot over\" signal, such as the club going in the bag or the glove strap opening. Use it after every shot for nine holes.",
      quiz: [
        { q: "When is a shot really over?", a: ["When you hit the ball", "When you've let it go and put the club away", "When you write down your score", "When everyone else has hit"], c: 1,
          why: "Acceptance is part of the routine. Finish it, and the next shot starts fresh." },
        { q: "What should move when you take a belly breath?", a: ["Your shoulders go up", "Your chest puffs out", "Your stomach pushes out"], c: 2,
          why: "A slow breath that fills your stomach helps your body calm down." },
        { q: "You hit a perfect shot to three feet. Do you still do this step?", a: ["Yes, on every shot", "No, only after bad shots", "Only if you miss the putt"], c: 0,
          why: "Too much excitement can carry over, just like anger can. The routine is the same every time." }
      ]
    },
    {
      id: "together",
      badge: "7",
      title: "Put it all together",
      mins: 4,
      big: "Keep two scorecards. Win the one you control.",
      body:
        "<h3>The whole routine</h3>" +
        "<ul><li><strong>Behind the ball:</strong> Options, Selection, Visualization.</li><li><strong>Stepping in and swinging:</strong> Execution.</li><li><strong>After the ball stops:</strong> Acceptance.</li></ul>" +
        "<p>If doubt shows up over the ball, step back and go again from Options.</p>" +
        "<h3>Between shots</h3>" +
        "<p>Most of a round is spent walking, not swinging. If a bad hole follows you, come back to right now: feel your feet on the grass, feel the air on your face, and look up at the treetops.</p>" +
        "<p>Listen to how you talk to yourself, too. Swap <em>\"I can't putt today\"</em> for <em>\"I got a bit quick on that one. Smooth on the next.\"</em> Aim for three helpful thoughts for every negative one.</p>" +
        "<h3>Two scorecards</h3>" +
        "<p>Your normal card counts strokes, and some of those are luck. Your <strong>process card</strong> counts what you did on purpose. Each hole is worth 3 points: smart target, clear picture, breathe and accept. That makes 27 for nine holes. A great goal is 24 or more.</p>",
      activities: ["score"],
      course: "Keep a process card for your next nine holes and bring it to your next lesson.",
      quiz: [
        { q: "Which steps happen behind the ball?", a: ["Execution and Acceptance", "Options, Selection and Visualization", "Only Options", "All five"], c: 1,
          why: "Plan and picture the shot behind the ball. Then step in and swing." },
        { q: "You made bogey, but did all three process steps. What's your process score for the hole?", a: ["0 out of 3", "1 out of 3", "3 out of 3"], c: 2,
          why: "The process card ignores strokes. You did your job on that hole, so you get full marks." },
        { q: "You just three-putted. What's the best thing to say to yourself?", a: ["\"I always three-putt\"", "\"My round is ruined\"", "\"I have to birdie the next one\"", "\"That one was quick. Smooth on the next\""], c: 3,
          why: "It's honest and useful, and it points you at the next shot." }
      ]
    }
  ],
  final: [
    { q: "What do the letters O, S, V, E, A stand for?", a: ["Observe, Swing, Visualize, Evaluate, Aim", "Options, Selection, Visualization, Execution, Acceptance", "Options, Speed, Vision, Energy, Attitude"], c: 1,
      why: "Options, Selection, Visualization, Execution, Acceptance. In that order, on every shot." },
    { q: "Your ball is sitting down in thick rough. Which step is where you notice that?", a: ["Options", "Visualization", "Execution", "Acceptance"], c: 0,
      why: "The lie is the first of the five checks in Options." },
    { q: "It's 150 to the pin, but the pin is on the edge next to a pond. What does the 10-shot question tell you?", a: ["Hit 10 practice balls first", "Aim at the pin and swing easy", "Take one more club and aim at the pin", "Aim where nearly all of your spread stays out of trouble"], c: 3,
      why: "Plan for your normal spread, not only for your best swing." },
    { q: "You feel doubt after you've stepped in. What's the right move?", a: ["Trust it and swing", "Step back and go again from Options", "Grip tighter", "Switch to a different swing thought"], c: 1,
      why: "Doubt over the ball means you go back behind it and start again." },
    { q: "Which one best describes Visualization?", a: ["Checking your swing positions", "Imagining the trophy", "Seeing, feeling or hearing the shot before you hit it"], c: 2,
      why: "It can be a picture, a feeling or a sound. It's about this shot, not the result of the round." },
    { q: "Your mind says, \"Don't hit it out of bounds.\" What's the best reply?", a: ["\"Soft hands... 1... 2...\"", "\"Don't think about it\"", "\"Aim way left, just in case\"", "\"Why do I always think that?\""], c: 0,
      why: "Give your mind one simple, positive job. That's your Chimp Killer." },
    { q: "Your drive hits a sprinkler head and bounces into a bunker. What comes first?", a: ["Tell your group how unlucky that was", "Work out what you now need to shoot", "Three slow belly breaths, club away, walk on", "Plan a hero shot to make up for it"], c: 2,
      why: "That's Acceptance. Close this shot before you start planning the next one." },
    { q: "You feel flat and half asleep on the first tee. What helps?", a: ["Slow breathing to calm down", "Moving around and picking a sharp, small target", "Thinking about your score"], c: 1,
      why: "You're below Point X, so you need more energy. Slow breathing is for when you're too wound up." },
    { q: "Which hole was the better process hole?", a: ["A birdie after a rushed, thin shot that bounced on", "A par where you argued with yourself over the ball", "A birdie with no target in mind", "A bogey with a smart target, a clear picture and a calm reset"], c: 3,
      why: "The process card counts what you did on purpose. The score can be luck in either direction." },
    { q: "Which shots get the full process?", a: ["Every shot, putts included", "Tee shots only", "Pressure shots only", "Only the shots you're nervous about"], c: 0,
      why: "If you run it every time, it's a habit you can trust when the pressure is on." }
  ]
};
