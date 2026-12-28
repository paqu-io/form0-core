/**
 * The programs of `plan-scene.js`, for WebGL 2. How much of each part shows (core's
 * `buildingPlan3dShownParts`) is read from a small texture, so turning the view sends one number a
 * part and nothing else.
 */

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform mat4 matrix; uniform sampler2D shownParts; uniform float solidPass;
float shownOf(float part) {
  return texelFetch(shownParts, ivec2(int(part) % 256, int(part) / 256), 0).r;
}
const vec4 NOWHERE = vec4(2.0, 2.0, 2.0, 1.0);
`;

/** The faces: about = [its part, 1 for a top, which holds longer (`fadedTo`)]. */
export const SURFACE = `${HEAD}
in vec3 position; in vec4 color; in vec2 about; out vec4 paint;
void main() {
  float shown = shownOf(about.x);
  float alpha = color.a * (about.y > 0.5 ? pow(shown, 0.8) : shown);
  paint = vec4(color.rgb, alpha);
  bool solid = alpha > 0.995;
  gl_Position = shown <= 0.0 || solid != (solidPass > 0.5) ? NOWHERE : matrix * vec4(position, 1.0);
}`;

/**
 * The lines, as strips across the screen: about = [its part, the side of the line by its sign, 2 at
 * the far end, from where the line runs the other way]. They stand a thousandth of their distance in
 * front of the faces they are the edge of.
 */
export const LINE = `${HEAD}
uniform vec2 screen; uniform float width; uniform float nearer;
in vec3 position; in vec3 other; in vec3 color; in vec2 about; out vec4 paint; out float across;
void main() {
  float shown = shownOf(about.x);
  vec4 here = matrix * vec4(position, 1.0), there = matrix * vec4(other, 1.0);
  if (shown <= 0.0 || here.w <= 0.0 || there.w <= 0.0) { gl_Position = NOWHERE; return; }
  vec2 along = (there.xy / there.w - here.xy / here.w) * screen;
  float size = length(along);
  vec2 way = size > 0.0 ? along / size : vec2(1.0, 0.0);
  if (abs(about.y) > 1.5) way = -way;
  across = sign(about.y) * (width * 0.5 + 1.0);
  here.xy += vec2(-way.y, way.x) * across * 2.0 / screen * here.w;
  here.z -= nearer;
  paint = vec4(color, sqrt(shown));
  gl_Position = here;
}`;

/** What a face is painted with. */
export const FILL = `#version 300 es
precision highp float; in vec4 paint; out vec4 shade;
void main() { shade = vec4(paint.rgb * paint.a, paint.a); }`;

/** A line's, soft at its sides: smooth where the context smooths nothing itself (Android). */
export const SOFT = `#version 300 es
precision highp float; uniform float width; in vec4 paint; in float across; out vec4 shade;
void main() {
  float a = paint.a * clamp(width * 0.5 + 0.5 - abs(across), 0.0, 1.0);
  if (a <= 0.0) discard;
  shade = vec4(paint.rgb * a, a);
}`;
