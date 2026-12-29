// "A cream clay board on a tabletop with a rolled # grid. Red X and blue O pieces are rolled and bent into shape on it, while a red and a
// blue clay player sit behind the board, watch every move and hop when they win."
//
// This file is only the clay view. The rules live in index.html, which drives the view through the functions that
// build() returns. All motion happens in update(t). stage.js shows it on the page.

export const meta = {
  size: [1280, 960],
  fps: 30,
  loop: false,
  still: 0,
  light: 'studio',
  set: { backdrop: 0xeccdac, size: 7, back: 5.5, shadowSize: 4.2 },
  lens: false,
};

/* ===========================
   Constants
   =========================== */
const COLORS = {
  X: 0xcf6f5c,
  O: 0x6a9dbd,
  board: 0xf1e6d2,
  grid: 0x94705e,
  win: 0xf0b63f,
  cheek: 0xf2b3a2,
  dark: 0x4a3028,
  wood: 0xc99a66,
};

/* Clay settings of everything seen close up: deep finger marks with darker hollows */
const MARKS = { scale: 3.2, detail: 1.8, prints: 0.9, grip: 0.45 };

const PITCH = 1.1;     // distance between two cell centers
const TOP = 0.28;      // height of the board surface
const BEAT = 1 / 12;   // length of one stop-motion pose
const STAGE = 1 / 20;  // time each modelling stage of a marker is shown
const BUILD = 10 * BEAT; // time it takes to model a marker

const cellX = (i) => ((i % 3) - 1) * PITCH;
const cellZ = (i) => (Math.floor(i / 3) - 1) * PITCH;

/* Moves shown by the headless renderer, which has no game attached: [time, action] */
const DEMO = [
  [0.0, (v) => v.setTurn('X')],
  [1.0, (v) => { v.place(4, 'X'); v.setTurn('O'); }],
  [2.0, (v) => { v.place(1, 'O'); v.setTurn('X'); }],
  [3.0, (v) => { v.place(0, 'X'); v.setTurn('O'); }],
  [4.0, (v) => { v.place(8, 'O'); v.setTurn('X'); }],
  [5.0, (v) => { v.place(6, 'X'); v.setTurn('O'); }],
  [6.0, (v) => { v.place(2, 'O'); v.setTurn('X'); }],
  [7.0, (v) => { v.place(3, 'X'); v.win([0, 3, 6], 'X'); }],
  [12.0, (v) => { v.clear(); v.setTurn('X'); }],
];

export function build({ THREE, kit, scene, camera, aspect, headless }) {
  const { sd, op, piece, eye, squash, hop, ease } = kit;

  /* ===========================
     Camera
     =========================== */
  const fit = (a) => kit.frame(camera, a, {
    target: [0, 0.1, -0.52], dir: [0, 1.7, 1], width: 4.3, height: 4.85, fov: 28,
    tallDir: [0, 1.7, 1], tallTarget: [0, 0.1, -0.52], tallWidth: 4.0, tallHeight: 4.85, tallFov: 30,
  });
  fit(aspect);

  /* ===========================
     Board
     =========================== */
  const slab = piece(sd.box(0, 0.14, 0, 1.72, 0.14, 1.72, 0.12), [-1.9, 0, -1.9, 1.9, 0.42, 1.9], COLORS.board,
    { seed: 2, detail: 20, dents: 9, flats: 14, lumps: 1.3, material: { scale: 2.4, detail: 1.7, prints: 0.9, grip: 0.45 } });
  scene.add(slab);

  /* Four rolled coils, two of them laid across the other two */
  const roll = (from, to, bend) => {
    const points = [];
    for (let i = 0; i <= 8; i++) {
      const p = i / 8;
      const sway = Math.sin(p * Math.PI * 2 + bend) * 0.022;
      points.push([
        from[0] + (to[0] - from[0]) * p + (from[2] !== to[2] ? sway : 0),
        from[1] + Math.abs(Math.sin(p * 9 + bend)) * 0.008,
        from[2] + (to[2] - from[2]) * p + (from[0] !== to[0] ? sway : 0),
      ]);
    }
    return sd.coil(points, 0.07, 0.062);
  };
  const half = PITCH / 2;
  const grid = piece(op.blend(0.02,
    roll([-half, 0.31, -1.52], [-half, 0.31, 1.5], 0.4),
    roll([half, 0.31, -1.5], [half, 0.31, 1.54], 2.1),
    roll([-1.53, 0.35, -half], [1.5, 0.35, -half], 1.2),
    roll([-1.5, 0.35, half], [1.53, 0.35, half], 3.3)),
  [-1.75, 0.18, -1.75, 1.75, 0.52, 1.75], COLORS.grid, { seed: 5, detail: 36, lumps: 1.2, dents: 3, floor: null, material: MARKS });
  scene.add(grid);

  /* ===========================
     X and O pieces
     =========================== */
  const shapeX = op.blend(0.05,
    sd.coil([[-0.27, 0.1, -0.27], [0.02, 0.11, -0.01], [0.27, 0.1, 0.27]], 0.112, 0.104),
    sd.coil([[0.27, 0.1, -0.26], [0.0, 0.15, 0.0], [-0.27, 0.1, 0.27]], 0.108, 0.114));

  const ring = [];
  for (let i = 0; i <= 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const r = 0.275 + 0.012 * Math.sin(a * 3);
    ring.push([Math.cos(a) * r, 0.1, Math.sin(a) * r]);
  }
  const shapeO = sd.coil(ring, 0.108);

  const box = [-0.48, 0, -0.48, 0.48, 0.34, 0.48];
  const master = {
    X: piece(shapeX, box, COLORS.X, { seed: 11, detail: 46, dents: 3, lumps: 1.4, material: MARKS }),
    O: piece(shapeO, box, COLORS.O, { seed: 12, detail: 46, dents: 4, lumps: 1.4, material: MARKS }),
  };

  /* Every marker is modelled on the board: a stop-motion replacement series, one sculpt per pose.
     The clay gets thinner as it gets longer, so its volume stays about the same. */
  const lerp = (a, b, q) => a + (b - a) * q;

  /* X: a ball is rolled out into the first coil, then a second one is rolled out across it */
  const coil1 = (q) => sd.coil([-1, 0, 1].map((e) => [e * 0.27 * q, lerp(0.19, 0.105, q), e * 0.27 * q]), lerp(0.19, 0.11, q));
  const coil2 = (q) => sd.coil([-1, 0, 1].map((e) => [-e * 0.27 * q, lerp(0.3, e ? 0.1 : 0.15, q), e * 0.27 * q]), lerp(0.17, 0.11, q));
  const steps = [0, 0.17, 0.35, 0.52, 0.7, 0.85];
  const stagesX = [
    ...steps.map(coil1),
    coil1(1),
    ...steps.map((q) => op.blend(0.02, coil1(1), coil2(q))),
  ];

  /* O: a ball is rolled out into a snake, then the snake is bent round until its ends meet */
  const snake = (length, bend, radius) => {
    const R = length / bend;
    const shift = R * (1 - bend / (Math.PI * 2));
    const points = [];
    for (let i = 0; i <= 20; i++) {
      const a = (i / 20 - 0.5) * bend;
      points.push([Math.sin(a) * R, radius, Math.cos(a) * R - shift]);
    }
    return sd.coil(points, radius);
  };
  /* Length, bend and radius of the snake at its key poses, with one pose in between each pair */
  const keys = [[0.05, 0.1, 0.22], [0.3, 0.1, 0.19], [0.62, 0.2, 0.15], [0.95, 1.2, 0.13], [1.2, 2.7, 0.12], [1.4, 4, 0.112], [1.55, 5.2, 0.108]];
  const stagesO = keys.flatMap((key, i) => {
    const after = keys[i + 1];
    return after ? [snake(...key), snake(...key.map((n, k) => (n + after[k]) / 2))] : [snake(...key)];
  });

  const stageBox = [-0.56, 0, -0.56, 0.56, 0.56, 0.56];
  const sculptStages = (shapes, player, seed) => shapes.map((shape) =>
    piece(shape, stageBox, COLORS[player], { seed, detail: 40, dents: 2, lumps: 1.2, material: MARKS }).geometry);
  const stages = { X: sculptStages(stagesX, 'X', 11), O: sculptStages(stagesO, 'O', 12) };

  /* One piece per cell and player. They wait hidden until they are placed. */
  const makePiece = (player, i) => {
    const group = new THREE.Group();
    const mesh = master[player].clone();
    mesh.rotation.y = player === 'X' ? Math.sin(i * 2.7 + 1) * 0.16 : i * 1.9;
    group.add(mesh);
    group.position.set(cellX(i) + Math.sin(i * 5.1) * 0.02, TOP, cellZ(i) + Math.cos(i * 3.7) * 0.02);
    group.visible = false;
    scene.add(group);
    return { group, mesh, cell: i, placedAt: null, clearedAt: null };
  };
  const pieces = { X: [], O: [] };
  for (let i = 0; i < 9; i++) for (const p of ['X', 'O']) pieces[p].push(makePiece(p, i));
  const allPieces = [...pieces.X, ...pieces.O];

  /* Yellow pads that slide under the three winning pieces */
  const padMaster = piece(sd.cylinder(0, 0.03, 0, 0.44, 0.03, 0.028), [-0.5, 0, -0.5, 0.5, 0.12, 0.5], COLORS.win,
    { seed: 21, detail: 50, lumps: 0.6, dents: 0, floor: null });
  const pads = [0, 1, 2].map((i) => {
    const pad = padMaster.clone();
    pad.rotation.y = i * 2;
    pad.visible = false;
    scene.add(pad);
    return pad;
  });

  /* A small ball of clay that marks the cell under the pointer */
  const ballShape = sd.sphere(0, 0.1, 0, 0.11);
  const ballBox = [-0.16, 0, -0.16, 0.16, 0.26, 0.16];
  const ball = {
    X: piece(ballShape, ballBox, COLORS.X, { seed: 31, detail: 50, dents: 0 }),
    O: piece(ballShape, ballBox, COLORS.O, { seed: 32, detail: 50, dents: 0 }),
  };
  const hint = { X: ball.X.clone(), O: ball.O.clone() };
  scene.add(hint.X, hint.O);

  /* ===========================
     The two players
     =========================== */
  const torso = op.blend(0.14, sd.ellipsoid(0, 0.3, 0, 0.46, 0.34, 0.4), sd.ellipsoid(0, 0.62, 0.02, 0.36, 0.34, 0.33));
  const arm = (s) => sd.coil([[s * 0.36, 0.42, 0.1], [s * 0.5, 0.26, 0.26], [s * 0.42, 0.12, 0.44]], 0.135, 0.13);
  const smile = sd.coil([[-0.09, 0.615, 0.355], [-0.05, 0.58, 0.375], [0, 0.565, 0.38], [0.05, 0.58, 0.375], [0.09, 0.615, 0.355]], 0.022);
  const frown = sd.coil([[-0.095, 0.5, 0.39], [-0.055, 0.57, 0.385], [0, 0.6, 0.37], [0.055, 0.57, 0.385], [0.095, 0.5, 0.39]], 0.022);

  const hats = {
    X: piece(shapeX, box, COLORS.board, { seed: 13, detail: 50, material: MARKS }),
    O: piece(shapeO, box, COLORS.board, { seed: 14, detail: 50, material: MARKS }),
  };

  const makePlayer = (name, x, seed) => {
    const group = new THREE.Group();
    group.add(piece(op.blend(0.06, torso, arm(-1), arm(1)), [-0.72, 0, -0.5, 0.72, 1.05, 0.62], COLORS[name],
      { seed, detail: 42, dents: 4, lumps: 1.3, material: MARKS }));
    group.add(piece(op.union(
      op.skin(torso, sd.sphere(-0.235, 0.63, 0.29, 0.07), 0.03, 0.02),
      op.skin(torso, sd.sphere(0.235, 0.63, 0.29, 0.07), 0.03, 0.02)),
    [-0.4, 0.5, 0.1, 0.4, 0.78, 0.45], COLORS.cheek, { seed: seed + 1, detail: 90, lumps: 0.3, dents: 0, floor: null }));

    /* Two mouths, swapped when the player loses */
    const [happy, sad] = [smile, frown].map((shape) => {
      const mouth = piece(shape, [-0.16, 0.44, 0.26, 0.16, 0.7, 0.5], COLORS.dark, { seed: seed + 2, detail: 130, lumps: 0.2, dents: 0, floor: null });
      group.add(mouth);
      return mouth;
    });

    const eyes = [-1, 1].map((s) => {
      const e = eye(0.105);
      e.position.set(s * 0.13, 0.77, 0.28);
      group.add(e);
      return e;
    });

    /* Each player wears their own mark as a hat, in cream so it stands out */
    const hat = hats[name].clone();
    hat.scale.setScalar(0.62);
    hat.position.set(0, 0.89, -0.06);
    hat.rotation.set(0.12, name === 'X' ? 0.1 : 0.5, 0);
    group.add(hat);

    group.position.set(x, 0, -2.3);
    group.rotation.y = -x * 0.14;
    scene.add(group);
    return { name, group, eyes, happy, sad, x };
  };
  const players = [makePlayer('X', -1.0, 41), makePlayer('O', 1.0, 51)];

  /* ===========================
     Things left lying around the table
     =========================== */
  const addBall = (player, x, z, size) => {
    const b = ball[player].clone();
    b.position.set(x, 0, z);
    b.scale.setScalar(size);
    b.rotation.y = x * 3;
    scene.add(b);
  };
  addBall('X', -2.35, -0.95, 1.9);
  addBall('X', -2.62, -0.45, 1.1);
  addBall('O', 2.2, -1.6, 1.5);
  addBall('O', 2.6, -1.15, 2.1);
  addBall('O', 2.05, 1.6, 1);
  addBall('X', -2.1, 1.35, 1.2);

  /* Rolling pin on the right, modelling tool on the left */
  const pin = new THREE.Group();
  pin.add(piece(sd.capsule([0, 0.2, -0.62], [0, 0.2, 0.62], 0.19), [-0.25, 0, -0.9, 0.25, 0.45, 0.9], COLORS.wood, { seed: 61, detail: 30, dents: 0, lumps: 0.4 }));
  pin.add(piece(op.union(sd.capsule([0, 0.2, -1.0], [0, 0.2, -0.7], 0.08), sd.capsule([0, 0.2, 0.7], [0, 0.2, 1.0], 0.08)),
    [-0.15, 0.05, -1.15, 0.15, 0.35, 1.15], COLORS.X, { seed: 62, detail: 40, dents: 0, lumps: 0.4 }));
  pin.position.set(2.5, 0, 0.5);
  pin.rotation.y = -0.22;
  scene.add(pin);

  const tool = new THREE.Group();
  tool.add(piece(sd.capsule([0, 0.09, -0.1], [0, 0.08, 0.85], 0.085, 0.07), [-0.15, 0, -0.25, 0.15, 0.22, 1], COLORS.wood, { seed: 63, detail: 50, dents: 0, lumps: 0.4 }));
  tool.add(piece(sd.ellipsoid(0, 0.09, -0.42, 0.12, 0.04, 0.4), [-0.18, 0, -0.9, 0.18, 0.18, 0.05], COLORS.win, { seed: 64, detail: 60, dents: 0, lumps: 0.4 }));
  tool.position.set(-2.6, 0, 0.55);
  tool.rotation.y = 0.3;
  scene.add(tool);

  /* ===========================
     View state, changed by the game
     =========================== */
  let demoStep = 0;
  let now = 0;               // time of the last pose
  let turn = null;           // player to move
  let turnAt = 0;
  let result = null;         // { winner, combo, at }, winner is null for a draw
  let hovered = -1;
  let lastCell = 4;          // where the players look
  const next = () => now + 1 / meta.fps;

  const view = {
    /* Model a piece on the board. With instant it is simply there. */
    place(cell, player, instant) {
      const p = pieces[player][cell];
      p.placedAt = instant ? -10 : next();
      p.clearedAt = null;
      lastCell = cell;
    },
    /* Take all pieces off the board */
    clear() {
      allPieces.forEach((p) => { if (p.placedAt !== null && p.clearedAt === null) p.clearedAt = next() + (p.cell % 3) * BEAT; });
      result = null;
      lastCell = 4;
    },
    setTurn(player) {
      if (turn !== player) turnAt = next() + BUILD;
      turn = player;
    },
    win(combo, winner) {
      result = { winner, combo, at: next() + BUILD };
      turn = null;
    },
    draw() {
      result = { winner: null, combo: [], at: next() + BUILD };
      turn = null;
    },
    hover(cell) { hovered = cell; },
    /* Screen rectangles of the nine cells as fractions of the canvas, for the buttons on top of it */
    cellRects() {
      camera.updateMatrixWorld();
      const v = new THREE.Vector3();
      return Array.from({ length: 9 }, (_, i) => {
        const xs = [], ys = [];
        for (const dx of [-0.5, 0.5]) for (const dz of [-0.5, 0.5]) {
          v.set(cellX(i) + dx * PITCH, TOP, cellZ(i) + dz * PITCH).project(camera);
          xs.push((v.x + 1) / 2);
          ys.push((1 - v.y) / 2);
        }
        const left = Math.min(...xs), top = Math.min(...ys);
        return { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
      });
    },
  };

  /* ===========================
     Poses
     =========================== */

  /* Once a marker has its final shape it is pressed onto the board: squash per frame */
  const PRESS = [0.72, 0.85, 1.08];

  function posePiece(p, player, t) {
    const age = p.placedAt === null ? -1 : t - p.placedAt;
    p.group.visible = age >= -1e-6;
    if (!p.group.visible) return;

    /* Leaving: stretch up and shrink away */
    if (p.clearedAt !== null && t >= p.clearedAt) {
      const q = (t - p.clearedAt) / (4 * BEAT);
      if (q >= 1) {
        p.placedAt = p.clearedAt = null;
        p.group.visible = false;
        return;
      }
      squash(p.group, 1 + q * 0.4);
      p.group.scale.multiplyScalar(1 - q);
      p.group.position.y = TOP + q * 0.7;
      return;
    }

    const step = Math.floor(age / STAGE + 1e-6);
    const series = stages[player];
    let y = 0;
    let s = PRESS[step - series.length] || 1;

    /* Show the clay of this stage. It pops up small and wiggles back and forth while it is rolled. */
    const modelling = step < series.length;
    p.mesh.geometry = modelling ? series[step] : master[player].geometry;
    p.mesh.position.x = modelling ? Math.sin(step * 1.3) * 0.035 : 0;
    if (step === 0) s = 0.8;

    /* After a win the three winners hop in turn, the others sag. A draw flattens everybody a little. */
    if (result && p.clearedAt === null && t >= result.at) {
      const place = result.combo.indexOf(p.cell);
      const since = t - result.at - Math.max(0, place) * 2 * BEAT;
      if (place >= 0) {
        y = 0.05;
        if (since > 0 && since < 2.4) {
          const h = hop(since, 0.8, 0.45);
          y += h.y;
          s = h.s;
        }
      } else {
        s = 1 - 0.3 * ease.out(Math.min(1, (t - result.at) / 0.33));
      }
    }
    squash(p.group, s);
    p.group.position.y = TOP + y;
  }

  function posePlayer(player, t) {
    const { group, eyes, happy, sad, name, x } = player;
    let y = 0, s = 1, lean = 0, focus = 0.45;

    if (result && t >= result.at) {
      const since = t - result.at;
      if (result.winner === name) {
        /* Three jumps for joy, then a proud stretch */
        const h = hop(since, 0.8, 0.32);
        if (since < 2.4) { y = h.y; s = h.s; lean = Math.sin(since * 7) * 0.08; } else s = 1.06;
        focus = 0.1;
      } else {
        /* Slump, and shake the head after a draw */
        s = 1 - (result.winner ? 0.3 : 0.14) * ease.out(Math.min(1, since / 0.33));
        if (!result.winner && since < 1.2) lean = Math.sin(since * 13) * 0.09;
        focus = 0.75;
      }
    } else if (turn === name && t >= turnAt) {
      /* The player to move bounces now and then */
      const since = (t - turnAt) % 2.5;
      if (since < 0.75) { const h = hop(since, 0.75, 0.22); y = h.y; s = h.s; }
    }

    /* Blink for two frames every few seconds, each player at their own time */
    const beat = Math.floor(t / BEAT);
    const shut = (beat + (name === 'X' ? 0 : 23)) % 47 < 2;

    sad.visible = Boolean(result && result.winner && result.winner !== name && t >= result.at);
    happy.visible = !sad.visible;
    group.position.y = y;
    group.rotation.z = lean;
    squash(group, s);

    /* Look between the viewer and the cell that matters */
    const cell = hovered >= 0 && turn ? hovered : lastCell;
    const lookX = (cellX(cell) - x) * focus;
    const lookZ = cellZ(cell) + 2.3;
    eyes.forEach((e) => {
      /* A shut eye turns to the camera, so it shows as a thin line */
      if (shut) e.rotation.set(-1.04, 0, 0);
      else e.rotation.set(-0.85 + focus * 1.1, Math.atan2(lookX, lookZ + 0.8), 0);
      e.scale.y = shut ? 0.12 : 1;
    });
  }

  function update(t) {
    now = t;
    while (headless && demoStep < DEMO.length && DEMO[demoStep][0] <= t + 1e-6) DEMO[demoStep++][1](view);

    pieces.X.forEach((p) => posePiece(p, 'X', t));
    pieces.O.forEach((p) => posePiece(p, 'O', t));
    players.forEach((p) => posePlayer(p, t));

    /* Winning pads grow in one after the other */
    pads.forEach((pad, i) => {
      const since = result && result.combo.length ? t - result.at - i * 2 * BEAT : -1;
      pad.visible = since >= 0;
      if (!pad.visible) return;
      const grow = Math.max(0.2, ease.back(Math.min(1, since / 0.33)));
      pad.position.set(cellX(result.combo[i]), TOP - 0.005, cellZ(result.combo[i]));
      pad.scale.set(grow, 1, grow);
    });

    /* The hint ball bobs in the hovered cell */
    for (const name of ['X', 'O']) {
      hint[name].visible = hovered >= 0 && turn === name;
      if (!hint[name].visible) continue;
      const up = Math.floor(t / BEAT) % 8 < 4;
      hint[name].position.set(cellX(hovered), TOP + (up ? 0.05 : 0), cellZ(hovered));
      squash(hint[name], up ? 1.06 : 0.94);
    }
  }

  /* Everything that can move. The stage redraws only where one of these changed. */
  const movers = [...allPieces.map((p) => p.group), ...pads, hint.X, hint.O, ...players.map((p) => p.group)];

  return { ...view, update, movers, resize: fit };
}
