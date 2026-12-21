# Putting Lab: parked idea (December 2026)

An upcoming product for the site: a student puts a phone on a tripod behind the ball and sees
face angle, path, tempo, start direction and ball speed after each putt. Free to run. Video stays on the phone.

**Status:** a preview works from start to finish on simulated video. It has never been tried on a real
phone or a real putt. It lives only on the branch `claude/putting-camera-preview`. The live site is unchanged.

## Pick it up here
1. Get a secure (https) link, because phone cameras need one. A draft pull request should create a Netlify preview if previews are on.
2. Print `downloads/putting-lab-kit.pdf` at 100% size. Try `putting.html` on an iPhone and an Android.
   Write down the resolution and frame rate shown under the camera view.
3. Compare 20 to 30 putts with TrackMan (start direction and ball speed, if the bay measures putting).
4. Decide: if face angle holds within about 1 degree, keep it. If not, launch as a tempo and start-line trainer.
5. Then build: saving to the portal (a `putting_sessions` table with the same access rules as `game_rounds`),
   a Putting tab, drills, a camera line in the Privacy Policy, and a menu link. Remove the `noindex` tag at launch.

## Decisions made
- Phone 3 ft high, 3.5 ft behind the ball, upright. Farther or lower hurts face angle; higher or closer lets the hands block the view.
- A printed putter sticker is required. A bare putter face is not reliable enough to measure in degrees.
- Loft, lie and skid are left out. This camera angle can't show them well.
- The page can't go under `/dashboard`: `_headers` blocks the camera there.

## Simulated accuracy (typical error)
| | 1080p, 60 fps | 720p, 60 fps |
|---|---|---|
| Start direction | under 0.1 deg | under 0.1 deg |
| Face angle | 0.2 to 0.4 deg | 0.6 deg |
| Path | 0.2 to 0.4 deg | 1 deg |
| Tempo | 0.1 | 0.1 |

Known issues: putter speed reads about 6% high. At 30 fps, 2 of 18 putts couldn't be read.
Not tested: shadows, shiny putters, blade putters, real phones.

## Files
- `putting.html`, `css/putting.css`, `js/putting.js`: the page
- `js/putting-engine.js`: the measuring
- `js/vendor/js-aruco2-*`: marker library (MIT license)
- `docs/putting-lab/make-kit.js`: rebuilds the printable kit
- `docs/putting-lab/render.py`, `run.js`: make simulated putts and check the engine against the true numbers.
  Needs Python with numpy and opencv, and Node with Playwright. From an empty folder outside the site:
  `python3 <site>/docs/putting-lab/render.py test1 1080 1920 1 3 0.008 3.5 3` then `node <site>/docs/putting-lab/run.js test1`
  (add `FPS30=1` before `node` to test a 30 fps phone). A "MISSED" putt here can come from the gap between clips.
