import { AdditiveBlending, ShaderMaterial } from 'three'

/** A soft pool of light on the road, for instanced flat planes. strength is a uniform. */
export const makeGlowMaterial = () =>
  new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { strength: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 at;
      varying vec3 tint;
      void main() {
        at = position.xy * 2.0;
        tint = instanceColor;
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 at;
      varying vec3 tint;
      uniform float strength;
      void main() {
        float glow = pow(max(0.0, 1.0 - length(at)), 1.6);
        gl_FragColor = vec4(tint * glow * strength, 1.0);
      }`,
  })
