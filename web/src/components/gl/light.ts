/** The light under the page: a slow glow rising from below, with a dot grid that brightens near the pointer.
 *  LightField draws it; the hero scene draws the same light into what its glass refracts (both read `pageLight`). */
export type Light = {
  /** Seconds the light has run; it stands while paused. */
  t: number;
  /** The field it covers and the light's own pointer in it, in CSS px from its bottom-left corner. */
  w: number;
  h: number;
  x: number;
  y: number;
  /** How much of the field, from the bottom, the glow may fill (0-1), and how strong it is. */
  fill: number;
  strength: number;
  base: RGB;
  rim: RGB;
  core: RGB;
  lit: RGB;
  ink: RGB;
  /** How loud the visitor is speaking into the landing page's microphone check (0-1); the glow rises with it. */
  voice: number;
  /** Where the hero's working card is, while there is one: an idle light goes to it. Same px as x and y. */
  focus: { x: number; y: number } | null;
  /** The hero's last beat: a ring runs out from here through the dots. Its age in seconds (old: no ring). */
  beat: { x: number; y: number; age: number };
};
export type RGB = [number, number, number];

export const newLight = (): Light => ({
  t: 4, w: 1, h: 1, x: 0, y: 0, fill: 0.62, strength: 1,
  base: [0, 0, 0], rim: [0, 0, 0], core: [0, 0, 0], lit: [0, 0, 0], ink: [0, 0, 0], voice: 0, focus: null, beat: { x: 0, y: 0, age: 99 },
});

/** The light behind the whole page, as LightField last drew it. */
export const pageLight = newLight();

/** "#rrggbb" as 0-1 channels. */
export const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.trim().slice(i, i + 2), 16) / 255) as RGB;

export const UNIFORMS = ["size", "pointer", "t", "fill", "strength", "base", "rim", "core", "lit", "ink"] as const;

/** `vec3 light(vec2 px)`: the light's colour (sRGB) at a point of the field. */
export const LIGHT_GLSL = /* glsl */ `
uniform vec2 size, pointer;
uniform float t, fill, strength;
uniform vec3 base, rim, core, lit, ink, beat;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9, 78.2))) * 43758.5); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y);
}
vec3 light(vec2 px) {
  float aspect = size.x / size.y;
  vec2 q = px / size.y, m = pointer / size.y;
  float a = noise(q * 1.3 + vec2(t * .1, t * .06));
  float b = noise(q * 1.7 + vec2(-t * .08, t * .1) + a * 1.4);
  // an oval glow: a bright rim round a warm core, leaning a little toward the pointer
  vec2 c = vec2(aspect * .5, fill * .2) + (m - vec2(aspect * .5, .5)) * .12;
  float e = length((q - c) * vec2(.62, 1.)) * .62 / fill + (b - .5) * .22;
  float edge = exp(-pow((e - .5) / .13, 2.)), heart = smoothstep(.62, .05, e);
  float near = exp(-pow(length(q - m) / .34, 2.));
  vec3 col = mix(base, rim, edge * (.55 + .35 * a) * strength);
  col = mix(col, core, heart * .7 * (.6 + .5 * b) * strength);
  col = mix(col, lit, edge * smoothstep(.45, .8, b) * .5 * strength);
  col = mix(col, lit, near * .22 * strength);
  col = mix(col, base, smoothstep(fill - .08, fill + .27, q.y)); // calm behind the words
  // a beat of the hero's story: one ring, out from the card that starts work, gone in about two seconds
  float ring = exp(-pow((length(px - beat.xy) - 60. - beat.z * 460.) / 80., 2.)) * exp(-beat.z * 1.5) * strength;
  col = mix(col, lit, ring * .6);
  float dots = smoothstep(1.7, .7, length((fract(px / 24.) - .5) * 24.));
  return mix(col, ink, dots * (.1 + max(near * .55, ring * 1.5)) * (.35 + .65 * strength));
}
`;
