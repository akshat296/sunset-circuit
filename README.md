# Sunset Circuit

A small 3D car race that runs in the browser: five tracks against 5 rivals, in an orange hypercar made with Blender,
in clear weather, rain, storm, fog, snow, at night, or with the weather changing as you drive.
Built with React, TypeScript, [React Three Fiber](https://r3f.docs.pmnd.rs) and Vite.

## Run it

You need [Node.js](https://nodejs.org) 22.12 or newer.

```bash
npm install
npm run dev
```

The game opens in your browser and reloads when you save a file.

| Command | What it does |
| --- | --- |
| `npm run dev` | Play while you change the code |
| `npm test` | Drives whole races in code and checks the rules |
| `npm run build` | Type-checks and builds the game into `dist/` |
| `npm run preview` | Plays the built version |

## Install on a phone

Two ways to put the game on a phone.

### Android (APK)

Build an installable Android app with [Capacitor](https://capacitorjs.com), which wraps the built
web game in a WebView. You need a JDK and the Android SDK. Then, once:

```bash
npm install @capacitor/core @capacitor/android
npm install -D @capacitor/cli
npx cap init "Sunset Circuit" com.sunsetcircuit.game --web-dir dist
npx cap add android
```

And to build the APK (repeat after changing the game):

```bash
npm run build
npx cap sync android
cd android && ./gradlew assembleDebug
```

The APK lands in `android/app/build/outputs/apk/debug/`. Install it with
`adb install -r <that file>`, or copy it to the phone and open it (allow installing unknown apps).
It is a debug build signed with Android's default key: fine for testing, not for the Play Store.

### iPhone and Android (installable web app / PWA)

With [`vite-plugin-pwa`](https://vite-pwa-org.netlify.app) the built game installs to the home
screen and plays offline, because the code and the 3D models are cached on first load. It needs
HTTPS (the browser only allows an install over a secure address).

1. Build and serve it: `npm run build && npm run preview`
2. Expose it over HTTPS, for example `ngrok http 4173`, and note the `https://…` address.
3. On the phone open that address in the browser — on iPhone it must be Safari — then
   Share → Add to Home Screen.

For a permanent install, deploy `dist/` to any static host and open that address instead.

## Controls

| Key | |
| --- | --- |
| ↑ or W | Accelerate |
| ↓ or S | Brake, then reverse |
| ← → or A D | Steer |
| Shift or N | Nitro boost. The tank fills while you stay off the grass |
| Space | Handbrake, to slide |
| R | Back on the road |
| P or Esc | Pause, and the sound and graphics settings |
| M | Sound on or off |
| F | Show the frame rate, the resolution and the number of freezes |
| Enter | Start, or race again |

Phones and tablets get buttons on the screen.

## Levels and modes

There are five levels. Finishing one, in any mode and any place, opens the next. The mode sets the laps and how
fast the rivals are: easy 1 lap, medium 2, hard 3. The browser remembers your progress.

## Change it

Start with `src/config.ts`. It holds the speed, grip, laps, rivals, camera and the shape of the circuit.

Things to try first:

- `CAR.slideGrip`: 7 now. At 3 the car drifts.
- `WEATHERS`: change a colour or the grip, or copy an entry to add a weather. The menu picks it up by itself.
- `EFFECTS`: set `on` to choose which effects start switched on.
- `NITRO`: how fast it makes you, how quickly the tank fills and how long it lasts.
- `MODES`: laps and rivals of each mode.
- `LEVELS`: the five tracks. Copy one to add a sixth. In `corners`, each corner has a place and a radius, with a dead straight road in between. Move one and the road, trees, kerbs, map and rivals all follow. Run `npm test` after,
  because it checks that no corner is too tight and that the rivals still get round.

## Where things are

```
src/config.ts          every setting
src/game/              the race, in plain TypeScript with no React components
  car.ts               how a car moves, and what happens when two touch
  track.ts             the circuit: straights and bends from a list of corners, and "where on the road am I?"
  levels.ts            which levels are open, and your best places
  racingLine.ts        the path and speeds the rivals aim for
  rivalDriver.ts       how a rival steers, brakes and overtakes
  race.ts              grid, countdown, laps, positions, putting cars back on the road
  weather.ts           the weather right now, and changing from one to the next
  effects.ts           the graphics switches
  pace.ts              lowers the resolution when frames come late, and records freezes
  sound.ts             every sound, made in code: volumes and pitches follow the race
  soundWaves.ts        the raw engine, rain, thunder and crash, worked out sample by sample
  gearbox.ts           which gear the car would be in, for the engine sound
  store.ts             copies the race into a Zustand store for the screen text
src/components/        everything 3D (React Three Fiber)
src/ui/                everything flat: start screen, speed, map, results
public/car*.glb        the car, simple and fine, made with Blender by tools/car_model.py
public/crew.glb        the race crew, made with Blender by tools/crew_model.py and tools/crew_body.py
```

Two ideas explain most of the code:

1. The race is a plain object that changes about 120 times a second. It is not React state, because
   re-rendering React that often would be slow. `RaceClock` in `Scene.tsx` moves it forward on every frame,
   and each 3D component reads it in `useFrame`.
2. The car physics are written by hand in `car.ts`, about 60 lines, instead of using a physics engine.
   That makes the car easy to tune and never flips it over. If you later want jumps, crashes or things to
   knock over, that is the time to add `@react-three/rapier`.

## The graphics effects

Each has a switch under Graphics on the start and pause screens.

| Effect | How it works | Where |
| --- | --- | --- |
| Motion blur | The frame is smeared outwards, more at speed. Your car stays sharp | `Renderer.tsx` |
| Speed lines | Motes in the air that turn into streaks | `Precipitation.tsx` |
| Road reflections | Planar reflection: the scene drawn again from below the road | `Renderer.tsx`, `materials.ts` |
| Mirror road in rain | The same reflection, sharper and over the whole road | `Renderer.tsx`, `materials.ts` |
| HDR sky | The cars reflect the sky in high dynamic range. It is made in code, not a photo | `skyMaterial.ts`, `Sky.tsx` |
| Clouds | Layers of noise that shade themselves, and their shadows on the ground | `skyMaterial.ts`, `materials.ts` |
| PBR materials | Physically based: surfaces have a roughness, and your car a clear coat | `materials.ts`, `Car.tsx` |
| Detailed models | The fine car, full trees close by, tyre walls, grandstand, floodlights | `Trees.tsx`, `treeShapes.ts`, `TrackSide.tsx` |
| Grass and rocks | Procedural instancing: 12,000 tufts, placed and moved on the graphics card | `Undergrowth.tsx` |
| Ground texture | Procedural noise | `detailTexture.ts`, `materials.ts` |
| Bumpy surfaces | A normal map made from the same noise | `detailTexture.ts`, `materials.ts` |
| Ice and snow sparkle | A roughness map: matt snow, smooth ice, crystals that flash | `materials.ts` |
| Light through leaves | A simple form of subsurface scattering, for trees and snow | `materials.ts` |
| Headlight beams | Volumetric light at night, in rain and in fog | `LightBeams.tsx` |
| Particles | Smoke, dust, spray, snow powder and sparks | `Particles.tsx` |

If the game still freezes, pause it and open Graphics: the freeze report there says how long each one was,
how much of it was the game's own code, and what was happening. Little game code means that the graphics
card, the browser or another program was busy.

The text over the race is kept plain on purpose: no soft shadows and no animation, because drawing big blurred
letters made the game stand still on some computers.

If you add something, keep these three rules, because breaking them makes the game freeze:

1. Switch effects with a number in the shader (a uniform). If you have to swap a shape or a material,
   register it in `variants.ts`, which draws both versions before the race.
2. Everything gets drawn once before the race. `Renderer.tsx` does that, also for what is out of view.
3. Don't keep React state in `Scene.tsx`. If it renders again, so does the whole scene.

## The trees

There are six kinds, built in code from a trunk and many small pictures of leaves (`treeShapes.ts`, `treeTexture.ts`).
`Trees.tsx` plants about 2,000 of them but only draws the ones in view: full ones close by, simpler ones further away.
To add a kind, copy an entry in `makeTreeKinds`.

## Change the car

The whole car is one script, `tools/car_model.py`. Open it in Blender's Scripting tab to see and change it.
Then export both versions:

```bash
/Applications/Blender.app/Contents/MacOS/Blender --background --python tools/car_model.py -- public/car.glb
/Applications/Blender.app/Contents/MacOS/Blender --background --python tools/car_model.py -- public/car-fine.glb fine
```

The game looks for these names in the model: `CarBody`, `Wheel_FL`, `Wheel_FR`, `Wheel_RL`, `Wheel_RR`,
each wheel with a `_spin` part inside, and the material `Car paint`, which gets each driver's colour.

The crew's bodies and faces start from MakeHuman's model, which is free for any use (CC0). It is not in this
project. It comes with the Python package `anny`, in `anny/data/mpfb2`. With `pip install bpy anny`:

```
python tools/crew_model.py path/to/anny/data/mpfb2 public/crew.glb
```
