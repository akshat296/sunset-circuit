/**
 * Every number worth playing with is in this file.
 * Distances are metres, speeds are metres per second (x 3.6 = km/h), times are seconds.
 */

export const RACE = {
  rivals: 5,
  countdown: 3,
  /** Which place on the grid you start from: 1 is pole, rivals + 1 is last. */
  startPosition: 4,
}

export const CAR = {
  topSpeed: 58,
  acceleration: 17,
  braking: 34,
  reverseSpeed: 9,
  /** Slowing down when you lift off the throttle. */
  coasting: 4,
  /** How hard the tyres can pull the car round a corner. More = faster corners. */
  cornerGrip: 27,
  /** How quickly a sideways slide dies out. Less = driftier. */
  slideGrip: 7,
  /** The same two while the handbrake is held. */
  handbrakeCornerGrip: 36,
  handbrakeSlideGrip: 1.7,
  handbrakeBraking: 9,
  /** Largest front wheel angle, in radians. */
  steerAngle: 0.55,
  /** How quickly the wheels follow you into a turn and back out. Less = softer, more = twitchier. */
  steerIn: 11,
  steerOut: 14,
  /** On the grass the top speed and grip are multiplied by these. */
  grassSpeed: 0.38,
  grassGrip: 0.6,
  /** How suddenly the grass slows you. High values feel like hitting mud. */
  grassDrag: 0.8,
}

export const RIVALS = {
  /** Rivals ahead of you ease off and rivals behind push on, by up to this share of their speed. 0 = off. */
  catchUp: 0.08,
  drivers: [
    { name: 'Mika', color: '#1f6fd6' },
    { name: 'Rosa', color: '#f2b51d' },
    { name: 'Teo', color: '#e9e6dd' },
    { name: 'Ines', color: '#1c8f5a' },
    { name: 'Olek', color: '#7a3fc4' },
    { name: 'Suri', color: '#d4447c' },
    { name: 'Bram', color: '#26282d' },
  ],
}

export const CAMERA = {
  distance: 6.6,
  height: 2.5,
  lookAhead: 5,
  /** Higher = the camera sticks to the car, lower = it swings out in corners. */
  follow: 5.5,
  fieldOfView: 58,
  /** Added at top speed, which makes fast feel fast. */
  speedFieldOfView: 13,
  /** Added on top of that while the nitro burns. */
  nitroFieldOfView: 9,
}

/** The nitro tank fills while you drive on the road. Hold Shift to burn it. The rivals have one too. */
export const NITRO = {
  /** Metres per second at full boost, and how hard it pushes. */
  topSpeed: 76,
  push: 17,
  /** Seconds of driving on the road from empty to full, and seconds of boost in a full tank. */
  fillTime: 15,
  burnTime: 4,
  /** You have to drive this fast for the tank to fill (metres per second). */
  fillSpeed: 12,
  /** On the grass nothing fills, and this share of a tank leaks out every second. */
  leak: 0.25,
  /** An empty tank has to fill up to this share before you can boost again. */
  restart: 0.12,
}

export const TRACK = {
  width: 15,
  /** A car this far past the edge of the road is put back on it. */
  resetDistance: 13,
  /** Seconds of pushing without moving before a car is put back on the road. */
  stuckTime: 2,
}

/**
 * The modes. Rivals: 1 = as fast as the car can go. The first of them is the best driver, the last the slowest.
 */
export const MODES = {
  easy: { label: 'Easy', laps: 1, bestRival: 0.68, worstRival: 0.46 },
  medium: { label: 'Medium', laps: 2, bestRival: 0.76, worstRival: 0.53 },
  hard: { label: 'Hard', laps: 3, bestRival: 0.85, worstRival: 0.62 },
}
export type Mode = keyof typeof MODES

export interface Level {
  /** Never change this one: your progress and records are kept under it. */
  id: string
  name: string
  /** The weather you start with. You can still pick another. */
  weather: Weather
  /** The start line is on the straight before the first corner, this many metres in front of the corner point. */
  startBefore: number
  /**
   * The corners, as [x, z, radius]. The road runs dead straight from one to the next and bends round each
   * with that radius. Bigger = faster. +z is towards the bottom of the mini-map. Stay between -500 and 500,
   * and keep the start straight at the bottom, running to the right: the grandstand stands below it.
   */
  corners: [number, number, number][]
  /** How common each kind of tree is here, compared with the usual mix. */
  trees?: Record<string, number>
}

/** Finishing a level opens the next one. */
export const LEVELS: Level[] = [
  {
    id: 'big', name: 'Sunset Circuit', weather: 'clear', startBefore: 560,
    corners: [
      [430, 300, 85], [478, 105, 60], [235, 62, 50], [262, -112, 55], [462, -168, 52],
      [405, -335, 80], [-160, -335, 72], [-238, -88, 55], [-452, -62, 62], [-442, 300, 90],
    ],
  },
  {
    id: 'woods', name: 'Misty Woods', weather: 'fog', startBefore: 470,
    corners: [
      [385, 275, 85], [445, 95, 58], [255, -5, 55], [345, -205, 62], [130, -315, 68],
      [-55, -150, 60], [-250, -285, 66], [-435, -110, 70], [-300, 60, 55], [-430, 275, 75],
    ],
    trees: { Maple: 4, Birch: 2, Spruce: 0.5 },
  },
  {
    id: 'midnight', name: 'Midnight Run', weather: 'night', startBefore: 560,
    corners: [
      [445, 310, 52], [445, 130, 42], [255, 130, 40], [255, -45, 40], [445, -45, 42], [445, -310, 55],
      [60, -310, 46], [60, -95, 40], [-130, -95, 40], [-130, -310, 46], [-445, -310, 52], [-445, -80, 42],
      [-275, -80, 40], [-275, 115, 40], [-445, 115, 42], [-445, 310, 52],
    ],
    trees: { Poplar: 6, Spruce: 0.4, 'Scots pine': 0.5 },
  },
  {
    id: 'rain', name: 'Rain Valley', weather: 'rain', startBefore: 560,
    corners: [
      [455, 325, 52], [455, 205, 40], [30, 205, 40], [30, 100, 40], [455, 100, 40], [430, -60, 50], [190, -90, 48],
      [165, -300, 55], [-60, -325, 52], [-150, -130, 46], [-310, -235, 46], [-460, -95, 55], [-370, 95, 48],
      [-460, 325, 58],
    ],
    trees: { Oak: 3, Birch: 2 },
  },
  {
    id: 'frost', name: 'Frost Peak', weather: 'snow', startBefore: 560,
    corners: [
      [475, 335, 46], [475, 235, 36], [300, 235, 34], [300, 140, 34], [475, 140, 34], [475, 25, 38], [345, -70, 38],
      [475, -185, 40], [415, -335, 46], [235, -335, 40], [190, -185, 36], [50, -185, 36], [15, -335, 40],
      [-155, -335, 40], [-165, -190, 36], [-40, -75, 36], [-60, 40, 36], [-235, 40, 36], [-300, -90, 36],
      [-300, -335, 42], [-470, -335, 44], [-470, -130, 38], [-395, -20, 36], [-475, 100, 40], [-470, 335, 50],
    ],
    trees: { Spruce: 5, 'Scots pine': 2, Maple: 0.1, Poplar: 0.1, Oak: 0.4 },
  },
]

export const PLAYER = { name: 'You', color: '#f0560f' }

/**
 * The weathers. Everything here can be changed freely, and a new entry shows up in the menu by itself.
 *  - sky*, haze, sunColor, shade: colours. haze is what far things fade into, shade lights the shadows.
 *  - sun, light: strength of the sun and of the light from the sky.
 *  - fogNear, fogFar: where the haze starts, and where nothing is left to see (metres).
 *  - rain, snow, lightning: how much of it falls or flashes, 0 to 1.
 *  - wet: how dark and shiny the road is. white: how much snow lies on the ground.
 *  - dark: how strongly the car lamps show. clouds, stars: how many of them.
 *  - grip: corner grip and brakes are multiplied by this, for you and for the rivals.
 */
export const WEATHERS = {
  clear: {
    label: 'Clear', grip: 1,
    skyLow: '#ff9a55', skyRose: '#dc8078', skyDusk: '#6d6fa6', skyHigh: '#24407c',
    haze: '#d98a63', sunColor: '#ffc48a', shade: '#b9a6c9',
    sun: 4.2, light: 2.1, fogNear: 90, fogFar: 430,
    rain: 0, snow: 0, wet: 0, white: 0, lightning: 0, dark: 0, clouds: 0.68, stars: 0,
  },
  rain: {
    label: 'Rain', grip: 0.8,
    skyLow: '#a79c9e', skyRose: '#8d8a98', skyDusk: '#6c7388', skyHigh: '#4d566d',
    haze: '#96909a', sunColor: '#ffd9b8', shade: '#b4bccd',
    sun: 1.1, light: 2.7, fogNear: 45, fogFar: 330,
    rain: 0.6, snow: 0, wet: 0.8, white: 0, lightning: 0, dark: 0.35, clouds: 0.9, stars: 0,
  },
  storm: {
    label: 'Storm', grip: 0.7,
    skyLow: '#5f6476', skyRose: '#4c5164', skyDusk: '#363b4e', skyHigh: '#232838',
    haze: '#525768', sunColor: '#c6d0ea', shade: '#8e9ab8',
    sun: 0.45, light: 2, fogNear: 25, fogFar: 230,
    rain: 1, snow: 0, wet: 1, white: 0, lightning: 1, dark: 0.7, clouds: 1, stars: 0,
  },
  fog: {
    label: 'Fog', grip: 0.95,
    skyLow: '#d6bfb0', skyRose: '#cdb8b2', skyDusk: '#b9adb4', skyHigh: '#979ab0',
    haze: '#d0bab0', sunColor: '#ffe0c0', shade: '#d3cbd2',
    sun: 1.5, light: 2.5, fogNear: 6, fogFar: 105,
    rain: 0, snow: 0, wet: 0.25, white: 0, lightning: 0, dark: 0.3, clouds: 0.25, stars: 0,
  },
  night: {
    label: 'Night', grip: 1,
    skyLow: '#33406e', skyRose: '#1f2a54', skyDusk: '#111a3c', skyHigh: '#070b20',
    haze: '#182140', sunColor: '#a9bdff', shade: '#6273b4',
    sun: 0.8, light: 1.5, fogNear: 50, fogFar: 380,
    rain: 0, snow: 0, wet: 0, white: 0, lightning: 0, dark: 1, clouds: 0.35, stars: 1,
  },
  snow: {
    label: 'Snow', grip: 0.62,
    skyLow: '#dcdde6', skyRose: '#c6cbd9', skyDusk: '#a4aec4', skyHigh: '#7f8dac',
    haze: '#d0d4df', sunColor: '#ffe9d6', shade: '#c4cee4',
    sun: 1.6, light: 2.3, fogNear: 30, fogFar: 260,
    rain: 0, snow: 1, wet: 0.2, white: 1, lightning: 0, dark: 0.2, clouds: 0.8, stars: 0,
  },
}
export type Weather = keyof typeof WEATHERS
/**
 * The graphics effects, each with its own switch in the game. on = switched on the first time you play.
 * cost = roughly how much work it is for the graphics card, from 1 to 3.
 */
export const EFFECTS = {
  motionBlur: { label: 'Motion blur', on: true, cost: 2 },
  speedLines: { label: 'Speed lines', on: true, cost: 1 },
  reflections: { label: 'Road reflections', on: true, cost: 3 },
  mirrorRoad: { label: 'Mirror road in rain', on: true, cost: 3 },
  hdrSky: { label: 'HDR sky', on: true, cost: 1 },
  clouds: { label: 'Clouds', on: true, cost: 1 },
  pbr: { label: 'PBR materials', on: true, cost: 2 },
  detail: { label: 'Detailed models', on: true, cost: 2 },
  grass: { label: 'Grass and rocks', on: true, cost: 2 },
  noise: { label: 'Ground texture', on: true, cost: 1 },
  normalMap: { label: 'Bumpy surfaces', on: true, cost: 1 },
  roughness: { label: 'Ice and snow sparkle', on: true, cost: 1 },
  scattering: { label: 'Light through leaves', on: true, cost: 1 },
  beams: { label: 'Headlight beams', on: true, cost: 2 },
  particles: { label: 'Particles', on: true, cost: 1 },
}
export type Effect = keyof typeof EFFECTS
/** On phones and tablets these start switched off. You can switch them on under Graphics. */
export const HEAVY_FOR_PHONES: Effect[] = ['reflections', 'mirrorRoad', 'motionBlur', 'beams']

/** "changing" goes through all of them during the race. */
export type WeatherChoice = Weather | 'changing'
