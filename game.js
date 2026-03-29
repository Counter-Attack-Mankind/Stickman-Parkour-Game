const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");
const scoreEl = document.getElementById("score");

const groundY = canvas.height - 72;
const gravity = 0.9;
const fastFallAccel = 1.85;
const jumpPower = -18;
const doubleJumpPower = -16.4;
const maxJumps = 2;
const shieldDurationMs = 5000;
const coinBonus = 10;
const highScoreKey = "stickman_runner_highscore_v1";

const headImage = new Image();
const cannonballs = [];

// 音频载入
const startAudio = new Audio("audio/begin.m4a");
startAudio.preload = "auto";
startAudio.volume = 0.6;
const shieldAudio = new Audio("audio/protect.m4a");
shieldAudio.preload = "auto";
shieldAudio.volume = 0.7;
const loseAudio = new Audio("audio/lose.mp3");
loseAudio.preload = "auto";
loseAudio.volume = 0.7;
const alarmAudio = new Audio("audio/alarm.mp3");
alarmAudio.preload = "auto";
alarmAudio.volume = 0.8;

//头像载入
headImage.src = "character_move/lsj.jpg";
headImage.onerror = () => {
  headImage.src = "character_move/lsj.png";
};

let headMaskCanvas = null;
let audioCtx = null;
let audioUnlocked = false;

const state = {
  running: true,
  speed: 6.6,
  prevSpeed: 6.6,
  score: 0,
  highScore: loadHighScore(),
  obstacleTimer: 0,
  obstacleInterval: 1060,
  powerupTimer: 0,
  powerupInterval: 8200,
  coinTimer: 0,
  coinInterval: 800,
  shieldUntil: 0,
  shieldHits: 0,
  dayTime: 0.12,
  dayDirection: 1,
  lastTime: 0,
  downPressed: false,
  cliffTimer: 0,
  cliffInterval: 7800,
  particles: [],
  sparks: [],
  skidMarks: [],
  cannonTimer: 0,
  cannonCountUnder1000: 0,
  nextCannonHigh: false

};

const player = {
  x: 170,
  y: groundY,
  vy: 0,
  onGround: true,
  jumpsUsed: 0,
  bodyHeight: 72,
  headSize: 50,
  runCycle: 0,
  landRecover: 0,
  slideBlend: 0
};

const obstacles = [];
const cliffs = [];
const powerups = [];
const coins = [];
const clouds = Array.from({ length: 7 }, (_, i) => ({
  x: 80 + i * 150 + Math.random() * 90,
  y: 35 + Math.random() * 110,
  w: 48 + Math.random() * 42,
  s: 0.25 + Math.random() * 0.55
}));
const stars = Array.from({ length: 50 }, () => ({
  x: Math.random() * canvas.width,
  y: 16 + Math.random() * (groundY - 160),
  r: 0.7 + Math.random() * 1.6,
  tw: Math.random() * Math.PI * 2
}));
const hills = Array.from({ length: 6 }, (_, i) => ({
  x: i * 210,
  w: 180 + Math.random() * 120,
  h: 40 + Math.random() * 48
}));

const farMountains = Array.from({ length: 7 }, (_, i) => ({
  x: i * 260 + Math.random() * 140,
  w: 240 + Math.random() * 180,
  h: 70 + Math.random() * 90,
  // 每座山的视差速度略不同，增加层次
  p: 0.14 + Math.random() * 0.18
}));
const trees = Array.from({ length: 8 }, (_, i) => ({
  x: i * 145 + Math.random() * 50,
  h: 20 + Math.random() * 34
}));

let losePlayed = false; // 防止一帧内多次触发
function playLoseAudio() {
  if (losePlayed) return;
  losePlayed = true;

  try {
    loseAudio.currentTime = 0;
    loseAudio.play().catch(() => {});
  } catch (e) {
    console.warn("失败音效播放失败:", e);
  }
}
function playStartSound() {
  try {
    startAudio.currentTime = 0; // 每次从头播放
    startAudio.play();
  } catch (e) {
    console.warn("启动音效播放失败:", e);
  }
}
function playShieldAudio() {
  try {
    shieldAudio.currentTime = 0; // 防止重复播放卡住
    shieldAudio.play().catch(() => {});
  } catch (e) {
    console.warn("护盾音效播放失败:", e);
  }
}

function loadHighScore() {
  try {
    const raw = Number.parseInt(localStorage.getItem(highScoreKey) || "0", 10);
    if (Number.isNaN(raw) || raw < 0) {
      return 0;
    }
    return raw;
  } catch {
    // Some browsers block storage access (privacy mode, etc.).
    return 0;
  }
}

function saveHighScore(score) {
  try {
    localStorage.setItem(highScoreKey, String(score));
  } catch (err) {
    console.warn("最高分保存失败:", err);
  }
}

function ensureAudio() {
  if (audioCtx) {
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) {
    return;
  }
  audioCtx = new AC();
}

function unlockAudio() {
  ensureAudio();
  if (!audioCtx || audioUnlocked) {
    return;
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume();
  }
  audioUnlocked = true;
}

function playTone(freq, durationMs, type = "sine", volume = 0.08, slideTo = null) {
  if (!audioCtx || !audioUnlocked) {
    return;
  }
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (slideTo) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + durationMs / 1000);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationMs / 1000);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + durationMs / 1000 + 0.02);
}

function playJumpSound(doubleJump) {
  if (doubleJump) {
    playTone(430, 120, "triangle", 0.09, 700);
  } else {
    playTone(300, 130, "triangle", 0.08, 470);
  }
}

function playShieldPickupSound() {
  playTone(520, 90, "sine", 0.06, 700);
  setTimeout(() => playTone(760, 120, "sine", 0.07, 940), 45);
}

function playShieldBreakSound() {
  playTone(280, 120, "square", 0.06, 220);
  setTimeout(() => playTone(190, 140, "triangle", 0.06, 140), 35);
}

function playGameOverSound() {
  playTone(260, 180, "sawtooth", 0.07, 180);
  setTimeout(() => playTone(180, 240, "sawtooth", 0.07, 90), 85);
}

function playCoinSound() {
  playTone(640, 70, "square", 0.05, 840);
  setTimeout(() => playTone(980, 90, "triangle", 0.06, 1220), 40);
}

function playCannonWarningSound() {
  try {
    alarmAudio.currentTime = 0;
    alarmAudio.play().catch(() => {});
  } catch (e) {
    console.warn("炮弹预警音播放失败:", e);
  }
}

function resetGame() {
  state.running = true;
  state.speed = 6.6;
  state.prevSpeed = 6.6;
  state.score = 0;
  state.obstacleTimer = 0;
  state.obstacleInterval = 1060;
  state.powerupTimer = 0;
  state.powerupInterval = 8200;
  state.coinTimer = 0;
  state.coinInterval = 800;
  state.cliffTimer = 0;
  state.cliffInterval = 7800;
  state.shieldHits = 0;
  state.shieldUntil = 0;

  state.cannonTimer = 0;
  state.cannonCountUnder1000 = 0;
  state.nextCannonHigh = false;

  obstacles.length = 0;
  cliffs.length = 0;
  powerups.length = 0;
  coins.length = 0;
  cannonballs.length = 0;
  state.particles.length = 0;
  state.sparks.length = 0;
  state.skidMarks.length = 0;

  player.y = groundY;
  player.vy = 0;
  player.onGround = true;
  player.jumpsUsed = 0;
  player.runCycle = 0;
  player.landRecover = 0;
  player.slideBlend = 0;

  losePlayed = false;
  updateScore();
}

function hasShield() {
  return state.shieldHits > 0 && performance.now() < state.shieldUntil;
}

function consumeShield() {
  state.shieldHits = 0;
  state.shieldUntil = 0;
}

function activateShield() {
  state.shieldHits = 1;
  state.shieldUntil = performance.now() + shieldDurationMs;
  playShieldAudio();
}

function jump() {
  if (!state.running || player.jumpsUsed >= maxJumps) {
    return;
  }
  const doubleJump = player.jumpsUsed === 1;
  player.vy = doubleJump ? doubleJumpPower : jumpPower;
  player.onGround = false;
  player.jumpsUsed += 1;
  playJumpSound(doubleJump);
}

function getSafeDistance() {
  // 玩家反应时间（秒）
  const reactionTime = 0.9;
  const dynamicDist = state.speed * reactionTime * 60;

  return Math.max(1000, dynamicDist);
}

function addObstacle() {
  const r = Math.random();
  const spawnX = canvas.width + 140 + Math.random() * 120;
  if (r < 0.24) {
    const w = 88 + Math.random() * 34;
    const y = -220 - Math.random() * 80;
    const bottomY = groundY - (42 + Math.random() * 4);
    const h = bottomY - y;
    // 修复 bug：lowbar 不与悬崖在同一小范围生成
    const safeDist = getSafeDistance();
    if (hasCliffNearX(spawnX + w * 0.5, safeDist)) {
      return;
    }
    obstacles.push({ type: "lowbar", x: spawnX, y, w, h });
    return;
  }
  if (r < 0.54) {
    const h = 34 + Math.random() * 42;
    const w = 28 + Math.random() * 20;
    obstacles.push({ type: "block", x: spawnX, y: groundY + 1 - h, w, h });
    return;
  }
  if (r < 0.84) {
    const h = 48 + Math.random() * 62;
    const w = 18 + Math.random() * 12;
    obstacles.push({ type: "pillar", x: spawnX, y: groundY + 1 - h, w, h });
    return;
  }
  const w = 40 + Math.random() * 26;
  const h = 34 + Math.random() * 30;
  obstacles.push({ type: "spike", x: spawnX, y: groundY + 1 - h, w, h });
}
function addCannonball() {
  const spawnX = canvas.width + 200;

  const lowY = groundY - 18;
  const highY = groundY - 120;

  const wantHigh = state.nextCannonHigh;

  let y = wantHigh ? highY : lowY;

  // 如果原计划是低炮弹，但附近有 lowbar，就强制改成高炮弹
  if (!wantHigh && hasLowbarNearX(spawnX, 260)) {
    y = highY;
  }

  cannonballs.push({
    x: spawnX,
    y,
    r: 14,
    speed: state.speed + 10,
    spawnTime: performance.now(),
    warning: true
  });

  playCannonWarningSound();

  // 高低炮弹交替
  state.nextCannonHigh = !state.nextCannonHigh;
}

function addCliff() {
  // 悬崖：地面缺口，必须跳跃跨过；否则会“掉落失败”。
  const w = 90 + Math.random() * 110;
  for (let attempt = 0; attempt < 18; attempt += 1) {
    const x = canvas.width + 220 + Math.random() * 220;
    // 修复 bug：悬崖与“必须滑行”的 lowbar 不在同一小范围内生成

    const safeDist = getSafeDistance();
    if (hasLowbarNearX(x + w * 0.5, safeDist)) continue;
    
    cliffs.push({ x, w });
    return;
  }
  const fallbackX = canvas.width + 260;
  cliffs.push({ x: fallbackX, w });
}

function addShieldPowerup() {
  const w = 28;
  const h = 28;
  // 生成点尽量靠右，并尝试避开当前障碍物与悬崖空洞
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const x = canvas.width + 170 + Math.random() * 160; // 顶点偏右，减少与障碍“同时生成重叠”
    const y = groundY - 70 - Math.random() * 110; // 悬浮高度
    if (!canSpawnRect(x, y, w, h)) continue;
    powerups.push({ type: "shield", x, y, w, h });
    return;
  }

  // 兜底：使用旧逻辑（即便不完美，也不会导致崩溃）
  powerups.push({
    type: "shield",
    x: canvas.width + 40,
    y: groundY - 60 - Math.random() * 80,
    w,
    h,
  });
}

function isRectTooCloseToObstacles(x, y, w, h) {
  for (const o of obstacles) {
    let padding = 20;

    if (o.type === "lowbar") padding = 36;   // 滑铲空间要更大
    if (o.type === "pillar") padding = 28;
    if (o.type === "spike") padding = 18;

    if (
      rectsOverlap(
        x - padding,
        y - padding,
        w + padding * 2,
        h + padding * 2,
        o.x,
        o.y,
        o.w,
        o.h
      )
    ) {
      return true;
    }
  }
  return false;
}

function addCoin() {
  const r = 10;
  const w = r * 2;
  const h = r * 2;

  // 轨迹感知：在“玩家前进将经过的路径”附近生成金币，
  // 优先放在地面安全线、障碍上方抛物线奖励线，避免埋入障碍内部。
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const x = canvas.width + 140 + Math.random() * 260;
    const nearbyObstacle = obstacles.find((o) => x + r > o.x - 6 && x - r < o.x + o.w + 6);
    const nearbyCliff = cliffs.find((c) => x > c.x - 14 && x < c.x + c.w + 14);

    let y;
    if (nearbyObstacle) {
      // 预测玩家将跳跃通过障碍，金币放在障碍上方路径
      const lift = nearbyObstacle.type === "lowbar" ? 70 : 44;
      y = nearbyObstacle.y - lift - Math.random() * 36;
    } else if (nearbyCliff) {
      // 预测玩家跨悬崖时的跳跃轨迹
      y = groundY - 86 - Math.random() * 70;
    } else {
      // 普通直跑路径：给少量高度变化
      y = groundY - 32 - Math.random() * 95;
    }

    const rectX = x - r;
    const rectY = y - r;

    if (!canSpawnRect(rectX, rectY, w, h)) continue;
    // ❗1. 不允许重叠
    if (isRectOverObstacles(rectX, rectY, w, h)) continue;
    // ❗2. 不允许“贴太近”（核心优化）
    if (isRectTooCloseToObstacles(rectX, rectY, w, h, 24)) continue;
  

    // 避免与已有金币重叠
    let ok = true;
    for (const c of coins) {
      const dx = c.x - x;
      const dy = c.y - y;
      if (dx * dx + dy * dy < Math.pow((c.r + r) * 0.9, 2)) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;

    coins.push({ x, y, r });
    return;
  }

  // 兜底：放到玩家通常可触达高度，并避开地形空洞
  const fallbackX = canvas.width + 220;
  const fallbackY = groundY - 90;
  if (canSpawnRect(fallbackX - r, fallbackY - r, w, h)) {
    coins.push({ x: fallbackX, y: fallbackY, r });
  }
}

function spawnSlideDust() {
  if (!player.onGround || player.slideBlend <= 0.45 || !state.running) return;

  const baseX = player.x - 18;
  const baseY = groundY - 4;

  const count = 2 + Math.floor(Math.random() * 2);
  for (let i = 0; i < count; i++) {
    state.particles.push({
      x: baseX + (Math.random() * 10 - 5),
      y: baseY + (Math.random() * 6 - 3),
      vx: -1.2 - Math.random() * 2.0,
      vy: -0.3 - Math.random() * 1.0,
      size: 2 + Math.random() * 3.5,
      life: 1,
      decay: 0.03 + Math.random() * 0.02
    });
  }
}

function spawnSlideSparks() {
  if (!player.onGround || player.slideBlend <= 0.55 || !state.running) return;

  // 不要太多，偶尔蹦一下更像摩擦火花
  if (Math.random() > 0.35) return;

  const baseX = player.x + 8;
  const baseY = groundY - 2;

  const count = 1 + Math.floor(Math.random() * 2);
  for (let i = 0; i < count; i++) {
    state.sparks.push({
      x: baseX + (Math.random() * 8 - 4),
      y: baseY + (Math.random() * 4 - 2),
      vx: -0.8 - Math.random() * 2.5,
      vy: -0.8 - Math.random() * 1.8,
      size: 1.5 + Math.random() * 1.8,
      life: 1,
      decay: 0.08 + Math.random() * 0.04
    });
  }
}

function spawnSkidMark() {
  if (!player.onGround || player.slideBlend <= 0.6 || !state.running) return;

  // 划痕不用每帧都加，不然太密
  if (Math.random() > 0.22) return;

  state.skidMarks.push({
    x: player.x - 6,
    y: groundY + 1,
    w: 10 + Math.random() * 10,
    h: 2 + Math.random() * 1.5,
    life: 1,
    decay: 0.035 + Math.random() * 0.015
  });
}

function update(deltaMs) {
  if (!state.running) {
    return;
  }
  if (!hasShield() && state.shieldHits > 0) {
    consumeShield();
  }

  const dt = Math.min(deltaMs / 16.6667, 2);
  state.prevSpeed = state.speed;

  let currentGravity = gravity;
  if (state.downPressed && !player.onGround && player.vy > -1) {
    currentGravity += fastFallAccel;
  }

  player.vy += currentGravity * dt;
  const wasOnGround = player.onGround;
  player.y += player.vy * dt;

  const hb = playerHitbox();
  // 更严格：如果命中框左右任一位置在悬崖缺口内，就视为“无落脚点”。
  const leftFootX = hb.x + hb.w * 0.25;
  const rightFootX = hb.x + hb.w * 0.75;
  const groundSolidNow = isSolidGroundAt(leftFootX) && isSolidGroundAt(rightFootX);

  if (groundSolidNow) {
    if (player.y >= groundY) {
      player.y = groundY;
      player.vy = 0;
      player.onGround = true;
      player.jumpsUsed = 0;
      if (!wasOnGround) {
        player.landRecover = 1;
      }
    } else {
      player.onGround = false;
    }
  } else {
    player.onGround = false;
    // 掉落失败：进入悬崖缺口后，脚部下探到地面以下即判定失败
    if (player.vy > 0 && player.y >= groundY + 8) {
      state.running = false;
      playGameOverSound();
      playLoseAudio(); 
    }
  }

  const targetSlide = player.onGround && state.downPressed ? 1 : 0;
  // === 滑铲特效：灰尘拖尾、火花、地面划痕 ===
if (player.onGround && player.slideBlend > 0.45 && state.running) {
  spawnSlideDust();
  spawnSlideSparks();
  spawnSkidMark();
}

// === 灰尘粒子更新 ===
for (let i = state.particles.length - 1; i >= 0; i--) {
  const p = state.particles[i];
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.vy += 0.06 * dt;
  p.vx *= 0.98;
  p.size *= 0.985;
  p.life -= p.decay * dt;

  if (p.life <= 0 || p.size < 0.5) {
    state.particles.splice(i, 1);
  }
}

// === 火花更新 ===
for (let i = state.sparks.length - 1; i >= 0; i--) {
  const s = state.sparks[i];
  s.x += s.vx * dt;
  s.y += s.vy * dt;
  s.vy += 0.12 * dt;
  s.vx *= 0.985;
  s.size *= 0.97;
  s.life -= s.decay * dt;

  if (s.life <= 0 || s.size < 0.4) {
    state.sparks.splice(i, 1);
  }
}

// === 划痕更新 ===
for (let i = state.skidMarks.length - 1; i >= 0; i--) {
  const m = state.skidMarks[i];
  m.x -= state.speed * dt; // 地面在动，划痕也要随场景左移
  m.life -= m.decay * dt;

  if (m.life <= 0 || m.x + m.w < -20) {
    state.skidMarks.splice(i, 1);
  }
}

  if (targetSlide > player.slideBlend) {
    player.slideBlend = Math.min(1, player.slideBlend + 0.18 * dt);
  } else {
    player.slideBlend = Math.max(0, player.slideBlend - 0.14 * dt);
  }

  state.dayTime += state.dayDirection * deltaMs * 0.000015;
  if (state.dayTime > 1) {
    state.dayTime = 1;
    state.dayDirection = -1;
  } else if (state.dayTime < 0) {
    state.dayTime = 0;
    state.dayDirection = 1;
  }

  const maxSpeed = 13.5;   // ❗降低上限
  const accel = 0.00008;   // ❗减缓增长
  state.speed += accel * deltaMs * (1 - state.speed / maxSpeed);
  updateScore();

  // 降低跑步肢体晃动频率（之前节奏偏快、偏剧烈）
  player.runCycle += dt * (0.09 + state.speed * 0.0085);
  if (player.landRecover > 0) {
    player.landRecover = Math.max(0, player.landRecover - 0.09 * dt);
  }

  state.obstacleTimer += deltaMs;
  if (state.obstacleTimer >= state.obstacleInterval) {
    state.obstacleTimer = 0;
    addObstacle();
    state.obstacleInterval = 860 + Math.random() * 520;
  }

  state.cliffTimer += deltaMs;
  if (state.cliffTimer >= state.cliffInterval) {
    state.cliffTimer = 0;
    addCliff();
    // 随着速度提升更密集
    state.cliffInterval = 6200 - Math.min(2200, (state.speed - 6.6) * 180) + Math.random() * 2600;
  }

  state.powerupTimer += deltaMs;
  if (state.powerupTimer >= state.powerupInterval) {
    state.powerupTimer = 0;
    addShieldPowerup();
    state.powerupInterval = 8200 + Math.random() * 6200;
  }

  state.coinTimer += deltaMs;
  if (state.coinTimer >= state.coinInterval) {
    state.coinTimer = 0;
    // 增加金币生成频率：有概率连续生成两枚
    addCoin();
    if (Math.random() < 0.28) {
      addCoin();
    }
    state.coinInterval = 520 + Math.random() * 360;
  }

// === 炮弹生成优化：1000米内最多2次，高低炮弹交替 ===
state.cannonTimer += deltaMs;

if (state.score <= 1000) {
  // 前1000米最多触发2次，频率明显降低
  const interval = 12000 + Math.random() * 6000; // 12~18秒

  if (
    state.cannonCountUnder1000 < 2 &&
    state.cannonTimer >= interval &&
    cannonballs.length < 1
  ) {
    state.cannonTimer = 0;
    addCannonball();
    state.cannonCountUnder1000 += 1;
  }
} else {
  // 1000米后继续生成，但比原版更稀疏
  const base = 9000;
  const difficulty = Math.min(2500, (state.score - 1000) * 0.25);
  const interval = base - difficulty + Math.random() * 5000;

  if (state.cannonTimer >= interval && cannonballs.length < 1) {
    state.cannonTimer = 0;
    addCannonball();
  }
}

  for (const cloud of clouds) {
    cloud.x -= cloud.s * dt * (0.65 + state.speed * 0.03);
    if (cloud.x + cloud.w < -20) {
      cloud.x = canvas.width + Math.random() * 180;
      cloud.y = 20 + Math.random() * 130;
    }
  }
  for (const hill of hills) {
    hill.x -= dt * (0.4 + state.speed * 0.08);
    if (hill.x + hill.w < -20) {
      hill.x = canvas.width + Math.random() * 120;
      hill.w = 180 + Math.random() * 120;
      hill.h = 40 + Math.random() * 48;
    }
  }

  for (const m of farMountains) {
    m.x -= dt * (state.speed * 0.08 + 0.18) * m.p;
    if (m.x + m.w < -80) {
      m.x = canvas.width + Math.random() * 300;
      m.w = 240 + Math.random() * 180;
      m.h = 70 + Math.random() * 90;
      m.p = 0.14 + Math.random() * 0.18;
    }
  }
  for (const tree of trees) {
    tree.x -= dt * (1 + state.speed * 0.14);
    if (tree.x < -20) {
      tree.x = canvas.width + Math.random() * 100;
      tree.h = 20 + Math.random() * 34;
    }
  }

  for (let i = cliffs.length - 1; i >= 0; i -= 1) {
    const c = cliffs[i];
    c.x -= state.speed * dt;
    if (c.x + c.w < -40) {
      cliffs.splice(i, 1);
    }
  }

  for (let i = coins.length - 1; i >= 0; i -= 1) {
    const c = coins[i];
    c.x -= state.speed * dt;
    if (c.x + c.r < -20) {
      coins.splice(i, 1);
      continue;
    }
    const hb = playerHitbox();
    const cx = c.x;
    const cy = c.y;
    const closestX = Math.max(hb.x, Math.min(cx, hb.x + hb.w));
    const closestY = Math.max(hb.y, Math.min(cy, hb.y + hb.h));
    const dx = cx - closestX;
    const dy = cy - closestY;
    if (dx * dx + dy * dy < c.r * c.r) {
      state.score += coinBonus;
      playCoinSound();
      coins.splice(i, 1);
      updateScore();
    }
  }

  for (let i = powerups.length - 1; i >= 0; i -= 1) {
    const p = powerups[i];
    p.x -= state.speed * dt;
    if (p.x + p.w < -30) {
      powerups.splice(i, 1);
      continue;
    }
    if (isColliding(playerHitbox(), p)) {
      activateShield();
      playShieldPickupSound();
      powerups.splice(i, 1);
    }
  }

  for (let i = obstacles.length - 1; i >= 0; i -= 1) {
    const o = obstacles[i];
    o.x -= state.speed * dt;
    if (o.x + o.w < -60) {
      obstacles.splice(i, 1);
      continue;
    }
    if (isObstacleColliding(o)) {
      if (hasShield()) {
        consumeShield();
        playShieldBreakSound();
        obstacles.splice(i, 1);
      } else {
        state.running = false;
        playGameOverSound();
        playLoseAudio(); 
      }
    }
  }

      // === 炮弹运动 & 碰撞 ===
for (let i = cannonballs.length - 1; i >= 0; i--) {
  const c = cannonballs[i];
  const now = performance.now();

// 预警阶段（1秒）
if (c.warning) {
  if (now - c.spawnTime > 1000) {
    c.warning = false;
  }
  continue;
}

  // 飞行
  c.x -= c.speed * dt;

  if (c.x + c.r < -20) {
    cannonballs.splice(i, 1);
    continue;
  }

  // 碰撞
  const hb = playerHitbox();
  if (
    hb.x < c.x + c.r &&
    hb.x + hb.w > c.x - c.r &&
    hb.y < c.y + c.r &&
    hb.y + hb.h > c.y - c.r
  ) {
    if (hasShield()) {
      consumeShield();
      playShieldBreakSound();
      cannonballs.splice(i, 1);
    } else {
      state.running = false;
      playGameOverSound();
      playLoseAudio(); 
    }
  }
}
  state.score += (0.05 + state.speed * 0.015) * dt;

}

function playerHitbox() {
  if (player.slideBlend > 0.45) {
    return {
      x: player.x - 22,
      y: player.y - 38,
      w: 46,
      h: 38
    };
  }
  const bodyTop = player.y - player.bodyHeight;
  return {
    x: player.x - 18,
    y: bodyTop - player.headSize,
    w: 36,
    h: player.bodyHeight + player.headSize
  };
}

function isObstacleColliding(obstacle) {
  if (obstacle.type === "spike") {
    const box = {
      x: obstacle.x + 4,
      y: obstacle.y + 10,
      w: Math.max(8, obstacle.w - 8),
      h: Math.max(8, obstacle.h - 10)
    };
    return isColliding(playerHitbox(), box);
  }
  return isColliding(playerHitbox(), obstacle);
}

function isColliding(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function rectsOverlap(aX, aY, aW, aH, bX, bY, bW, bH) {
  return aX < bX + bW && aX + aW > bX && aY < bY + bH && aY + aH > bY;
}

function isSolidGroundAt(x) {
  // cliffs 表示“地面缺口”，只要落在缺口内部就认为无地面可站立
  for (const c of cliffs) {
    if (x > c.x && x < c.x + c.w) {
      return false;
    }
  }
  return true;
}

function isRectOverObstacles(x, y, w, h) {
  for (const o of obstacles) {
    if (rectsOverlap(x, y, w, h, o.x, o.y, o.w, o.h)) {
      return true;
    }
  }
  return false;
}

function hasLowbarNearX(x, padding = 1000) {
  for (const o of obstacles) {
    if (o.type !== "lowbar") continue;
    if (x + padding > o.x && x - padding < o.x + o.w) {
      return true;
    }
  }
  return false;
}

function hasCliffNearX(x, padding = 1000) {
  for (const c of cliffs) {
    if (x + padding > c.x && x - padding < c.x + c.w) {
      return true;
    }
  }
  return false;
}

function canSpawnRect(x, y, w, h) {
  // 生成物允许在障碍“上方/周围”，但不允许与障碍相交；
  // 并且需要落在有地面的区域（避免生成在悬崖空洞中）。
  const leftX = x + w * 0.25;
  const rightX = x + w * 0.75;
  if (!isSolidGroundAt(leftX) || !isSolidGroundAt(rightX)) {
    return false;
  }
  if (isRectOverObstacles(x, y, w, h)) {
    return false;
  }
  return true;
}

function mixColor(c1, c2, t) {
  const r = Math.round(c1[0] + (c2[0] - c1[0]) * t);
  const g = Math.round(c1[1] + (c2[1] - c1[1]) * t);
  const b = Math.round(c1[2] + (c2[2] - c1[2]) * t);
  return `rgb(${r}, ${g}, ${b})`;
}

function drawSky() {
  const day = state.dayTime;
  const top = mixColor([10, 15, 35], [120, 198, 255], day);
  const bottom = mixColor([20, 24, 56], [235, 245, 255], day);

  const grad = ctx.createLinearGradient(0, 0, 0, groundY);
  grad.addColorStop(0, top);
  grad.addColorStop(1, bottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, groundY + 1);

  const nightOpacity = 1 - day;
  if (nightOpacity > 0.05) {
    for (const s of stars) {
      const twinkle = 0.5 + Math.sin(performance.now() * 0.002 + s.tw) * 0.5;
      ctx.fillStyle = `rgba(255,255,220,${(0.1 + twinkle * 0.6) * nightOpacity})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const sunX = 80 + state.dayTime * (canvas.width - 160);
  const sunY = 75 + Math.sin(state.dayTime * Math.PI) * 72;
  const moonX = canvas.width - sunX;
  const moonY = 90 + Math.sin(state.dayTime * Math.PI) * 70;

  ctx.fillStyle = `rgba(255, 230, 110, ${0.2 + day * 0.7})`;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 24, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = `rgba(230, 235, 255, ${0.15 + (1 - day) * 0.75})`;
  ctx.beginPath();
  ctx.arc(moonX, moonY, 17, 0, Math.PI * 2);
  ctx.fill();
}

function drawHillsAndTrees() {
  const day = state.dayTime;
  const hillColor = mixColor([26, 42, 56], [120, 175, 108], day);
  ctx.fillStyle = hillColor;
  for (const h of hills) {
    ctx.beginPath();
    ctx.ellipse(h.x + h.w / 2, groundY + 10, h.w / 2, h.h, 0, Math.PI, 0, true);
    ctx.fill();
  }

  const trunk = mixColor([42, 29, 22], [92, 67, 44], day);
  const leaf = mixColor([22, 56, 30], [56, 134, 68], day);
  for (const t of trees) {
    ctx.fillStyle = trunk;
    ctx.fillRect(t.x - 2, groundY - 10 - t.h, 4, t.h);
    ctx.fillStyle = leaf;
    ctx.beginPath();
    ctx.arc(t.x, groundY - 14 - t.h, 10, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawFarMountains() {
  const day = state.dayTime;
  // 远景颜色随昼夜变化更明显
  const fill1 = mixColor([20, 30, 55], [110, 150, 240], day);
  const fill2 = mixColor([10, 18, 35], [70, 110, 190], day);
  const outline = mixColor([45, 60, 85], [130, 170, 240], day);

  const baseY = groundY + 25;

  ctx.lineWidth = 1;
  for (let i = 0; i < farMountains.length; i += 1) {
    const m = farMountains[i];
    const useFill = i % 2 === 0 ? fill1 : fill2;
    ctx.fillStyle = useFill;
    ctx.strokeStyle = outline;
    ctx.globalAlpha = 0.85;

    const peak1 = baseY - m.h * (0.7 + (i % 3) * 0.08);
    const a = m.x;
    const b = m.x + m.w;

    ctx.beginPath();
    ctx.moveTo(a, baseY);
    ctx.lineTo(a + m.w * 0.25, peak1);
    ctx.lineTo(a + m.w * 0.55, peak1 - m.h * 0.15);
    ctx.lineTo(a + m.w * 0.85, peak1 - m.h * 0.05);
    ctx.lineTo(b, baseY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawGround() {
  const day = state.dayTime;
  const groundColor = mixColor([30, 30, 36], [47, 55, 47], day);
  const strokeColor = mixColor([75, 75, 90], [115, 125, 115], day);

  const topY = groundY + 1;
  const groundH = canvas.height - groundY;

  const visibleCliffs = cliffs
    .filter((c) => c.x + c.w > 0 && c.x < canvas.width)
    .slice()
    .sort((a, b) => a.x - b.x);

  // 只在“有地面”的区域画地面；缺口保持天空，从而形成悬崖。
  ctx.fillStyle = groundColor;
  let cursor = 0;
  for (const c of visibleCliffs) {
    const gapStart = Math.max(0, c.x);
    const gapEnd = Math.min(canvas.width, c.x + c.w);
    if (gapEnd <= cursor) continue;

    if (gapStart > cursor) {
      ctx.fillRect(cursor, topY, gapStart - cursor, groundH);
    }

    cursor = Math.max(cursor, gapEnd);
  }
  if (cursor < canvas.width) {
    ctx.fillRect(cursor, topY, canvas.width - cursor, groundH);
  }

  // 悬崖内绘制火焰（醒目提示危险区域）
  const flameTime = performance.now() * 0.01;
  for (const c of visibleCliffs) {
    const gapStart = Math.max(0, c.x);
    const gapEnd = Math.min(canvas.width, c.x + c.w);
    const gapW = gapEnd - gapStart;
    if (gapW <= 6) continue;

    // 熔岩底色
    const lavaGrad = ctx.createLinearGradient(0, groundY + 2, 0, canvas.height);
    lavaGrad.addColorStop(0, "rgba(255, 120, 0, 0.85)");
    lavaGrad.addColorStop(0.55, "rgba(255, 70, 0, 0.9)");
    lavaGrad.addColorStop(1, "rgba(120, 15, 0, 0.95)");
    ctx.fillStyle = lavaGrad;
    ctx.fillRect(gapStart, groundY + 2, gapW, canvas.height - (groundY + 2));

    // 火焰舌头
    const flameCount = Math.max(4, Math.floor(gapW / 18));
    for (let i = 0; i < flameCount; i += 1) {
      const fx = gapStart + (i + 0.5) * (gapW / flameCount);
      const wave = Math.sin(flameTime + i * 0.9);
      const flameH = 14 + (wave * 0.5 + 0.5) * 18;
      const flameW = 6 + (Math.cos(flameTime * 0.9 + i) * 0.5 + 0.5) * 6;

      ctx.fillStyle = "rgba(255, 220, 80, 0.9)";
      ctx.beginPath();
      ctx.moveTo(fx, groundY + 1 - flameH);
      ctx.quadraticCurveTo(fx - flameW, groundY + 1 - flameH * 0.42, fx, groundY + 1);
      ctx.quadraticCurveTo(fx + flameW, groundY + 1 - flameH * 0.42, fx, groundY + 1 - flameH);
      ctx.fill();

      ctx.fillStyle = "rgba(255, 120, 20, 0.88)";
      ctx.beginPath();
      ctx.moveTo(fx, groundY + 1 - flameH * 0.72);
      ctx.quadraticCurveTo(
        fx - flameW * 0.55,
        groundY + 1 - flameH * 0.28,
        fx,
        groundY + 1
      );
      ctx.quadraticCurveTo(
        fx + flameW * 0.55,
        groundY + 1 - flameH * 0.28,
        fx,
        groundY + 1 - flameH * 0.72
      );
      ctx.fill();
    }
  }

  // 斜纹只在实地上画
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 2;
  for (let x = 0; x < canvas.width; x += 28) {
    const sampleX = x + 6;
    if (!isSolidGroundAt(sampleX)) continue;
    ctx.beginPath();
    ctx.moveTo(x, groundY + 1);
    ctx.lineTo(x + 12, groundY + 11);
    ctx.stroke();
  }
}

function drawClouds() {
  const alpha = 0.2 + state.dayTime * 0.75;
  ctx.fillStyle = `rgba(255,255,255,${alpha})`;
  for (const c of clouds) {
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, c.w * 0.45, 16, 0, 0, Math.PI * 2);
    ctx.ellipse(c.x + 20, c.y - 8, c.w * 0.34, 14, 0, 0, Math.PI * 2);
    ctx.ellipse(c.x + 38, c.y, c.w * 0.39, 15, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawLimb(startX, startY, angleDeg, upperLen, lowerLen, bendDeg) {
  const a = (angleDeg * Math.PI) / 180;
  const bx = startX + Math.cos(a) * upperLen;
  const by = startY + Math.sin(a) * upperLen;
  const b = ((angleDeg + bendDeg) * Math.PI) / 180;
  const ex = bx + Math.cos(b) * lowerLen;
  const ey = by + Math.sin(b) * lowerLen;
  ctx.beginPath();
  ctx.moveTo(startX, startY);
  ctx.lineTo(bx, by);
  ctx.lineTo(ex, ey);
  ctx.stroke();
}

function drawPlayer() {
  const footY = player.y;
  const inAir = !player.onGround;
  const rising = player.vy < -1;
  const sliding = player.slideBlend > 0.45;
  const landSquash = player.landRecover * 4;

  const bodyStretch = inAir ? (rising ? -4 : 2) : landSquash;
  const bodyH = player.bodyHeight + bodyStretch;
  
  const pivotX = player.x + (inAir ? player.vy * -0.14 : 0);
  // 让“脚的最底端”更贴近地面顶部像素（地面在 groundY+1 开始绘制）
  const pivotY = footY + 1;

  ctx.save();
  ctx.translate(pivotX, pivotY);

  ctx.strokeStyle = "#000";
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  let headPivotY = 0;
  let headRotation = 0; 

  if (sliding) {
    // --- 滑铲姿态优化 ---
    const slideT = Math.min(1, Math.max(0, player.slideBlend));
    const slideEase = slideT * slideT * (3 - 2 * slideT); // smoothstep
    // 滑铲：两手向后撑地（向左），两腿向右伸（向右）
    const torsoStartX = -6 - slideEase * 5;
    const torsoStartY = -14 + slideEase * 5;
    const torsoEndX = 22 + slideEase * 28;
    const torsoEndY = -28 + slideEase * 10;
    
    ctx.beginPath();
    ctx.moveTo(torsoStartX, torsoStartY);
    ctx.lineTo(torsoEndX, torsoEndY);
    ctx.stroke();

    headPivotY = torsoEndY;
    const headPivotX = torsoEndX;
    // 头部旋转：顺着滑动方向倾斜
    // Bind head tightly to the torso endpoint; avoid extra rotation to prevent
    // visible gap/shake during the slide.
    headRotation = 0;

    const shoulderX = torsoStartX;
    const shoulderY = torsoStartY;
    const hipX = torsoEndX;
    const hipY = torsoEndY;

    // 手（向后撑地）
    // angleDeg 在 90~180 会朝左且向下（sin>0），更贴合“撑地”效果
    const leftArmAngle = 165 - slideEase * 6;
    const leftElbowBend = 12 + slideEase * 6; // 确保第二段仍在 90~180，避免向上断开
    const rightArmAngle = 176 - slideEase * 4;
    // 保持第二段仍朝左下（避免超过 180 导致向上“打折”）
    const rightElbowBend = 4 + slideEase * 1;
    // 手短：上臂略短、前臂更短
    drawLimb(shoulderX, shoulderY, leftArmAngle, 16, 10, leftElbowBend);
    drawLimb(shoulderX, shoulderY, rightArmAngle, 14, 9, rightElbowBend);

    // 腿（向右伸滑铲）
    // angleDeg 在 0~90 会朝右且向下
    const leftLegAngle = 42 + slideEase * 10;
    const leftKneeBend = 18 - slideEase * 6; // 第二段仍保持 0~90 附近
    const rightLegAngle = 22 + slideEase * 8;
    const rightKneeBend = 24 - slideEase * 8;
    // 腿长：更好看且线段连接更明显
    drawLimb(hipX, hipY, leftLegAngle, 26, 18, leftKneeBend);
    drawLimb(hipX, hipY, rightLegAngle, 26, 18, rightKneeBend);

    ctx.translate(headPivotX, headPivotY);

  } else {
    // --- 奔跑/跳跃姿态优化 ---
    const neckY = -bodyH;
    // 跑步：躯干竖直 -> 微微前倾 -> 竖直（只前倾，且保持主体连贯）
    const phase = player.runCycle;
    const torsoLean = inAir ? 0 : ((1 - Math.cos(phase * 2)) * 0.06);
    ctx.rotate(torsoLean);

    const hipY = -bodyH * 0.38;
    // 手适当向上：肩膀抬高一点距离
    const shoulderY = neckY + 22;
    headPivotY = neckY;

    // 躯干线段（受旋转影响）
    ctx.beginPath();
    ctx.moveTo(0, neckY);
    ctx.lineTo(0, hipY);
    ctx.stroke();

    // 手臂与腿严格反相：左腿前时右腿后，右腿前时左腿后
const runSignal = Math.sin(phase);

// 手臂也做自然反摆
const leftArmSignal = -runSignal;
const rightArmSignal = runSignal;

// 左右腿严格互为相反数，避免同向摆动
const leftLegSignal = runSignal;
const rightLegSignal = -runSignal;

// 手短：左手在左、右手在右
let leftArmAngle = 122 + leftArmSignal * 14;
let rightArmAngle = 58 + rightArmSignal * 14;
let leftElbowBend = 10 + Math.max(0, -leftArmSignal) * 8;
let rightElbowBend = 8 + Math.max(0, -rightArmSignal) * 8;

// 腿：严格前后交替，摆幅更大
// 左腿前摆时角度减小，后摆时角度增大；右腿相反
let leftLegAngle = 98 + leftLegSignal * 20;
let rightLegAngle = 82 + rightLegSignal * 20;

// 前摆腿屈膝更多，后摆腿更舒展
let leftKneeBend = 10 + Math.max(0, leftLegSignal) * 22;
let rightKneeBend = 10 + Math.max(0, rightLegSignal) * 22;

if (inAir) {
  if (rising) {
    leftArmAngle = -132;
    rightArmAngle = -60;
    leftLegAngle = 120;
    rightLegAngle = 64;
    leftKneeBend = 28;
    rightKneeBend = 18;
    leftElbowBend = 24;
    rightElbowBend = 18;
  } else {
    leftArmAngle = -72;
    rightArmAngle = -128;
    leftLegAngle = 74;
    rightLegAngle = 116;
    leftKneeBend = 18;
    rightKneeBend = 18;
    leftElbowBend = 16;
    rightElbowBend = 16;
  }
}

// 手臂
drawLimb(0, shoulderY, leftArmAngle, 12, 9, leftElbowBend);
drawLimb(0, shoulderY, rightArmAngle, 12, 9, rightElbowBend);

// 腿：后腿先画，前腿后画，减少视觉重叠
const leftLegFront = leftLegSignal > rightLegSignal;

if (leftLegFront) {
  drawLimb(0, hipY, rightLegAngle, 14, 16, rightKneeBend); // 后腿
  drawLimb(0, hipY, leftLegAngle, 14, 16, leftKneeBend);   // 前腿
} else {
  drawLimb(0, hipY, leftLegAngle, 14, 16, leftKneeBend);   // 后腿
  drawLimb(0, hipY, rightLegAngle, 14, 16, rightKneeBend); // 前腿
}

    ctx.translate(0, headPivotY);
  }

  // 绘制头像
  const headSize = player.headSize;
  const half = headSize / 2;
  // Head anchor: apply the same translation for all states so the head stays
  // tightly connected to the torso line endpoint.
  ctx.translate(0, -half + 2);

  if (headRotation !== 0) {
    ctx.rotate(headRotation);
  }

  if (headMaskCanvas) {
    ctx.drawImage(headMaskCanvas, -half, -half, headSize, headSize);
  } else if (headImage.complete && headImage.naturalWidth > 0) {
    ctx.drawImage(headImage, -half, -half, headSize, headSize);
  } else {
    ctx.fillStyle = "#cccccc";
    ctx.fillRect(-half, -half, headSize, headSize);
  }

  // 护盾逻辑
  if (hasShield()) {
    const pulse = 0.8 + Math.sin(performance.now() * 0.015) * 0.18;
    ctx.strokeStyle = "rgba(0, 180, 255, 0.9)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, headSize * (0.62 + pulse * 0.09), 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}




function drawObstacleItem(obstacle) {
  if (obstacle.type === "lowbar") {
    // Hanging thick cuboid beam, designed for slide-only evasion.
    ctx.fillStyle = "#202020";
    ctx.fillRect(obstacle.x, obstacle.y, obstacle.w, obstacle.h);
    ctx.fillStyle = "#141414";
    ctx.fillRect(obstacle.x, obstacle.y + obstacle.h - 8, obstacle.w, 8);
    ctx.fillRect(obstacle.x + 4, obstacle.y, 6, obstacle.h);
    ctx.fillRect(obstacle.x + obstacle.w - 10, obstacle.y, 6, obstacle.h);
    return;
  }
  if (obstacle.type === "block") {
    ctx.fillStyle = "#141414";
    ctx.fillRect(obstacle.x, obstacle.y, obstacle.w, obstacle.h);
    return;
  }
  if (obstacle.type === "pillar") {
    ctx.fillStyle = "#0e0e0e";
    ctx.fillRect(obstacle.x, obstacle.y, obstacle.w, obstacle.h);
    ctx.fillStyle = "#2d2d2d";
    ctx.fillRect(obstacle.x + obstacle.w * 0.25, obstacle.y, obstacle.w * 0.2, obstacle.h);
    return;
  }
  ctx.fillStyle = "#111";
  ctx.beginPath();
  ctx.moveTo(obstacle.x, groundY + 1);
  ctx.lineTo(obstacle.x + obstacle.w / 2, obstacle.y);
  ctx.lineTo(obstacle.x + obstacle.w, groundY + 1);
  ctx.closePath();
  ctx.fill();
}

function drawObstacles() {
  obstacles.forEach(drawObstacleItem);
}

function drawPowerups() {
  powerups.forEach((p) => {
    ctx.fillStyle = "rgba(45, 165, 255, 0.18)";
    ctx.beginPath();
    ctx.arc(p.x + p.w / 2, p.y + p.h / 2, p.w * 0.95, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#1b86d6";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x + p.w / 2, p.y + p.h / 2, p.w * 0.42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(p.x + p.w / 2, p.y + 4);
    ctx.lineTo(p.x + p.w / 2, p.y + p.h - 4);
    ctx.moveTo(p.x + 4, p.y + p.h / 2);
    ctx.lineTo(p.x + p.w - 4, p.y + p.h / 2);
    ctx.stroke();
  });
}

function drawCoins() {
  coins.forEach((c) => {
    const spin = 0.45 + Math.sin(performance.now() * 0.01 + c.x * 0.02) * 0.55;
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.scale(spin, 1);
    ctx.fillStyle = "#f6c632";
    ctx.beginPath();
    ctx.arc(0, 0, c.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#b47e05";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, c.r - 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  });
}

function drawCannonballs() {
  cannonballs.forEach(c => {
    if (c.warning) {
      // 红色闪烁预警线
      const blink = Math.sin(performance.now() * 0.02) > 0;
      if (blink) {
        ctx.strokeStyle = "rgba(255, 0, 0, 0.35)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, c.y);
        ctx.lineTo(canvas.width, c.y);
        ctx.stroke();
      }
      return;
    }

    // 炮弹
    ctx.fillStyle = "#222";
    ctx.beginPath();
    ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "orange";
    ctx.beginPath();
    ctx.arc(c.x + 4, c.y - 4, 4, 0, Math.PI * 2);
    ctx.fill();
  });
}

function drawDangerVignette() {
  let dangerAlpha = 0;

  // 只要有处于预警阶段的炮弹，就触发边缘红光
  for (const c of cannonballs) {
    if (!c.warning) continue;

    const elapsed = performance.now() - c.spawnTime;
    const t = Math.min(1, elapsed / 1000); // 1秒预警进度

    // 越接近发射，闪得越快、越亮
    const blinkSpeed = 0.02 + t * 0.08;
    const blink = 0.45 + 0.55 * Math.abs(Math.sin(performance.now() * blinkSpeed));
    const alpha = (0.06 + t * 0.22) * blink;

    if (alpha > dangerAlpha) dangerAlpha = alpha;
  }

  if (dangerAlpha <= 0.001) return;

  const w = canvas.width;
  const h = canvas.height;
  const edge = 90;

  // 上边
  let grad = ctx.createLinearGradient(0, 0, 0, edge);
  grad.addColorStop(0, `rgba(255,0,0,${dangerAlpha})`);
  grad.addColorStop(1, "rgba(255,0,0,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, edge);

  // 下边
  grad = ctx.createLinearGradient(0, h, 0, h - edge);
  grad.addColorStop(0, `rgba(255,0,0,${dangerAlpha})`);
  grad.addColorStop(1, "rgba(255,0,0,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, h - edge, w, edge);

  // 左边
  grad = ctx.createLinearGradient(0, 0, edge, 0);
  grad.addColorStop(0, `rgba(255,0,0,${dangerAlpha})`);
  grad.addColorStop(1, "rgba(255,0,0,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, edge, h);

  // 右边
  grad = ctx.createLinearGradient(w, 0, w - edge, 0);
  grad.addColorStop(0, `rgba(255,0,0,${dangerAlpha})`);
  grad.addColorStop(1, "rgba(255,0,0,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(w - edge, 0, edge, h);
}

function drawGameOver() {
  if (state.running) {
    return;
  }
  ctx.fillStyle = "rgba(0, 0, 0, 0.5)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#fff";
  ctx.font = "bold 54px Microsoft YaHei";
  ctx.textAlign = "center";
  ctx.fillText("游戏结束", canvas.width / 2, canvas.height / 2 - 15);
  ctx.font = "26px Microsoft YaHei";
  ctx.fillText("按 R 重新开始", canvas.width / 2, canvas.height / 2 + 38);
}

function draw() {
  drawSky();
  drawClouds();
  drawFarMountains();
  drawHillsAndTrees();
  drawGround();
  drawObstacles();
  drawPowerups();
  drawCoins();
  drawCannonballs();
  drawDangerVignette();

// --- 地面划痕 ---
state.skidMarks.forEach(m => {
  ctx.fillStyle = `rgba(55, 55, 55, ${m.life * 0.28})`;
  ctx.fillRect(m.x, m.y, m.w, m.h);
});

// --- 灰尘拖尾 ---
state.particles.forEach(p => {
  ctx.fillStyle = `rgba(180, 180, 180, ${p.life * 0.6})`;
  ctx.beginPath();
  ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
  ctx.fill();
});

// --- 火花 ---
state.sparks.forEach(s => {
  ctx.strokeStyle = `rgba(255, 190, 60, ${s.life * 0.9})`;
  ctx.lineWidth = Math.max(1, s.size);
  ctx.beginPath();
  ctx.moveTo(s.x, s.y);
  ctx.lineTo(s.x - s.vx * 1.4, s.y - s.vy * 0.6);
  ctx.stroke();
});
  // ---------------------------------


  drawPlayer();
  drawGameOver();
}

function updateScore() {
  const score = Math.floor(state.score);
  if (score > state.highScore) {
    state.highScore = score;
    saveHighScore(score);
  }
  const shieldText = hasShield() ? " | 护盾: 1" : "";
  scoreEl.textContent = `分数: ${score} | 最高分: ${state.highScore}${shieldText}`;
}

function loop(timestamp) {
  if (!state.lastTime) {
    state.lastTime = timestamp;
  }
  const deltaMs = timestamp - state.lastTime;
  state.lastTime = timestamp;

  update(deltaMs);
  draw();
  requestAnimationFrame(loop);
}

function buildHeadMaskFromBackground() {
  const size = 128;
  const off = document.createElement("canvas");
  off.width = size;
  off.height = size;
  const octx = off.getContext("2d", { willReadFrequently: true });
  octx.drawImage(headImage, 0, 0, size, size);
  const img = octx.getImageData(0, 0, size, size);
  const data = img.data;

  const corners = [
    getPixelRgb(data, size, 0, 0),
    getPixelRgb(data, size, size - 1, 0),
    getPixelRgb(data, size, 0, size - 1),
    getPixelRgb(data, size, size - 1, size - 1)
  ];
  const bg = corners.reduce(
    (acc, c) => ({
      r: acc.r + c.r / corners.length,
      g: acc.g + c.g / corners.length,
      b: acc.b + c.b / corners.length
    }),
    { r: 0, g: 0, b: 0 }
  );

  const threshold = 78;
  const softEdgeThreshold = 106;
  const whiteCutoff = 228;
  const whiteDiffLimit = 30;
  const seen = new Uint8Array(size * size);
  const queue = [];
  let qIndex = 0;

  function isNearWhite(r, g, b) {
    const maxV = Math.max(r, g, b);
    const minV = Math.min(r, g, b);
    return maxV >= whiteCutoff && maxV - minV <= whiteDiffLimit;
  }

  function isBackgroundLike(x, y) {
    const p = getPixelRgb(data, size, x, y);
    const dr = p.r - bg.r;
    const dg = p.g - bg.g;
    const db = p.b - bg.b;
    const dist = Math.sqrt(dr * dr + dg * dg + db * db);
    if (dist <= threshold) {
      return true;
    }
    if (isNearWhite(p.r, p.g, p.b)) {
      return true;
    }
    return false;
  }

  function pushIfBackground(x, y) {
    if (x < 0 || y < 0 || x >= size || y >= size) {
      return;
    }
    const idx = y * size + x;
    if (seen[idx]) {
      return;
    }
    if (!isBackgroundLike(x, y)) {
      return;
    }
    seen[idx] = 1;
    queue.push(idx);
  }

  for (let x = 0; x < size; x += 1) {
    pushIfBackground(x, 0);
    pushIfBackground(x, size - 1);
  }
  for (let y = 1; y < size - 1; y += 1) {
    pushIfBackground(0, y);
    pushIfBackground(size - 1, y);
  }
  while (qIndex < queue.length) {
    const idx = queue[qIndex];
    qIndex += 1;
    const x = idx % size;
    const y = Math.floor(idx / size);
    pushIfBackground(x + 1, y);
    pushIfBackground(x - 1, y);
    pushIfBackground(x, y + 1);
    pushIfBackground(x, y - 1);
  }

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const idx = y * size + x;
      if (!seen[idx]) {
        continue;
      }
      const i = idx * 4;
      data[i + 3] = 0;
    }
  }

  // Remove remaining near-white isolated paper/background pixels.
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = (y * size + x) * 4;
      if (data[i + 3] === 0) {
        continue;
      }
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const maxV = Math.max(r, g, b);
      const minV = Math.min(r, g, b);
      if (maxV >= whiteCutoff && maxV - minV <= whiteDiffLimit) {
        data[i + 3] = 0;
      }
    }
  }

  // Keep only largest connected opaque region to preserve head silhouette.
  const kept = new Uint8Array(size * size);
  const visited = new Uint8Array(size * size);
  let bestCount = 0;
  let bestPixels = [];
  const neighbors = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const idx = y * size + x;
      if (visited[idx]) {
        continue;
      }
      const i = idx * 4;
      if (data[i + 3] === 0) {
        continue;
      }
      const comp = [];
      const q = [idx];
      visited[idx] = 1;
      for (let qi = 0; qi < q.length; qi += 1) {
        const cur = q[qi];
        comp.push(cur);
        const cx = cur % size;
        const cy = Math.floor(cur / size);
        for (const n of neighbors) {
          const nx = cx + n[0];
          const ny = cy + n[1];
          if (nx < 0 || ny < 0 || nx >= size || ny >= size) {
            continue;
          }
          const nidx = ny * size + nx;
          if (visited[nidx]) {
            continue;
          }
          const ni = nidx * 4;
          if (data[ni + 3] === 0) {
            continue;
          }
          visited[nidx] = 1;
          q.push(nidx);
        }
      }
      if (comp.length > bestCount) {
        bestCount = comp.length;
        bestPixels = comp;
      }
    }
  }
  for (const idx of bestPixels) {
    kept[idx] = 1;
  }
  for (let idx = 0; idx < size * size; idx += 1) {
    if (kept[idx]) {
      continue;
    }
    const i = idx * 4;
    data[i + 3] = 0;
  }

  for (let y = 1; y < size - 1; y += 1) {
    for (let x = 1; x < size - 1; x += 1) {
      const idx = y * size + x;
      const i = idx * 4;
      if (data[i + 3] === 0) {
        continue;
      }
      const dr = data[i] - bg.r;
      const dg = data[i + 1] - bg.g;
      const db = data[i + 2] - bg.b;
      const dist = Math.sqrt(dr * dr + dg * dg + db * db);
      if (dist < softEdgeThreshold) {
        const keepAlpha = Math.min(1, (dist - threshold) / (softEdgeThreshold - threshold));
        data[i + 3] = Math.round(255 * keepAlpha);
      }
    }
  }

  octx.putImageData(img, 0, 0);
  headMaskCanvas = off;
}

function getPixelRgb(data, size, x, y) {
  const i = (y * size + x) * 4;
  return { r: data[i], g: data[i + 1], b: data[i + 2] };
}

function handleJumpInput() {
  unlockAudio();
  jump();
}

window.addEventListener("keydown", (e) => {
  if (e.code === "Space" || e.code === "ArrowUp") {
    e.preventDefault();
    handleJumpInput();
  } else if (e.code === "ArrowDown") {
    state.downPressed = true;
  } else if (e.key.toLowerCase() === "r") {
    unlockAudio();
    playStartSound(); 
    resetGame();
  }
});

window.addEventListener("keyup", (e) => {
  if (e.code === "ArrowDown") {
    state.downPressed = false;
  }
});

canvas.addEventListener("pointerdown", () => {
  handleJumpInput();
});

headImage.addEventListener("load", () => {
  buildHeadMaskFromBackground();
});

headImage.addEventListener("error", () => {
  console.warn("无法加载 character_move/lsj.(jpg|png)，使用默认灰色头部。");
});

updateScore();
requestAnimationFrame(loop);
