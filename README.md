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
| `npm run android` | Builds the game, puts it into the Android app and opens Android Studio |
| `npm run android:sync` | The same without opening Android Studio |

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

## The Android app

The folder `android/` is an Android app that shows this game. [Capacitor](https://capacitorjs.com) 8 connects the two.
It needs Android Studio 2025.2.1 or newer, and runs on Android 7 and up.

1. Install [Android Studio](https://developer.android.com/studio) and open it once, so that it can fetch the Android tools.
2. Run `yarn` and then `yarn android`. Wait until Android Studio has finished loading the project.
   If it offers to upgrade the Android Gradle plugin, say no: this version fits.
3. On the phone, open Settings, About phone, and tap Build number seven times. Then switch on USB debugging under Developer options.
4. Connect the phone by USB and allow the computer on the phone's screen.
5. Pick the phone at the top of Android Studio and press the green Run button.

The game stays on the phone. For a file that you can send, choose Build, then the item that builds an APK. It ends up
in `android/app/build/outputs/apk/debug/app-debug.apk`.

After you change the game, run `yarn android` again and press Run. The app doesn't follow your changes by itself.

- **Name and id:** the id `app.sunsetcircuit.race` can change until the app is in a store. It is in `capacitor.config.ts`,
  in `android/app/build.gradle` (twice), in `strings.xml` (twice) and in the folder and first line of `MainActivity.java`.
- **Window:** `MainActivity.java` hides the bars, keeps the screen on and lets the back gesture pause a race.
  `AndroidManifest.xml` holds the app sideways.
- **Graphics:** phones start with the heaviest effects off, see `HEAVY_FOR_PHONES` in `src/config.ts`.

## Change it

Start with `src/config.ts`. It holds the speed, grip, laps, rivals, camera and the shape of the circuit.

Things to try first:

- `CAR.slideGrip`: 7 now. At 3 the car drifts.
- `CAR.steerIn` and `CAR.steerOut`: how quickly the car goes into a turn and comes out of it. Less is softer.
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
