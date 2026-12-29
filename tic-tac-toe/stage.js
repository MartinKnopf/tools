// Puts the clay scene on the page and keeps it cheap enough for phones. The camera never moves, so after the
// first picture only the parts of the canvas where something changed are drawn again. A still scene costs nothing.

import * as THREE from 'three';
import * as kit from './clay/lib/claykit.js';
import { meta, build } from './scene.js';

const MAX_PIXEL_RATIO = 2;
const EDGE = 10;            // extra pixels around a changed part, for soft shadow edges

export function createStage(canvas) {
  /* ===========================
     Renderer and scene
     =========================== */
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.25, 80);
  const set = kit.claySet(scene, { ...meta.set, light: meta.light });
  set.key.shadow.mapSize.set(1024, 1024);
  kit.setupRenderer(renderer, set);
  renderer.shadowMap.autoUpdate = false;

  const live = build({ THREE, kit, scene, camera, set, aspect: canvas.clientWidth / canvas.clientHeight });

  /* Parts that are not redrawn must not differ from their neighbors, so the surface holds still.
     The faint clear coat is not visible at this size but costs a lot per pixel. */
  scene.traverse(({ material }) => {
    if (!material?.userData.clay) return;
    material.userData.clay.uClayBoil.value = 0;
    material.clearcoat = 0;
  });

  /* ===========================
     What changed since the last picture
     =========================== */
  const light = set.key.position.clone().normalize();
  const movers = live.movers.map((object) => ({ object, look: '', rect: null }));
  const box = new THREE.Box3();
  const corner = new THREE.Vector3();
  const point = new THREE.Vector3();
  let width = 0, height = 0;   // canvas size in device pixels

  /* A text that is different whenever the object looks different */
  function lookOf(object) {
    let look = '';
    object.traverseVisible((o) => {
      if (o.isMesh) look += o.geometry.id + ':' + o.matrixWorld.elements.map((n) => n.toFixed(4)) + ';';
    });
    return look;
  }

  /* Canvas rectangle [left, top, right, bottom] that holds the object and its shadow on the table */
  function rectOf(object) {
    box.setFromObject(object);
    const rect = [Infinity, Infinity, -Infinity, -Infinity];
    const include = (p) => {
      p.project(camera);
      const x = (p.x + 1) / 2 * width, y = (1 - p.y) / 2 * height;
      rect[0] = Math.min(rect[0], x); rect[1] = Math.min(rect[1], y);
      rect[2] = Math.max(rect[2], x); rect[3] = Math.max(rect[3], y);
    };
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
      include(point.copy(corner));
      include(point.copy(corner).addScaledVector(light, -corner.y / light.y));
    }
    return [
      Math.max(0, Math.floor(rect[0] - EDGE)), Math.max(0, Math.floor(rect[1] - EDGE)),
      Math.min(width, Math.ceil(rect[2] + EDGE)), Math.min(height, Math.ceil(rect[3] + EDGE)),
    ];
  }

  /* Collect rectangles, joining two of them when that leaves fewer pixels to draw */
  const areaOf = (r) => (r[2] - r[0]) * (r[3] - r[1]);
  const join = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
  function addRect(list, rect) {
    const partner = list.findIndex((r) => areaOf(join(r, rect)) <= areaOf(r) + areaOf(rect));
    if (partner < 0) return list.push(rect);
    const [r] = list.splice(partner, 1);
    addRect(list, join(r, rect));
  }

  function changedRects() {
    const rects = [];
    scene.updateMatrixWorld();
    for (const m of movers) {
      const look = lookOf(m.object);
      if (look === m.look) continue;
      m.look = look;
      if (m.rect) addRect(rects, m.rect);
      m.rect = look ? rectOf(m.object) : null;
      if (m.rect) addRect(rects, m.rect);
    }
    return rects;
  }

  /* ===========================
     Drawing
     =========================== */

  /* Draw one rectangle. The view offset also skips all models outside of it. */
  function drawRect([left, top, right, bottom]) {
    const w = right - left, h = bottom - top;
    if (w <= 0 || h <= 0) return;
    const ratio = renderer.getPixelRatio();
    camera.setViewOffset(width, height, left, top, w, h);
    renderer.setViewport(left / ratio, (height - bottom) / ratio, w / ratio, h / ratio);
    renderer.setScissor(left / ratio, (height - bottom) / ratio, w / ratio, h / ratio);
    renderer.setScissorTest(true);
    renderer.render(scene, camera);
    camera.clearViewOffset();
  }

  function draw(rects) {
    if (!rects.length) return;
    renderer.shadowMap.needsUpdate = true;
    rects.forEach(drawRect);
  }

  let quality = 1;             // lowered when the phone can't keep up
  function resize() {
    const ratio = Math.max(1, Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO) * quality);
    renderer.setPixelRatio(ratio);
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    width = canvas.width;
    height = canvas.height;
    camera.clearViewOffset();
    live.resize(width / height);
    movers.forEach((m) => { m.look = ''; });
    changedRects();
    draw([[0, 0, width, height]]);
  }

  /* ===========================
     Time
     =========================== */
  let playing = false, last = 0, time = 0, frame = 0;
  let drew = false, drawn = 0, late = 0;

  function loop(now) {
    if (!playing) return;
    requestAnimationFrame(loop);
    const passed = now - last;
    last = now;

    /* If more than half of 20 drawn frames took over 45 ms, go on with fewer pixels */
    if (drew) {
      drawn++;
      if (passed > 45) late++;
      if (drawn === 20) {
        if (late > 10 && quality > 0.5) { quality *= 0.8; resize(); }
        drawn = late = 0;
      }
    }

    drew = false;
    time += Math.min(passed / 1000, 0.1);
    const next = Math.floor(time * meta.fps);
    if (next === frame) return;
    frame = next;
    live.update(frame / meta.fps);
    const rects = changedRects();
    draw(rects);
    drew = rects.length > 0;
  }

  live.update(0);
  resize();

  return {
    live,
    play() {
      if (playing) return;
      playing = true;
      drew = false;
      last = performance.now();
      requestAnimationFrame(loop);
    },
    pause() { playing = false; },
    resize,
    /* Color of the canvas at a point given in fractions, as CSS color */
    sample(u, v) {
      const gl = renderer.getContext(), px = new Uint8Array(4);
      gl.readPixels(Math.floor(u * width), Math.floor((1 - v) * height), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return `rgb(${px[0]} ${px[1]} ${px[2]})`;
    },
  };
}
