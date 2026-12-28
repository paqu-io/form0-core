/**
 * The 3D view drawn on a WebGL 2 context, a phone's (`expo-gl`) or a browser's, with nothing else:
 * no library, no lights. Everything lies in two buffers, drawn in two passes: what is solid, then
 * what is seen through. Made for one context: another one takes another scene.
 */
import { buildingPlan3dCamera } from '../../view-3d/camera.js';
import { buildingPlan3dShownParts } from '../../view-3d/shown-parts.js';
import { cameraMatrix, WHOLE } from './scene-camera.js';
import { FILL, LINE, SOFT, SURFACE } from './scene-shaders.js';
import { linePaint, surfacePaint, TOPS } from './view-3d-paint.js';

// Lines, in points; and the least that still reads as one, in the screen's own pixels.
const LINE_WIDTH = 1.15;
const LINE_LEAST = 1.5;
// The texture of what shows is this wide.
const ROW = 256;

const FACE_FIELDS = [
  ['position', 3],
  ['color', 4],
  ['about', 2],
];
const LINE_FIELDS = [
  ['position', 3],
  ['other', 3],
  ['color', 3],
  ['about', 2],
];
const sizeOf = (fields) => fields.reduce((sum, [, count]) => sum + count, 0);
// A line is two triangles: which of its ends each corner is at, and `about`'s second number.
const CORNERS = [
  [0, 1],
  [0, -1],
  [1, 2],
  [1, 2],
  [0, -1],
  [1, -2],
];

function programOf(gl, vertex, fragment) {
  const program = gl.createProgram();
  const parts = [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ];
  for (const [kind, source] of parts) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      throw new Error(`The plan's 3D view: ${gl.getShaderInfoLog(shader)}`);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw new Error(`The plan's 3D view: ${gl.getProgramInfoLog(program)}`);
  return program;
}

/** `fields`: `[name, how many numbers]`, in the order they lie in the buffer. */
function meshOf(gl, program, fields) {
  const array = gl.createVertexArray();
  const buffer = gl.createBuffer();
  const size = sizeOf(fields);
  gl.bindVertexArray(array);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  let at = 0;
  for (const [name, count] of fields) {
    const place = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(place);
    gl.vertexAttribPointer(place, count, gl.FLOAT, false, size * 4, at * 4);
    at += count;
  }
  let corners = 0;
  return {
    fill(numbers) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, numbers, gl.STATIC_DRAW);
      corners = numbers.length / size;
    },
    draw() {
      if (!corners) return;
      gl.bindVertexArray(array);
      gl.drawArrays(gl.TRIANGLES, 0, corners);
    },
    dispose() {
      gl.deleteVertexArray(array);
      gl.deleteBuffer(buffer);
    },
  };
}

/** Numbers written one after another in an array of the size they need. */
function writer(length) {
  const numbers = new Float32Array(length);
  let at = 0;
  return {
    numbers,
    /** `count` numbers of a list, from its `from`th. */
    copy(list, from, count) {
      for (let index = 0; index < count; index++) numbers[at++] = list[from + index];
    },
    add(...values) {
      for (const value of values) numbers[at++] = value;
    },
  };
}

const unit = (rgb) => rgb.map((value) => value / 255);
const lengthOf = (parts, list) =>
  parts.reduce(
    (sum, part) => part[list].reduce((total, { positions }) => total + positions.length, sum),
    0
  );

function facesOf(parts, base) {
  const faces = writer((lengthOf(parts, 'surfaces') / 3) * sizeOf(FACE_FIELDS));
  parts.forEach((part, index) => {
    for (const surface of part.surfaces) {
      const { rgb, opacity } = surfacePaint(surface, base);
      const [red, green, blue] = unit(rgb);
      const top = TOPS.has(surface.tone) ? 1 : 0;
      for (let from = 0; from < surface.positions.length; from += 3) {
        faces.copy(surface.positions, from, 3);
        faces.add(red, green, blue, opacity, index, top);
      }
    }
  });
  return faces.numbers;
}

function linesOf(parts, base) {
  const count = (lengthOf(parts, 'lines') / 6) * CORNERS.length;
  const lines = writer(count * sizeOf(LINE_FIELDS));
  parts.forEach((part, index) => {
    for (const line of part.lines) {
      const [red, green, blue] = unit(linePaint(line, base));
      for (let from = 0; from < line.positions.length; from += 6)
        for (const [end, side] of CORNERS) {
          lines.copy(line.positions, from + end * 3, 3);
          lines.copy(line.positions, from + (1 - end) * 3, 3);
          lines.add(red, green, blue, index, side);
        }
    }
  });
  return lines.numbers;
}

function textureOf(gl) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return texture;
}

/**
 * A scene for `PlanView`'s `setScene`. It throws where the context can't draw it.
 * @param {WebGL2RenderingContext} gl one of `expo-gl`'s shows each picture with `endFrameEXP`
 * @param {{ pixelRatio?: number }} [options] the screen's pixels in a point, for the lines
 */
export function planScene(gl, { pixelRatio = 1 } = {}) {
  const lineWidth = Math.max(LINE_LEAST, LINE_WIDTH * pixelRatio);
  const surfaces = programOf(gl, SURFACE, FILL);
  const strips = programOf(gl, LINE, SOFT);
  const faces = meshOf(gl, surfaces, FACE_FIELDS);
  const lines = meshOf(gl, strips, LINE_FIELDS);
  const texture = textureOf(gl);
  const places = (program, names) =>
    Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(program, name)]));
  const ofSurfaces = places(surfaces, ['matrix', 'shownParts', 'solidPass']);
  const ofLines = places(strips, ['matrix', 'shownParts', 'screen', 'width', 'nearer']);
  let view = null;
  let shown = null;
  let ground = [1, 1, 1];

  /** Clears the screen and says how much of each part shows. */
  const start = (camera, width, height) => {
    buildingPlan3dShownParts(view, camera).forEach((part, index) => {
      shown[index] = Math.round(part * 255);
    });
    gl.viewport(0, 0, width, height);
    gl.clearColor(...ground, 1);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const size = [ROW, shown.length / ROW, 0];
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, ...size, gl.RED, gl.UNSIGNED_BYTE, shown);
  };

  return {
    /** What it draws from now on: core's 3D view, in these colours (`view3dBase`). */
    setView(next, base) {
      view = next;
      ground = unit(base.ground);
      faces.fill(facesOf(view.parts, base));
      lines.fill(linesOf(view.parts, base));
      shown = new Uint8Array(ROW * Math.max(1, Math.ceil(view.parts.length / ROW)));
    },

    /** Draws it, `frame` the part of the screen it is fitted to (`cameraMatrix`). */
    draw(camera, frame = WHOLE) {
      if (!view) return;
      const { drawingBufferWidth: width, drawingBufferHeight: height } = gl;
      const matrix = cameraMatrix(camera, view.bounds, width / height, frame);
      const { near, far } = buildingPlan3dCamera.depths(camera, view.bounds);
      start(camera, width, height);

      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1, 1);
      gl.useProgram(surfaces);
      gl.uniformMatrix4fv(ofSurfaces.matrix, false, matrix);
      gl.uniform1i(ofSurfaces.shownParts, 0);
      gl.uniform1f(ofSurfaces.solidPass, 1);
      gl.disable(gl.BLEND);
      faces.draw();

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.useProgram(strips);
      gl.uniformMatrix4fv(ofLines.matrix, false, matrix);
      gl.uniform1i(ofLines.shownParts, 0);
      gl.uniform2f(ofLines.screen, width, height);
      gl.uniform1f(ofLines.width, lineWidth);
      gl.uniform1f(ofLines.nearer, (0.002 * far * near) / (far - near));
      lines.draw();

      gl.useProgram(surfaces);
      gl.uniform1f(ofSurfaces.solidPass, 0);
      faces.draw();
      gl.depthMask(true);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.bindVertexArray(null);
      gl.endFrameEXP?.();
    },

    /** Nothing but the ground: the plan over it is not opaque. */
    clear(rgb) {
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.clearColor(...unit(rgb), 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.endFrameEXP?.();
    },

    /** Frees what it holds of a context that goes on without it. */
    dispose() {
      view = null;
      faces.dispose();
      lines.dispose();
      gl.deleteTexture(texture);
      gl.deleteProgram(surfaces);
      gl.deleteProgram(strips);
    },
  };
}
