"use strict";

const MAX_SPEED = 340;
const ACCEL = 210;
const BRAKE_POWER = 470;
const DRAG = 32;
const DOOR_DRAG = 60;
const OPEN_DOOR_CAP = 250;
const STOP_SPEED = 44;
const TRAIN_LEN = 214;
const GAP_CAP = 980;
const GAP_START = 660;
const LUNGE_RANGE = 230;
const INTRUDE_TIME = 0.72;
const PX_PER_M = 8;
const GRACE = 1.7;

const NAMES = [
  "Oak Street",
  "Mill Crossing",
  "Riverside",
  "Lantern Yard",
  "Harbor Bend",
  "Old Market",
  "Greyfields",
  "North Tunnel",
  "Blackwood",
  "Widow's Halt",
  "Cinder Vale",
  "Last Light",
  "Hollow End",
  "Red Signal",
  "Quiet Mile",
  "Ash Terminal"
];

const COATS = ["#d7ecff", "#f0d7b0", "#e7b3c2", "#c5d6a3", "#f3e27a", "#d0c4f0"];

const canvas = document.getElementById("view");
const ctx = canvas.getContext("2d", { alpha: false });
const el = {
  score: document.getElementById("score"),
  best: document.getElementById("best"),
  doorLamp: document.getElementById("doorLamp"),
  speedRead: document.getElementById("speedRead"),
  speedFill: document.getElementById("speedFill"),
  speedBar: document.getElementById("speedBar"),
  hordeMark: document.getElementById("hordeMark"),
  gapRead: document.getElementById("gapRead"),
  gapFill: document.getElementById("gapFill"),
  gapBar: document.getElementById("gapBar"),
  nextRead: document.getElementById("nextRead"),
  intrude: document.getElementById("intrude"),
  intrudeFill: document.getElementById("intrudeFill"),
  statusLine: document.getElementById("statusLine"),
  toast: document.getElementById("toast"),
  live: document.getElementById("live"),
  openBtn: document.getElementById("openBtn"),
  closeBtn: document.getElementById("closeBtn"),
  brakeBtn: document.getElementById("brakeBtn"),
  goBtn: document.getElementById("goBtn"),
  startBtn: document.getElementById("startBtn"),
  againBtn: document.getElementById("againBtn"),
  resumeBtn: document.getElementById("resumeBtn"),
  muteBtn: document.getElementById("muteBtn"),
  menu: document.getElementById("menu"),
  gameover: document.getElementById("gameover"),
  paused: document.getElementById("paused"),
  deathTitle: document.getElementById("deathTitle"),
  finalScore: document.getElementById("finalScore"),
  finalDetail: document.getElementById("finalDetail"),
  finalBest: document.getElementById("finalBest"),
  flash: document.getElementById("flash")
};

const held = { go: new Set(), brake: new Set() };
const keys = new Set();

let w = 800;
let h = 600;
let state = "menu";
let paused = false;
let trainY = 0;
let speed = 0;
let door = 0;
let doorTarget = 0;
let gap = GAP_START;
let score = 0;
let best = loadNum("midnight-line-best");
let stations = [];
let nextIndex = 0;
let cursorY = 0;
let intruder = 0;
let time = 0;
let grace = 0;
let shake = 0;
let flash = 0;
let flashColor = "255, 217, 168";
let stopsMade = 0;
let stationsMissed = 0;
let deathReason = "";
let deathT = 0;
let demoT = 0;
let demoY = 0;
let smokes = [];
let sparks = [];
let floats = [];
let toastTimer = 0;
let lastStatus = "";
let beatAcc = 0;
let audioCd = 0;
let actx = null;
let master = null;
let engine = null;
let muted = loadBool("midnight-line-mute");

el.best.textContent = String(best);
syncMute();

function loadNum(key) {
  try { return Number(localStorage.getItem(key)) || 0; } catch (e) { return 0; }
}

function loadBool(key) {
  try { return localStorage.getItem(key) === "1"; } catch (e) { return false; }
}

function store(key, value) {
  try { localStorage.setItem(key, value); } catch (e) { /* private mode */ }
}

function stationSpec(i) {
  return {
    pax: 3 + Math.floor(i * 0.75),
    plat: Math.max(220, 540 - i * 22),
    board: Math.min(0.82, 0.44 + i * 0.03),
    approach: 1760 + i * 230
  };
}

function makeStation(i, y, spec) {
  return {
    i,
    y,
    pax: spec.pax,
    plat: spec.plat,
    board: spec.board,
    boarded: 0,
    status: "ahead",
    name: NAMES[i] || "Outpost " + (i + 1),
    side: i % 2 === 0 ? 1 : -1,
    timer: 0,
    bell: false
  };
}

function resetRun() {
  trainY = 0;
  speed = 0;
  door = 0;
  doorTarget = 0;
  gap = GAP_START;
  score = 0;
  stations = [];
  nextIndex = 0;
  cursorY = stationSpec(0).approach;
  intruder = 0;
  time = 0;
  grace = GRACE;
  shake = 0;
  flash = 0;
  stopsMade = 0;
  stationsMissed = 0;
  deathReason = "";
  deathT = 0;
  smokes = [];
  sparks = [];
  floats = [];
  beatAcc = 0;
  lastStatus = "";
  ensureStations();
}

function ensureStations() {
  while (cursorY < trainY + 5400) {
    const spec = stationSpec(nextIndex);
    stations.push(makeStation(nextIndex, cursorY, spec));
    nextIndex += 1;
    cursorY += spec.plat + stationSpec(nextIndex).approach;
  }
  while (
    stations.length &&
    (stations[0].status === "done" || stations[0].status === "missed") &&
    stations[0].y + stations[0].plat < trainY - 2800
  ) {
    stations.shift();
  }
}

function upcoming() {
  for (let i = 0; i < stations.length; i++) {
    const s = stations[i];
    if (s.status === "ahead" || s.status === "arrived") return s;
  }
  return null;
}

function hordePace(index) {
  return Math.min(268, 96 + index * 15);
}

function chaseSpeed(index) {
  let v = hordePace(index);
  if (door > 0.4 && speed < STOP_SPEED + 24) v += 86;
  else if (door > 0.4 && gap < 420) v += 58;
  return v;
}

function noteScore() {
  if (score > best) {
    best = score;
    store("midnight-line-best", String(best));
  }
}

function toast(text) {
  el.toast.textContent = text;
  el.toast.classList.add("show");
  toastTimer = 1.35;
  el.live.textContent = text;
}

function setDoor(open) {
  const next = open ? 1 : 0;
  if (doorTarget === next) return;
  doorTarget = next;
  clack();
  if (!open && score > 0) whistle();
}

function die(reason) {
  if (state !== "play") return;
  state = "dying";
  deathReason = reason;
  deathT = 0;
  shake = 14;
  flash = 0.72;
  flashColor = "180, 24, 16";
  document.body.dataset.state = "dying";
  sting();
  stopEngine();
}

function markStop(s) {
  if (!s || s.counted || s.boarded <= 0) return;
  s.counted = true;
  stopsMade += 1;
}

function finishDeath() {
  for (let i = 0; i < stations.length; i++) {
    if (stations[i].status === "arrived") markStop(stations[i]);
  }
  state = "dead";
  paused = false;
  const inside = deathReason === "inside";
  el.deathTitle.textContent = inside ? "They got inside" : "The horde took the train";
  el.finalScore.textContent = String(score);
  const stopWord = stopsMade === 1 ? "stop" : "stops";
  el.finalDetail.textContent = stopsMade + " " + stopWord + " made · " + stationsMissed + " passed by";
  el.finalBest.textContent = score >= best && score > 0 ? "New best." : "Best is " + best + ".";
  el.gameover.hidden = false;
  el.paused.hidden = true;
  document.body.dataset.state = "dead";
  el.live.textContent = el.deathTitle.textContent + ". " + score + " passengers saved.";
  el.againBtn.focus();
}

function start() {
  resetRun();
  state = "play";
  paused = false;
  audioOn();
  el.menu.hidden = true;
  el.gameover.hidden = true;
  el.paused.hidden = true;
  document.body.dataset.state = "play";
  toast("They're behind you");
}

function setPaused(on) {
  if (state !== "play" && !(state === "paused")) return;
  if (on && state === "play") {
    state = "paused";
    paused = true;
    keys.clear();
    held.go.clear();
    held.brake.clear();
    el.goBtn.classList.remove("held");
    el.brakeBtn.classList.remove("held");
    el.paused.hidden = false;
    document.body.dataset.state = "paused";
    stopEngine();
  } else if (!on && state === "paused") {
    state = "play";
    paused = false;
    el.paused.hidden = true;
    document.body.dataset.state = "play";
  }
}

function going() {
  return held.go.size > 0 || keys.has("KeyW") || keys.has("ArrowUp");
}

function braking() {
  return held.brake.size > 0 || keys.has("KeyS") || keys.has("ArrowDown");
}

function update(dt) {
  time += dt;
  audioCd = Math.max(0, audioCd - dt);
  const prevDoor = door;
  const doorRate = doorTarget < door ? 3.5 : 2.15;
  door += Math.sign(doorTarget - door) * doorRate * dt;
  if ((doorTarget - prevDoor) * (doorTarget - door) < 0) door = doorTarget;
  door = Math.max(0, Math.min(1, door));

  let accel = -DRAG;
  if (going()) accel = ACCEL;
  if (braking()) accel = -BRAKE_POWER;
  if (door > 0.15) accel -= DOOR_DRAG;
  const cap = door > 0.15 ? OPEN_DOOR_CAP : MAX_SPEED;
  speed += accel * dt;
  if (speed > cap) speed = Math.max(cap, speed - 170 * dt);
  speed = Math.max(0, Math.min(MAX_SPEED, speed));
  if (braking() && speed > 50) shake = Math.max(shake, 2.2);

  trainY += speed * dt;
  ensureStations();
  updateStations(dt);

  const s = upcoming();
  const paceIndex = s ? s.i : nextIndex;
  if (grace > 0) grace -= dt;
  else {
    gap += (speed - chaseSpeed(paceIndex)) * dt;
    if (gap > GAP_CAP) gap = GAP_CAP;
    if (gap < 0) gap = 0;
  }

  if (door > 0.45 && gap < LUNGE_RANGE && doorTarget === 1) {
    intruder += dt;
    shake = Math.max(shake, 3 + intruder * 6);
    if (intruder >= INTRUDE_TIME) {
      die("inside");
      return;
    }
  } else {
    intruder = Math.max(0, intruder - dt * (doorTarget === 0 ? 3.2 : 2.6));
  }
  if (gap <= 0.5) {
    die(door > 0.35 ? "inside" : "eaten");
    return;
  }

  if (gap < 180) shake = Math.max(shake, (180 - gap) / 50);
  updateFx(dt);
  updateAudio(dt);
  if (toastTimer > 0) {
    toastTimer -= dt;
    if (toastTimer <= 0) el.toast.classList.remove("show");
  }
  shake *= Math.exp(-dt * 5.5);
}

function updateStations(dt) {
  const rear = trainY - TRAIN_LEN;
  const front = trainY;
  for (let i = 0; i < stations.length; i++) {
    const s = stations[i];
    if (s.status === "done" || s.status === "missed") continue;
    const overlap = overlapAmount(rear, front, s.y, s.y + s.plat);
    const passed = rear > s.y + s.plat - 2;
    s.overlap = overlap;

    if (s.status === "ahead" && !s.bell && front > s.y - 720 && front < s.y + s.plat) {
      s.bell = true;
      bell();
    }

    if (s.status === "ahead" && overlap > 40 && !passed) s.status = "arrived";

    const boarding = s.status === "arrived" && !passed && overlap > 40 &&
      speed <= STOP_SPEED && door > 0.82 && s.boarded < s.pax;
    if (boarding) {
      s.timer += dt;
      while (s.timer >= s.board && s.boarded < s.pax) {
        s.timer -= s.board;
        s.boarded += 1;
        score += 1;
        noteScore();
        floats.push({ life: 0.85, side: s.side });
        if (floats.length > 10) floats.shift();
        chime();
        flash = Math.max(flash, 0.18);
        flashColor = "255, 226, 170";
        try { if (navigator.vibrate) navigator.vibrate(12); } catch (e) { /* ignore */ }
        if (s.boarded >= s.pax) toast("All aboard");
      }
    }

    if (passed && (s.status === "ahead" || s.status === "arrived")) {
      if (s.boarded <= 0) {
        s.status = "missed";
        stationsMissed += 1;
        toast("Passed " + s.name);
      } else {
        s.status = "done";
        markStop(s);
        if (s.boarded < s.pax) toast("Left " + (s.pax - s.boarded) + " behind");
      }
    }
  }
}

function overlapAmount(a1, a2, b1, b2) {
  return Math.max(0, Math.min(a2, b2) - Math.max(a1, b1));
}

function updateFx(dt) {
  if (speed > 28 && Math.random() < dt * (3 + speed / 70)) {
    smokes.push({
      life: 1,
      back: 18 + Math.random() * 10,
      x: (Math.random() - 0.5) * 10,
      r: 3 + Math.random() * 4,
      drift: 26 + Math.random() * 24 + speed * 0.04
    });
  }
  if (braking() && speed > 40 && Math.random() < dt * 30) {
    sparks.push({
      life: 0.35,
      back: TRAIN_LEN * (0.25 + Math.random() * 0.7),
      x: (Math.random() < 0.5 ? -1 : 1) * (20 + Math.random() * 8),
      vx: (Math.random() - 0.5) * 40,
      vy: 40 + Math.random() * 80
    });
  }
  for (let i = 0; i < smokes.length; i++) {
    const p = smokes[i];
    p.life -= dt * 0.65;
    p.back += p.drift * dt;
    p.r += dt * 10;
  }
  smokes = smokes.filter((p) => p.life > 0);
  if (smokes.length > 64) smokes.splice(0, smokes.length - 64);
  for (let i = 0; i < sparks.length; i++) {
    const p = sparks[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.back += p.vy * dt;
  }
  sparks = sparks.filter((p) => p.life > 0);
  for (let i = 0; i < floats.length; i++) floats[i].life -= dt;
  floats = floats.filter((f) => f.life > 0);
}

function updateDeath(dt) {
  deathT += dt;
  gap = Math.max(0, gap - dt * 280);
  door = Math.min(1, door + dt * 0.4);
  shake = 8;
  if (deathT > 1.05) finishDeath();
}

function updateDemo(dt) {
  demoT += dt;
  demoY += 56 * dt;
}

function viewModel() {
  if (state === "menu") {
    const spec = stationSpec(0);
    const base = Math.floor(demoY / 2200) * 2200 + 520;
    return {
      trainY: demoY,
      speed: 90,
      door: 0,
      gap: 120 + Math.sin(demoT * 0.8) * 16,
      intruder: 0,
      stations: [makeStation(0, base, spec)],
      time: demoT,
      dying: false
    };
  }
  return {
    trainY, speed, door, gap, intruder, stations, time,
    dying: state === "dying"
  };
}

function hash(n) {
  n = (n | 0) >>> 0;
  n = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function biome(y) {
  const biomes = [
    ["#14211c", "#1c3329", "#243f34"],
    ["#151b22", "#222a33", "#2c3844"],
    ["#1a1714", "#2a241c", "#3a3126"],
    ["#101816", "#17302b", "#1d4038"]
  ];
  const f = y / 2800;
  const i = Math.floor(f);
  const t = f - i;
  const k = t * t * (3 - 2 * t);
  const a = biomes[((i % 4) + 4) % 4];
  const b = biomes[(((i + 1) % 4) + 4) % 4];
  return {
    ground: mixHex(a[0], b[0], k),
    grass: mixHex(a[1], b[1], k),
    accent: mixHex(a[2], b[2], k),
    town: ((i % 4) + 4) % 4 === 1
  };
}

function mixHex(a, b, t) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (shift) => {
    const av = (pa >> shift) & 255;
    const bv = (pb >> shift) & 255;
    return Math.round(av + (bv - av) * t);
  };
  return "rgb(" + ch(16) + "," + ch(8) + "," + ch(0) + ")";
}

function resize() {
  w = window.innerWidth;
  h = window.innerHeight;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = w + "px";
  canvas.style.height = h + "px";
}

function cameraFor(view) {
  const playing = state === "play" || state === "dying" || state === "paused";
  const zoom = Math.min(1.24, Math.max(0.84, h / 820));
  const sway = Math.sin(view.trainY * 0.09) * Math.min(2.4, view.speed * 0.007);
  const look = (view.speed / MAX_SPEED) * 26;
  const nose = h * (playing ? 0.34 : 0.4) + look;
  const menuShift = state === "menu" ? Math.min(340, Math.max(0, (w - 560) / 2)) : 0;
  return { view, zoom, cx: w / 2 - menuShift + sway, nose };
}

function worldToScreen(worldY, cam) {
  return cam.nose - (worldY - cam.view.trainY) * cam.zoom;
}

function draw() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const view = viewModel();
  const cam = cameraFor(view);
  const colors = biome(view.trainY);
  ctx.fillStyle = colors.ground;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  if (state === "play" || state === "dying") {
    const mag = shake;
    ctx.translate(Math.sin(view.time * 62) * mag, Math.cos(view.time * 47) * mag * 0.6);
  }

  const yTop = view.trainY + cam.nose / cam.zoom + 80;
  const yBot = view.trainY - (h - cam.nose) / cam.zoom - 80;
  drawScenery(cam, colors, yBot, yTop);
  drawTrack(cam, yBot, yTop);
  for (let i = 0; i < view.stations.length; i++) drawStation(view.stations[i], cam);
  drawFog(cam);
  drawZombies(cam, false);
  drawTrain(cam);
  drawZombies(cam, true);
  drawSmoke(cam);
  drawFloats(cam);
  if (view.speed > 230) drawSpeedLines(view);
  ctx.restore();

  const peril = state === "play" && (view.gap < 200 || view.intruder > 0.05);
  document.body.classList.toggle("peril", peril);
  el.flash.style.opacity = String(Math.max(0, flash));
  el.flash.style.background = "rgba(" + flashColor + ", 0.85)";
}

function drawScenery(cam, colors, yBot, yTop) {
  const z = cam.zoom;
  const chunk = 170;
  const c0 = Math.floor(yBot / chunk) - 1;
  const c1 = Math.floor(yTop / chunk) + 1;
  for (let c = c0; c <= c1; c++) {
    for (let k = 0; k < 4; k++) {
      const n = hash(c * 41 + k * 17 + 5);
      if (n < 0.42) continue;
      const side = hash(c * 19 + k * 3) > 0.5 ? 1 : -1;
      const wx = side * (180 + hash(c * 13 + k * 9) * 460);
      const wy = c * chunk + hash(c * 7 + k * 11) * chunk;
      const sy = worldToScreen(wy, cam);
      const sx = cam.cx + wx * z;
      const size = (9 + hash(c * 3 + k) * 12) * z;
      if (colors.town && n > 0.78) drawHouse(sx, sy, size * 2.1, side, hash(c + k * 99));
      else drawTree(sx, sy, size, hash(c * 23 + k));
    }
  }
}

function drawTree(x, y, s, shade) {
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.beginPath();
  ctx.ellipse(x + 1, y + s * 0.55, s * 0.85, s * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#5a3b28";
  ctx.fillRect(x - Math.max(1, s * 0.12), y + s * 0.15, Math.max(2, s * 0.24), s * 0.55);
  const leaf = shade > 0.55 ? "#1f6a48" : "#174d36";
  const leaf2 = shade > 0.55 ? "#2f8a5c" : "#1d6344";
  ctx.fillStyle = leaf;
  ctx.beginPath();
  ctx.moveTo(x, y - s * 1.15);
  ctx.lineTo(x + s * 0.92, y + s * 0.28);
  ctx.lineTo(x - s * 0.92, y + s * 0.28);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = leaf2;
  ctx.beginPath();
  ctx.moveTo(x, y - s * 0.55);
  ctx.lineTo(x + s * 0.62, y + s * 0.42);
  ctx.lineTo(x - s * 0.62, y + s * 0.42);
  ctx.closePath();
  ctx.fill();
}

function drawHouse(x, y, s, side, shade) {
  const bw = s * 1.1;
  const bh = s * 0.85;
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.fillRect(x - bw / 2, y - bh / 2, bw, bh);
  ctx.fillStyle = shade > 0.5 ? "#2a3038" : "#3a2c28";
  ctx.fillRect(x - bw / 2, y - bh / 2, bw, bh);
  ctx.fillStyle = "#f0c27a";
  const wx = x + side * bw * 0.18;
  ctx.fillRect(wx - 3, y - 4, 7, 8);
}

function drawTrack(cam, yBot, yTop) {
  const z = cam.zoom;
  const x = cam.cx;
  ctx.fillStyle = "#2c333b";
  ctx.fillRect(x - 30 * z, 0, 60 * z, h);
  ctx.fillStyle = "#3a2a22";
  const step = 26;
  const start = Math.floor(yBot / step) * step;
  for (let wy = start; wy < yTop; wy += step) {
    const sy = worldToScreen(wy, cam);
    ctx.fillRect(x - 24 * z, sy, 48 * z, 7 * z);
  }
  ctx.strokeStyle = "#c5ced6";
  ctx.lineWidth = Math.max(2, 3 * z);
  ctx.beginPath();
  ctx.moveTo(x - 15 * z, 0);
  ctx.lineTo(x - 15 * z, h);
  ctx.moveTo(x + 15 * z, 0);
  ctx.lineTo(x + 15 * z, h);
  ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = Math.max(1, z);
  ctx.beginPath();
  ctx.moveTo(x - 14 * z, 0);
  ctx.lineTo(x - 14 * z, h);
  ctx.moveTo(x + 16 * z, 0);
  ctx.lineTo(x + 16 * z, h);
  ctx.stroke();
}

function drawStation(s, cam) {
  const z = cam.zoom;
  const top = worldToScreen(s.y + s.plat, cam);
  const bot = worldToScreen(s.y, cam);
  if (bot < -80 || top > h + 80) return;
  const height = bot - top;
  const inner = cam.cx + s.side * 40 * z;
  const platW = 118 * z;
  const x = s.side > 0 ? inner : inner - platW;
  const slow = cam.view.speed <= STOP_SPEED;
  let slab = "#4a545f";
  if (s.status === "missed") slab = "#3a3034";
  if (s.status === "arrived" && slow) slab = "#5d6b58";
  if (s.status === "arrived" && !slow) slab = "#6a403c";
  ctx.fillStyle = slab;
  ctx.fillRect(x, top, platW, height);
  ctx.fillStyle = "#2e353c";
  const plank = 14 * z;
  for (let py = top; py < bot; py += plank) {
    ctx.fillRect(x, py, platW, Math.max(1, z));
  }
  ctx.fillStyle = "#e2b43a";
  const lineX = s.side > 0 ? x + 3 * z : x + platW - 6 * z;
  ctx.fillRect(lineX, top, 3.5 * z, height);

  const bW = 78 * z;
  const bx = s.side > 0 ? x + platW + 8 * z : x - bW - 8 * z;
  ctx.fillStyle = "#1c2128";
  ctx.fillRect(bx, top + 10 * z, bW, Math.max(20 * z, height - 20 * z));
  ctx.fillStyle = "#6e2c28";
  ctx.fillRect(bx - 4 * z, top + 4 * z, bW + 8 * z, 8 * z);
  ctx.fillStyle = "rgba(240, 194, 122, 0.85)";
  const winCount = Math.max(1, Math.floor(height / (36 * z)));
  for (let i = 0; i < winCount; i++) {
    ctx.fillRect(bx + 10 * z, top + 24 * z + i * 32 * z, 10 * z, 12 * z);
  }

  const lamps = Math.max(2, Math.round(s.plat / 140));
  for (let i = 0; i < lamps; i++) {
    const wy = s.y + (i + 0.5) * (s.plat / lamps);
    const sy = worldToScreen(wy, cam);
    const lx = s.side > 0 ? x + platW - 16 * z : x + 16 * z;
    glow(lx, sy, 28 * z, "rgba(255, 196, 110, 0.45)");
    ctx.fillStyle = "#d9dde2";
    ctx.fillRect(lx - z, sy - 16 * z, 2 * z, 16 * z);
    ctx.fillStyle = "#ffd27a";
    ctx.beginPath();
    ctx.arc(lx, sy - 18 * z, 4 * z, 0, Math.PI * 2);
    ctx.fill();
  }

  drawSign(s, cam, x, platW, top);
  drawWaiters(s, cam, x, platW, top, bot);

  if (s.status === "ahead") {
    ctx.fillStyle = "#e2b43a";
    for (let i = 1; i <= 3; i++) {
      const sy = worldToScreen(s.y - i * 70, cam);
      chevron(cam.cx, sy, 10 * z);
    }
  }
}

function drawSign(s, cam, x, platW, top) {
  const z = cam.zoom;
  const signW = Math.min(platW - 6 * z, 112 * z);
  const signH = 44 * z;
  const sx = x + (platW - signW) / 2;
  const sy = top + 8 * z;
  ctx.fillStyle = "#12171c";
  roundRect(sx, sy, signW, signH, 4 * z);
  ctx.fill();
  ctx.fillStyle = "#f4ead8";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let nameSize = Math.max(11, 16 * z);
  const name = s.name.toUpperCase();
  ctx.font = "600 " + nameSize + "px Teko, sans-serif";
  while (nameSize > 9 && ctx.measureText(name).width > signW - 8 * z) {
    nameSize -= 1;
    ctx.font = "600 " + nameSize + "px Teko, sans-serif";
  }
  ctx.fillText(name, sx + signW / 2, sy + signH * 0.38);
  const left = Math.max(0, s.pax - s.boarded);
  ctx.fillStyle = "#e2b43a";
  ctx.font = "500 " + Math.max(10, 13 * z) + "px Teko, sans-serif";
  const label = s.status === "missed" ? "LEFT BEHIND" : left + " WAITING";
  ctx.fillText(label, sx + signW / 2, sy + signH * 0.74);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
}

function drawWaiters(s, cam, x, platW, top, bot) {
  const left = Math.max(0, s.pax - s.boarded);
  const shown = Math.min(left, 7);
  const z = cam.zoom;
  for (let i = 0; i < shown; i++) {
    const t = shown === 1 ? 0.5 : i / (shown - 1);
    const py = top + 48 * z + t * Math.max(10, bot - top - 64 * z);
    const px = x + platW * (0.35 + (i % 3) * 0.15);
    const bob = Math.sin(cam.view.time * 3 + i) * 1.5;
    const color = s.status === "missed" ? "#6d645c" : COATS[i % COATS.length];
    drawPerson(px, py + bob, z, color);
  }
  if (s.status === "arrived" && cam.view.door > 0.5 && cam.view.speed <= STOP_SPEED && s.boarded < s.pax) {
    const along = Math.min(1, s.timer / s.board);
    const fromX = x + platW * 0.45;
    const toX = cam.cx + s.side * 24 * z;
    const py = cam.nose + 120 * z;
    drawPerson(fromX + (toX - fromX) * along, py, z, COATS[s.boarded % COATS.length]);
  }
}

function drawPerson(x, y, z, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x - 3.2 * z, y - 2 * z, 6.4 * z, 9 * z);
  ctx.beginPath();
  ctx.arc(x, y - 6 * z, 3.3 * z, 0, Math.PI * 2);
  ctx.fill();
}

function chevron(x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x - s, y + s * 0.7);
  ctx.lineTo(x, y - s * 0.5);
  ctx.lineTo(x + s, y + s * 0.7);
  ctx.strokeStyle = "#e2b43a";
  ctx.lineWidth = Math.max(2, s * 0.28);
  ctx.stroke();
}

function drawFog(cam) {
  const closeness = 1 - cam.view.gap / GAP_CAP;
  if (closeness < 0.04) return;
  const rear = cam.nose + TRAIN_LEN * cam.zoom;
  const g = ctx.createLinearGradient(0, rear, 0, h);
  const a = closeness * 0.62;
  g.addColorStop(0, "rgba(70, 12, 10, 0)");
  g.addColorStop(0.45, "rgba(60, 10, 10, " + (a * 0.45) + ")");
  g.addColorStop(1, "rgba(28, 4, 4, " + a + ")");
  ctx.fillStyle = g;
  ctx.fillRect(0, rear, w, h - rear);
}

function drawZombies(cam, climbing) {
  const view = cam.view;
  const z = cam.zoom;
  const index = view.stations.length ? (upcomingIndexFrom(view)) : 3;
  const count = Math.min(18, 8 + index);
  const lead = view.trainY - TRAIN_LEN - view.gap;
  const doorSide = activeSide(view);
  for (let i = 0; i < count; i++) {
    const leadPack = i < 4;
    if (climbing !== (leadPack && view.door > 0.35 && view.gap < LUNGE_RANGE + 40)) continue;
    const back = i * (16 + (i % 3) * 4);
    const wy = lead - back;
    let sx = ((i % 5) - 2) * 13 + Math.sin(view.time * 7 + i) * 6;
    if (view.door > 0.35 && view.gap < 340 && leadPack) {
      const pull = (1 - view.gap / 340) * doorSide * (46 - i * 6);
      sx += pull;
    }
    if (view.dying) {
      sx *= 0.25;
      sx += doorSide * 10;
    }
    const sy = worldToScreen(wy, cam);
    if (sy < -30 || sy > h + 40) continue;
    drawZombie(cam.cx + sx * z, sy, z * (i % 4 === 0 ? 1.15 : 1), view.time, i, view.gap < 260);
  }
}

function upcomingIndexFrom(view) {
  for (let i = 0; i < view.stations.length; i++) {
    const s = view.stations[i];
    if (s.status === "ahead" || s.status === "arrived") return s.i;
  }
  return view.stations[view.stations.length - 1].i + 1;
}

function activeSide(view) {
  for (let i = 0; i < view.stations.length; i++) {
    if (view.stations[i].status === "arrived") return view.stations[i].side;
  }
  return 1;
}

function drawZombie(x, y, z, time, i, angry) {
  const step = Math.sin(time * 9 + i * 1.7);
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.ellipse(x, y + 8 * z, 7 * z, 3 * z, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = i % 2 ? "#6f8f6a" : "#5e7d62";
  ctx.lineWidth = 2 * z;
  ctx.beginPath();
  ctx.moveTo(x - 2 * z, y + 2 * z);
  ctx.lineTo(x - 4 * z, y + 8 * z + step * 3 * z);
  ctx.moveTo(x + 2 * z, y + 2 * z);
  ctx.lineTo(x + 4 * z, y + 8 * z - step * 3 * z);
  ctx.stroke();
  ctx.fillStyle = "#1c2418";
  ctx.fillRect(x - 5.4 * z, y - 7 * z, 10.8 * z, 12 * z);
  ctx.fillStyle = i % 3 === 0 ? "#86b17a" : "#5f8f58";
  ctx.fillRect(x - 4.4 * z, y - 6 * z, 8.8 * z, 10 * z);
  ctx.fillStyle = "#d7e2c8";
  ctx.beginPath();
  ctx.arc(x, y - 9.2 * z, 4.1 * z, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#1c2418";
  ctx.beginPath();
  ctx.arc(x, y - 9.2 * z, 4.1 * z, 0, Math.PI * 2);
  ctx.strokeStyle = "#1c2418";
  ctx.lineWidth = Math.max(1, z);
  ctx.stroke();
  const reach = angry ? -8 : -5;
  ctx.strokeStyle = "#d7e2c8";
  ctx.lineWidth = 1.6 * z;
  ctx.beginPath();
  ctx.moveTo(x - 4 * z, y - 2 * z);
  ctx.lineTo(x - 9 * z, y + reach * z + step * 2);
  ctx.moveTo(x + 4 * z, y - 2 * z);
  ctx.lineTo(x + 9 * z, y + reach * z - step * 2);
  ctx.stroke();
  ctx.fillStyle = angry ? "#ff5a3c" : "#d6ff4a";
  ctx.fillRect(x - 2.4 * z, y - 10.5 * z, 1.4 * z, 1.4 * z);
  ctx.fillRect(x + 1 * z, y - 10.5 * z, 1.4 * z, 1.4 * z);
}

function drawTrain(cam) {
  const z = cam.zoom;
  const x = cam.cx;
  const view = cam.view;
  let y = cam.nose;
  const locoL = 80 * z;
  const locoW = 58 * z;
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  roundRect(x - locoW / 2 + 3 * z, y + 8 * z, locoW, locoL, 12 * z);
  ctx.fill();
  ctx.fillStyle = "#c5362c";
  roundRect(x - locoW / 2, y, locoW, locoL, 14 * z);
  ctx.fill();
  ctx.strokeStyle = "#4a100e";
  ctx.lineWidth = Math.max(2, 2.2 * z);
  ctx.stroke();
  ctx.fillStyle = "#8e241e";
  roundRect(x - locoW / 2, y, locoW, 18 * z, 12 * z);
  ctx.fill();
  ctx.fillStyle = "#f0d7b0";
  ctx.fillRect(x - locoW / 2, y + 20 * z, locoW, 4 * z);
  ctx.fillStyle = "#2a241c";
  roundRect(x - 12 * z, y + locoL - 28 * z, 24 * z, 16 * z, 3 * z);
  ctx.fill();
  ctx.fillStyle = "#9fd7ff";
  ctx.fillRect(x - 8 * z, y + locoL - 24 * z, 16 * z, 8 * z);
  ctx.fillStyle = "#1b140f";
  ctx.beginPath();
  ctx.arc(x - 3 * z, y + locoL - 20 * z, 2.2 * z, 0, Math.PI * 2);
  ctx.fill();
  glow(x, y + 8 * z, 26 * z, "rgba(255, 236, 190, 0.9)");
  ctx.fillStyle = "#ffe7b0";
  ctx.beginPath();
  ctx.arc(x, y + 7 * z, 5 * z, 0, Math.PI * 2);
  ctx.fill();
  drawWheels(x, y + 34 * z, locoW, z, view.trainY);
  drawWheels(x, y + 62 * z, locoW, z, view.trainY);

  const cone = ctx.createRadialGradient(x, y - 10 * z, 8 * z, x, y - 120 * z, 230 * z);
  cone.addColorStop(0, "rgba(255, 232, 180, 0.28)");
  cone.addColorStop(1, "rgba(255, 232, 180, 0)");
  ctx.fillStyle = cone;
  ctx.fillRect(x - 240 * z, y - 280 * z, 480 * z, 280 * z);

  y += locoL + 7 * z;
  const side = doorSides(view);
  y += drawCoach(x, y, z, view, 0, side) + 7 * z;
  drawCoach(x, y, z, view, 1, side);
}

function doorSides(view) {
  if (view.door <= 0.02) return [];
  const arrived = [];
  for (let i = 0; i < view.stations.length; i++) {
    if (view.stations[i].status === "arrived") arrived.push(view.stations[i].side);
  }
  if (arrived.length) return arrived;
  return [-1, 1];
}

function drawCoach(x, y, z, view, which, sides) {
  const L = 68 * z;
  const W = 52 * z;
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  roundRect(x - W / 2 + 2 * z, y + 4 * z, W, L, 6 * z);
  ctx.fill();
  ctx.fillStyle = which === 0 ? "#b4332c" : "#a12e28";
  roundRect(x - W / 2, y, W, L, 7 * z);
  ctx.fill();
  ctx.strokeStyle = "#4a100e";
  ctx.lineWidth = Math.max(2, 2 * z);
  ctx.stroke();
  ctx.fillStyle = "#6e1c18";
  ctx.fillRect(x - W / 2 + 6 * z, y + 5 * z, W - 12 * z, L - 10 * z);
  const windowSlots = 8;
  for (let i = 0; i < 4; i++) {
    for (let s = 0; s < 2; s++) {
      const idx = which * windowSlots + i * 2 + s;
      const riders = state === "menu" ? 5 : Math.min(score, 16);
      const lit = state !== "dying" && state !== "dead" && idx < riders;
      ctx.fillStyle = lit ? "#f6e2a8" : "#1a1614";
      const wx = x + (s === 0 ? -16 : 6) * z;
      ctx.fillRect(wx, y + (12 + i * 13) * z, 9 * z, 8 * z);
    }
  }
  for (let i = 0; i < sides.length; i++) {
    const side = sides[i];
    const open = view.door;
    const dx = x + side * (W / 2 - 2 * z);
    ctx.fillStyle = "#140e0c";
    ctx.fillRect(dx - 4 * z, y + L * 0.38, 8 * z, 18 * z);
    ctx.fillStyle = "#e6d3b4";
    ctx.fillRect(dx - 4 * z + side * open * 10 * z, y + L * 0.38, 8 * z, 18 * z);
  }
  drawWheels(x, y + 16 * z, W, z, view.trainY);
  drawWheels(x, y + L - 16 * z, W, z, view.trainY);
  if (which === 1 && state !== "menu") {
    ctx.fillStyle = "#1a120e";
    roundRect(x - 16 * z, y + L * 0.4, 32 * z, 16 * z, 3 * z);
    ctx.fill();
    ctx.fillStyle = "#f4ead8";
    ctx.font = "600 " + Math.max(12, 16 * z) + "px Teko, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(score), x, y + L * 0.4 + 8 * z);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
  }
  return L;
}

function drawWheels(x, y, width, z, dist) {
  const ang = dist * 0.09;
  for (const side of [-1, 1]) {
    const wx = x + side * (width / 2 + 1 * z);
    ctx.save();
    ctx.translate(wx, y);
    ctx.rotate(ang * side);
    ctx.fillStyle = "#121418";
    ctx.beginPath();
    ctx.arc(0, 0, 6.2 * z, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#9aa3ab";
    ctx.lineWidth = 1.6 * z;
    ctx.beginPath();
    ctx.arc(0, 0, 3.4 * z, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#c5ced6";
    ctx.beginPath();
    ctx.arc(0, 0, 1.3 * z, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawSmoke(cam) {
  const z = cam.zoom;
  ctx.save();
  for (let i = 0; i < smokes.length; i++) {
    const p = smokes[i];
    const sy = cam.nose + p.back * z;
    const sx = cam.cx + p.x * z;
    ctx.globalAlpha = Math.max(0, p.life) * 0.35;
    ctx.fillStyle = "#d9e2ea";
    ctx.beginPath();
    ctx.arc(sx, sy, p.r * z, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < sparks.length; i++) {
    const p = sparks[i];
    ctx.globalAlpha = Math.max(0, p.life / 0.35);
    ctx.fillStyle = "#ffd27a";
    ctx.fillRect(cam.cx + p.x * z, cam.nose + p.back * z, 2 * z, 2 * z);
  }
  ctx.restore();
}

function drawFloats(cam) {
  ctx.save();
  ctx.font = "600 22px Teko, sans-serif";
  ctx.textAlign = "center";
  for (let i = 0; i < floats.length; i++) {
    const f = floats[i];
    ctx.globalAlpha = Math.max(0, f.life);
    ctx.fillStyle = "#fff1cf";
    const rise = (0.85 - f.life) * 46;
    ctx.fillText("+1", cam.cx + f.side * 70 * cam.zoom, cam.nose + 90 * cam.zoom - rise);
  }
  ctx.restore();
}

function drawSpeedLines(view) {
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.16)";
  ctx.lineWidth = 2;
  const shift = (view.time * 400) % 80;
  for (let i = 0; i < 10; i++) {
    const x = i < 5 ? 24 + i * 18 : w - 24 - (i - 5) * 18;
    const y = (i * 70 + shift) % (h + 80) - 40;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + 36);
    ctx.stroke();
  }
  ctx.restore();
}

function glow(x, y, r, color) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function roundRect(x, y, rw, rh, r) {
  const radius = Math.max(0, Math.min(r, rw / 2, rh / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + rw, y, x + rw, y + rh, radius);
  ctx.arcTo(x + rw, y + rh, x, y + rh, radius);
  ctx.arcTo(x, y + rh, x, y, radius);
  ctx.arcTo(x, y, x + rw, y, radius);
  ctx.closePath();
}

function syncHud() {
  const s = state === "play" || state === "dying" ? upcoming() : null;
  const paceIndex = s ? s.i : 0;
  const pace = hordePace(paceIndex);
  el.score.textContent = String(score);
  el.best.textContent = String(best);
  document.body.classList.toggle("record", score > 0 && score >= best);
  const open = door > 0.45;
  el.doorLamp.textContent = open ? "Doors open" : "Doors shut";
  el.doorLamp.className = open ? "open" : "shut";
  el.openBtn.classList.toggle("on", open);
  el.goBtn.classList.toggle("held", going());
  el.brakeBtn.classList.toggle("held", braking());
  const kmh = Math.round((speed / PX_PER_M) * 3.6);
  el.speedRead.textContent = kmh + " km/h";
  el.speedFill.style.width = Math.min(100, (speed / MAX_SPEED) * 100) + "%";
  el.hordeMark.style.left = Math.min(100, (pace / MAX_SPEED) * 100) + "%";
  const atPlatform = s && s.status === "arrived";
  const losing = speed + 4 < pace && !atPlatform && grace <= 0;
  el.speedBar.classList.toggle("bad", losing);
  const meters = Math.max(0, Math.round(gap / PX_PER_M));
  let gapText = meters + " m behind";
  if (atPlatform && speed <= STOP_SPEED) {
    const secs = gap / Math.max(1, chaseSpeed(paceIndex));
    gapText = meters + " m · " + secs.toFixed(1) + "s";
  }
  el.gapRead.textContent = gapText;
  const closeness = 1 - gap / GAP_CAP;
  el.gapFill.style.width = Math.max(0, Math.min(100, closeness * 100)) + "%";
  el.gapBar.classList.toggle("bad", gap < 180);
  el.gapBar.classList.toggle("warn", gap >= 180 && gap < 360);
  if (s && s.status === "arrived") {
    el.nextRead.textContent = s.name + " · " + Math.max(0, s.pax - s.boarded) + " still waiting";
  } else if (s) {
    const dist = Math.max(0, Math.round((s.y - trainY) / PX_PER_M));
    el.nextRead.textContent = "Next · " + s.name + " · " + s.pax + " waiting · " + dist + " m";
  } else {
    el.nextRead.textContent = "Open track";
  }
  const climbing = intruder > 0.02 && state === "play";
  el.intrude.hidden = !climbing;
  el.intrudeFill.style.width = Math.min(100, (intruder / INTRUDE_TIME) * 100) + "%";
  el.closeBtn.classList.toggle("urgent", climbing);

  const msg = statusMessage(s, pace);
  el.statusLine.textContent = msg.text;
  el.statusLine.classList.toggle("hot", msg.hot);
  el.statusLine.style.visibility = toastTimer > 0 ? "hidden" : "visible";
  if (msg.text && msg.text !== lastStatus) {
    lastStatus = msg.text;
    el.live.textContent = msg.text;
  }
  if (!msg.text) lastStatus = "";
  const teach = time < 25 && stopsMade === 0 && stationsMissed === 0;
  el.goBtn.classList.toggle("hint", teach && /GO|GAINING/.test(msg.text));
  el.brakeBtn.classList.toggle("hint", teach && /BRAKE/.test(msg.text));
  el.openBtn.classList.toggle("hint", teach && msg.text === "OPEN THE DOOR");
  el.closeBtn.classList.toggle("hint", teach && /CLOSE/.test(msg.text) && !climbing);
}

function statusMessage(s, pace) {
  if (state !== "play") return { text: "", hot: false };
  if (intruder > 0.05) return { text: "SHUT THE DOOR", hot: true };
  if (gap < 150 && speed + 8 < pace) return { text: "TOO SLOW — GO", hot: true };
  if (s && s.status === "arrived") {
    const left = s.pax - s.boarded;
    if (left <= 0 && door > 0.2) return { text: "CLOSE THE DOOR AND GO", hot: false };
    if (left <= 0) return { text: "ALL ABOARD — GO", hot: false };
    if (speed > STOP_SPEED) return { text: "BRAKE TO A STOP", hot: true };
    if (door < 0.8) return { text: "OPEN THE DOOR", hot: false };
    const need = left * s.board;
    const have = gap / Math.max(1, chaseSpeed(s.i));
    if (have < need + 0.35) return { text: "BOARDING " + s.boarded + "/" + s.pax + " — CUT IT", hot: true };
    return { text: "BOARDING " + s.boarded + "/" + s.pax, hot: false };
  }
  if (s && s.status === "ahead") {
    const dist = s.y - trainY;
    if (dist > 0 && dist < 200 && speed <= STOP_SPEED) return { text: "PULL UP TO THE PLATFORM", hot: false };
    if (dist < 560 && speed > 80) return { text: s.name.toUpperCase() + " — BRAKE", hot: true };
    if (dist < 980) return { text: s.name.toUpperCase() + " AHEAD", hot: false };
  }
  if (grace > 0 || (speed < 36 && time < 7)) return { text: "HOLD GO", hot: false };
  if (speed + 6 < pace && gap < 460) return { text: "THEY'RE GAINING", hot: true };
  return { text: "", hot: false };
}

function audioOn() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    if (!actx) {
      actx = new AC();
      master = actx.createGain();
      master.gain.value = muted ? 0 : 0.22;
      master.connect(actx.destination);
    }
    if (actx.state === "suspended") actx.resume();
  } catch (e) {
    return null;
  }
  return actx;
}

function syncMute() {
  el.muteBtn.textContent = muted ? "×" : "♪";
  el.muteBtn.setAttribute("aria-label", muted ? "Unmute sound" : "Mute sound");
  if (master) master.gain.value = muted ? 0 : 0.22;
}

function tone(freq, dur, type, gain, freq2) {
  const a = audioOn();
  if (!a || muted) return;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type || "sine";
  o.frequency.setValueAtTime(freq, a.currentTime);
  if (freq2) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq2), a.currentTime + dur);
  g.gain.setValueAtTime(gain, a.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
  o.connect(g);
  g.connect(master);
  o.start();
  o.stop(a.currentTime + dur + 0.02);
}

function noiseBurst(dur, gain, freq) {
  const a = audioOn();
  if (!a || muted) return;
  const n = Math.max(1, Math.floor(a.sampleRate * dur));
  const buf = a.createBuffer(1, n, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const src = a.createBufferSource();
  src.buffer = buf;
  const filter = a.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = freq;
  const g = a.createGain();
  g.gain.value = gain;
  src.connect(filter);
  filter.connect(g);
  g.connect(master);
  src.start();
}

function ensureEngine() {
  const a = audioOn();
  if (!a || engine) return;
  const o = a.createOscillator();
  const g = a.createGain();
  const f = a.createBiquadFilter();
  o.type = "sawtooth";
  o.frequency.value = 46;
  f.type = "lowpass";
  f.frequency.value = 240;
  g.gain.value = 0;
  o.connect(f);
  f.connect(g);
  g.connect(master);
  o.start();
  engine = { o, g, f };
}

function stopEngine() {
  if (engine && engine.g) {
    engine.g.gain.value = 0;
  }
}

function updateAudio(dt) {
  if (muted || !actx) return;
  ensureEngine();
  if (engine) {
    const target = 42 + speed * 0.16;
    engine.o.frequency.setTargetAtTime(target, actx.currentTime, 0.08);
    const vol = speed < 8 ? 0 : Math.min(0.045, speed / MAX_SPEED * 0.05);
    engine.g.gain.setTargetAtTime(vol, actx.currentTime, 0.08);
  }
  if (gap < 380 && state === "play") {
    const interval = gap < 150 ? 0.32 : gap < 250 ? 0.48 : 0.72;
    beatAcc += dt;
    if (beatAcc >= interval) {
      beatAcc = 0;
      tone(70, 0.12, "sine", 0.06, 40);
    }
  }
}

function chime() {
  tone(660, 0.09, "sine", 0.05);
  tone(880, 0.12, "sine", 0.035);
}

function clack() {
  noiseBurst(0.08, 0.08, 420);
  tone(180, 0.07, "square", 0.03, 90);
}

function bell() {
  tone(740, 0.18, "sine", 0.04);
  setTimeout(() => tone(620, 0.22, "sine", 0.035), 160);
}

function whistle() {
  if (audioCd > 0) return;
  audioCd = 0.6;
  tone(520, 0.16, "square", 0.025);
  setTimeout(() => tone(700, 0.22, "square", 0.025), 150);
}

function sting() {
  tone(140, 0.4, "sawtooth", 0.05, 50);
  noiseBurst(0.35, 0.06, 200);
}

function bindHold(button, bucket) {
  const down = (e) => {
    e.preventDefault();
    bucket.add(e.pointerId);
    button.classList.add("held");
    try { if (button.setPointerCapture) button.setPointerCapture(e.pointerId); } catch (err) { /* synthetic click */ }
    audioOn();
    if (bucket === held.brake && speed > 24) noiseBurst(0.18, 0.05, 900);
  };
  const up = (e) => {
    bucket.delete(e.pointerId);
    if (bucket.size === 0) button.classList.remove("held");
  };
  button.addEventListener("pointerdown", down);
  button.addEventListener("pointerup", up);
  button.addEventListener("pointercancel", up);
}

function onKeyDown(e) {
  if (e.repeat) return;
  const gameKey = ["KeyW", "KeyS", "ArrowUp", "ArrowDown", "KeyF", "KeyO", "KeyG", "KeyC", "ArrowLeft", "ArrowRight", "KeyP", "Space"].includes(e.code);
  if (gameKey) e.preventDefault();
  if (e.code === "KeyP") {
    if (state === "play") setPaused(true);
    else if (state === "paused") setPaused(false);
    return;
  }
  if (e.code === "Enter") {
    if (state === "menu" || state === "dead") start();
    else if (state === "paused") setPaused(false);
    return;
  }
  if (state !== "play") return;
  keys.add(e.code);
  if (e.code === "KeyF" || e.code === "KeyO" || e.code === "ArrowRight") setDoor(1);
  if (e.code === "KeyG" || e.code === "KeyC" || e.code === "ArrowLeft") setDoor(0);
  if ((e.code === "KeyS" || e.code === "ArrowDown") && speed > 24) noiseBurst(0.18, 0.05, 900);
}

function onKeyUp(e) {
  keys.delete(e.code);
}

bindHold(el.goBtn, held.go);
bindHold(el.brakeBtn, held.brake);
el.openBtn.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  if (state !== "play") return;
  audioOn();
  setDoor(1);
});
el.closeBtn.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  if (state !== "play") return;
  audioOn();
  setDoor(0);
});
el.startBtn.addEventListener("click", start);
el.againBtn.addEventListener("click", start);
el.resumeBtn.addEventListener("click", () => setPaused(false));
el.muteBtn.addEventListener("click", () => {
  muted = !muted;
  store("midnight-line-mute", muted ? "1" : "0");
  audioOn();
  syncMute();
});
window.addEventListener("keydown", onKeyDown);
window.addEventListener("keyup", onKeyUp);
window.addEventListener("blur", () => {
  keys.clear();
  held.go.clear();
  held.brake.clear();
  el.goBtn.classList.remove("held");
  el.brakeBtn.classList.remove("held");
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && state === "play") setPaused(true);
});
window.addEventListener("resize", resize);

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (state === "play") update(dt);
  else if (state === "dying") updateDeath(dt);
  else if (state === "menu") updateDemo(dt);
  if (flash > 0) flash = Math.max(0, flash - dt * (state === "dying" ? 0.8 : 1.5));
  draw();
  if (state === "play" || state === "dying" || state === "paused") syncHud();
  requestAnimationFrame(frame);
}

resize();
requestAnimationFrame(frame);

window.__GAME = {
  start,
  press(code) { onKeyDown({ code, repeat: false, preventDefault() {} }); },
  release(code) { onKeyUp({ code }); },
  tick(dt) { if (state === "play") update(dt); else if (state === "dying") updateDeath(dt); },
  setGap(n) { gap = n; },
  setTrain(y, v) {
    trainY = y;
    if (v != null) speed = v;
    ensureStations();
  },
  state() {
    return {
      state, speed, score, gap, door, doorTarget, trainY, intruder, deathReason,
      stopsMade, stationsMissed, grace,
      stations: stations.map((s) => ({
        i: s.i, y: s.y, status: s.status, boarded: s.boarded, pax: s.pax, plat: s.plat, name: s.name
      }))
    };
  }
};
