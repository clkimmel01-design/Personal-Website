# TODO

## Done
- Home page built (logo, headline, contact section)
- Shared header, menu, and footer
- Logo added to header and browser tab icon (favicon)
- About page built (photo, bio, credentials)
- Phone and email added to Home page
- Learn the Game page built from Caleb's outline (Start Here, Segments 2 to 9, Rules), marked DRAFT
- TRK Tour leaderboard page built from the Google Sheet (money and handicaps left out, per Caleb)
- Stroke tab added: season gross standings by scoring average

- Home redesign: photo hero, credentials strip, 3 coaching cards with photos, photo TRK Tour band
- Why TrackMan page (train.html) + Home band: sales pitch with sourced coach quotes (DRAFT)
- Simpler menu: Why TrackMan merged into the TrackMan page; TRK Tour + Progress Challenge grouped under Leaderboards with a switch at the top
- TRK Progress Challenge page (challenge.html): Caleb's description, standings, most improved, latest round, recent scores, player trend charts vs baseline, course list. Built from his Google Sheet with tools/build_challenge.py
- The Process learning module in the student portal (Mental > Learning the Process): 7 lessons, final quiz, bag card, coach progress table. Text is DRAFT in dashboard/js/process-lessons.js
- 2027 TRK Tour sign-up: section on the TRK Tour page, promo on Home, rules PDFs in rules/

- Ball Striking Challenge in the student portal (Tracking): shot entry, scoring, progress chart, coach view. Caleb's draft rules, in dashboard/js/ball-striking.js
- Practice in the student portal, Phase 1: golf profile, session builder (4 goals), test score, good habits and best shot, history with "Repeat this session". Drills, tests and level settings are in dashboard/js/practice-engine.js (drill wording is DRAFT)
- Practice, coach view: Caleb's Practice page lists every golfer's saved sessions and driver speeds, newest first. Pick one golfer, or tap a session to read the score, habits, best shot and drills. Code: coachHome and see in dashboard/js/practice.js
- Lesson plans in the student portal (Plans): Caleb writes private notes from a lesson for one golfer. They read it on Plans, with a link on Home. Text only, nothing to log (Caleb, 2026-12-28). Code: dashboard/js/plans.js
- Coach’s plans follow four steps: Problem, Solution, Drill, Goal, plus optional Notes (Caleb wants every student to leave a lesson with clear instructions, 2027-01-01). Step names: STEPS in dashboard/js/plans.js. No database change
- Driver Speed in the student portal (Tracking): one number per session (fastest club speed), Caleb's rules, 2 minute rest timer, cruising speed test (average of 5 normal drives) at the start and after every 8 sessions. Code: dashboard/js/speed.js
- Putting Test in the student portal (Tracking): 18 random distances, every hole a par 2, recorded hole by hole or as totals. Speed control and miss spots as in Caleb’s Google Sheet "Putting test rules". Code: dashboard/js/putting.js
- Operation Par in the student portal (Tracking): 9 holes at Longleaf on TrackMan, par or better moves you up a tee, and golfers can change tees any time (Caleb, 2027-01-01). Rules from Caleb’s Google Sheet "Operation Par". Code: dashboard/js/operation-par.js
- Mindset in the student portal (Mental): 6 Golfer A and Golfer B stories Caleb can give as a task. Text is DRAFT in dashboard/js/mindset-stories.js
- Tasks in the student portal: Caleb gives a task to one or more golfers (Students > Give a task), they tick it off on Home. Code: dashboard/js/tasks.js
- Portal Home: to-dos first, then scores, then the newest lesson plan written out. The Practice page keeps two kinds of plan apart: Coach’s plan (Caleb writes it) and Your own practice plan (golfers generate it). Portal header shows the logo only and the person's name, never their email (Caleb, 2026-12-30)

## Next
- Putting Test and Operation Par: run supabase/putting-tests.sql and supabase/operation-par.sql in Supabase before they go live (docs/portal-setup.md)
- Caleb: read the 6 Mindset stories and change any wording
- Driver Speed: run supabase/speed-sessions.sql in Supabase before it goes live (docs/portal-setup.md, "Add Driver Speed")
- Lesson plans: run supabase/lesson-plans.sql in Supabase before it goes live (docs/portal-setup.md, "Add Lesson plans")
- Practice: run supabase/practice-sessions.sql in Supabase before it goes live (docs/portal-setup.md, "Add the Practice feature")
- Caleb: set the real numbers in LEVEL_SETTINGS and WEEKLY_PLAN (marked COACH TO SET) and read the drill wording in dashboard/js/practice-engine.js
- Portal redesign step 2: the other portal pages (Process, lessons, Ball Striking, Students, Profile) in the same look
- Practice Phase 2, after Caleb reviews Phase 1: progress charts, personal bests, goal mix, coach table of golfers with filters
- Run supabase/ball-striking.sql in Supabase before the Ball Striking Challenge goes live
- After March 14, 2027: take down the 2027 sign-up promo (Home bar and band, tour.html #play)
- Caleb: read The Process lessons and change any wording. Run supabase/process-learning.sql in Supabase before it goes live
- Student portal: Caleb signs up at resend.com so invites reach students (Add student form is ready)
- The Selection Game (selection-game.html): in the main menu. Signed-in students' rounds save to the portal (Selection Game tab). Run supabase/selection-game.sql in Supabase before it goes live
- Caleb: read the Privacy Policy and Terms drafts (privacy.html, terms.html). Confirm the 2-year delete rule. Lawyer review before juniors use it
- Caleb: read the TrackMan page (top half is the old Why TrackMan pitch) and change any wording to sound like you
- Caleb: OK the About page
- Caleb: review Learn the Game (all text is DRAFT, especially the Rules)
- Caleb: check GolfTRK and players are OK with the leaderboard being public

- Caleb: enter challenge scores in the sheet, then ask Claude to refresh challenge.html

## Later
- Practice: open sign-up with a free member role (sign-up stays off for now)
- Selection Game Phase 2: leaderboard with nicknames
- Selection Game: open sign-up for non-students (only invited portal students save rounds today)
- Selection Game ideas: levels, more greens, stress meter with breathing, Visualize/Execute/Accept modes
- Portal: Strokes Gained is hidden for now (2026-12-23). Bring back later (pick and cite the benchmark table first)
- Portal menu (2026-12-30): Home, Practice, Mental, Tracking, Students (coach), Profile. Practice, Mental and Tracking each open a page that lists what is inside. New pages go on one of those lists (dashboard/index.html), not in the menu
- Portal: decide what Stats tracks
- Portal: after-round OSVEA check-in (Caleb approves the questions)
- More Learning modules (The Process is the first)
- Portal phase 5: Coach screen to invite students, two-step login for coach, add Student login link + Privacy/Terms to site footer
- Swap stock photos for Caleb's own photos (teaching, GolfTRK bays, juniors)
- Make the leaderboard update itself from the Google Sheet once the site is live
- Add more detail to each segment as Caleb writes it
- Pictures or short videos for each segment
- Choose where to host the site (ask before publishing anything public)
