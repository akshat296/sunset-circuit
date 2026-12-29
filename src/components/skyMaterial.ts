import { BackSide, ShaderMaterial, Vector3, type Color } from 'three'
import type { weather } from '../game/weather'
import { detailTexture } from './detailTexture'

/** Where the low evening sun stands, and at night the moon. */
export const SUN = new Vector3(-0.62, 0.34, -0.7).normalize()

// The sky is pushed to the very back and drawn last, so only the pixels you can see are worked out.
const vertexShader = /* glsl */ `
  varying vec3 dir;
  void main() {
    dir = position;
    gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww;
  }`

const fragmentShader = /* glsl */ `
  varying vec3 dir;
  uniform sampler2D detail;
  uniform vec3 sun, low, rose, dusk, high, sunColor;
  uniform float glow, flash, hdr, clouds, stars, drift, boost;

  float thickness(vec2 at) {
    return texture2D(detail, at * 0.07 + drift).b * 0.58
      + texture2D(detail, at * 0.21 - drift * 0.7).b * 0.28
      + texture2D(detail, at * 0.63 + drift * 1.6).b * 0.14;
  }

  void main() {
    vec3 d = normalize(dir);
    float h = max(d.y, 0.0);
    vec3 c = mix(low, rose, smoothstep(0.0, 0.16, h));
    c = mix(c, dusk, smoothstep(0.12, 0.36, h));
    c = mix(c, high, smoothstep(0.32, 0.8, h));
    float s = max(dot(d, sun), 0.0);
    c += vec3(1.0, 0.55, 0.22) * pow(s, 12.0) * 0.45 * glow;

    // Stars, and the moon where the sun was.
    if (stars > 0.0 && h > 0.0) {
      vec2 cell = d.xz / (0.3 + d.y) * 95.0;
      vec2 id = floor(cell);
      float pick = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453);
      float star = step(0.985, pick) * (1.0 - smoothstep(0.05, 0.28, length(fract(cell) - 0.5)));
      c += stars * star * vec3(0.85, 0.9, 1.0) * smoothstep(0.02, 0.25, h) * (pick - 0.98) * 50.0;
      c += stars * vec3(0.75, 0.82, 1.0) * (smoothstep(0.9991, 0.9994, s) + 0.18 * pow(s, 160.0));
    }

    float disc = smoothstep(0.9985, 0.9992, s) * glow;
    if (clouds > 0.0 && h > 0.0) {
      // Clouds: layers of noise, laid out as a ceiling high above the track.
      vec2 at = d.xz / (h + 0.14);
      float thick = thickness(at);
      float cover = smoothstep(0.64 - clouds * 0.42, 0.84 - clouds * 0.36, thick) * smoothstep(0.015, 0.16, h);
      // Two steps towards the sun: the more cloud is in between, the darker this side of it is.
      vec2 step_ = normalize(sun.xz) * 0.16;
      float shade = thickness(at + step_) * 0.6 + thickness(at + step_ * 2.2) * 0.4;
      float bright = clamp(0.5 + (thick - shade) * 4.6, 0.0, 1.0);
      vec3 dark = mix(dusk, high, 0.3) * 0.74;
      vec3 lit = mix(mix(dusk, rose, 0.45), low * 1.2, 0.35 + 0.65 * s) * 1.3 + 0.08 * (1.0 - stars);
      // The edges in front of the sun light up.
      lit += sunColor * glow * (1.0 - cover) * (0.5 * pow(s, 6.0) + 1.8 * pow(s, 50.0));
      c = mix(c, mix(dark, lit, bright), cover * 0.92);
      disc *= 1.0 - cover * 0.9;
    }
    // In the reflections the sun keeps its real, very high brightness. That is what makes it HDR.
    c += vec3(1.0, 0.85, 0.6) * disc * (1.0 + boost * 24.0);
    c += vec3(0.3, 0.33, 0.42) * flash;
    c *= mix(1.0, 0.3, smoothstep(0.02, 0.3, -d.y));
    // Squeeze what is brighter than the screen can show, instead of cutting it off.
    if (boost == 0.0 && hdr > 0.0) c = mix(c, 1.0 - exp(-c * 1.9), smoothstep(0.75, 1.4, max(c.r, max(c.g, c.b))));
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }`

type SkyColors = Pick<typeof weather, 'skyLow' | 'skyRose' | 'skyDusk' | 'skyHigh' | 'sunColor'>

/** The colours are passed in by reference, so the sky follows them when they change. */
export function makeSkyMaterial(colors: SkyColors) {
  const value = <T extends Color | Vector3 | number>(v: T) => ({ value: v })
  return new ShaderMaterial({
    vertexShader,
    fragmentShader,
    side: BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      detail: { value: detailTexture },
      sun: value(SUN),
      low: value(colors.skyLow),
      rose: value(colors.skyRose),
      dusk: value(colors.skyDusk),
      high: value(colors.skyHigh),
      sunColor: value(colors.sunColor),
      glow: value(1),
      flash: value(0),
      hdr: value(1),
      clouds: value(0.5),
      stars: value(0),
      drift: value(0),
      boost: value(0),
    },
  })
}

/** 0 to 1: how much of the full sun gets through in this weather. */
export const sunGlow = (sun: number) => Math.min(1, sun / 4) ** 2
