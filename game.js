const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

let viewWidth = 480;
let viewHeight = 640;

function resizeCanvas() {
  const rect = canvas.parentElement.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  viewWidth = Math.max(280, Math.floor(rect.width));
  viewHeight = Math.max(320, Math.floor(rect.height));

  canvas.width = Math.floor(viewWidth * dpr);
  canvas.height = Math.floor(viewHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  if (state && state.player) {
    state.player.y = viewHeight - 72;
    state.player.x = Math.max(
      state.player.radius + 8,
      Math.min(viewWidth - state.player.radius - 8, state.player.x)
    );
  }
}

const scoreEl = document.getElementById("score");
const highScoreEl = document.getElementById("high-score");
const tempoEl = document.getElementById("tempo");
const timerEl = document.getElementById("timer");
const levelNumEl = document.getElementById("level-num");
const statusTextEl = document.getElementById("status-text");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlay-title");
const overlaySubtitle = document.getElementById("overlay-subtitle");
const menuView = document.getElementById("menu-view");
const instructionsView = document.getElementById("instructions-view");
const levelsView = document.getElementById("levels-view");
const exitView = document.getElementById("exit-view");
const playBtn = document.getElementById("play-btn");
const instructionsBtn = document.getElementById("instructions-btn");
const levelsBtn = document.getElementById("levels-btn");
const exitBtn = document.getElementById("exit-btn");
const backBtns = document.querySelectorAll(".back-btn");
const levelCards = document.querySelectorAll(".level-card");

// Web Audio API Synthesizer for Background Music & SFX
const AudioEngine = {
  ctx: null,
  nextNoteTime: 0,
  step: 0,
  init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume();
    }
  },
  playTone(freq, duration, type = "sine", vol = 0.08, slideTo = null) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  },
  playJump() { this.playTone(260, 0.14, "triangle", 0.1, 560); },
  playLand() { this.playTone(110, 0.08, "sine", 0.08, 60); },
  playSwitch() { this.playTone(520, 0.1, "sawtooth", 0.07, 780); },
  playScore() { this.playTone(660, 0.12, "sine", 0.09, 990); },
  playPad() { this.playTone(320, 0.22, "square", 0.08, 880); },
  playGameOver() { this.playTone(300, 0.45, "sawtooth", 0.12, 70); },
  updateMusic() {
    if (!this.ctx || !state.running || state.paused) return;
    const now = this.ctx.currentTime;
    if (this.nextNoteTime < now) this.nextNoteTime = now;
    const stepDur = 0.24 / Math.max(0.5, state.tempo);
    const notes = [110, 110, 146.83, 130.81, 110, 164.81, 146.83, 196];
    while (this.nextNoteTime < now + 0.12) {
      const freq = notes[this.step % notes.length];
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, this.nextNoteTime);
      gain.gain.setValueAtTime(0.045, this.nextNoteTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.nextNoteTime + stepDur * 0.85);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(this.nextNoteTime);
      osc.stop(this.nextNoteTime + stepDur * 0.9);
      this.nextNoteTime += stepDur;
      this.step++;
    }
  }
};

const PHASES = [
  { name: "cyan", color: "#00e5ff", glow: "rgba(0, 229, 255, 0.45)" },
  { name: "magenta", color: "#ff2e93", glow: "rgba(255, 46, 147, 0.45)" }
];

const STORAGE_KEY = "tempo_switch_high_score";
const UNLOCK_KEY = "tempo_switch_unlocked_level";

let highScore = Number(localStorage.getItem(STORAGE_KEY) || 0);
let unlockedLevel = Number(localStorage.getItem(UNLOCK_KEY) || 1);
highScoreEl.textContent = highScore;

function refreshLevelLocks() {
  levelCards.forEach((card) => {
    const lvl = Number(card.dataset.level || 1);
    card.classList.toggle("locked", lvl > unlockedLevel);
  });
}

const state = {
  running: false,
  paused: false,
  score: 0,
  baseTempo: 0.7,
  tempo: 0.7,
  baseTime: 45,
  timeLeft: 45,
  levelNumber: 1,
  statusText: "READY",
  tutorialStep: 0,
  tutorialTimer: 0,
  tempoShiftTimer: 0,
  lastTime: 0,
  spawnTimer: 0,
  beatTime: 0,
  mouseTargetX: null,
  keys: { left: false, right: false },
  player: {
    x: viewWidth / 2,
    y: viewHeight - 72,
    vx: 0,
    vy: 0,
    radius: 16,
    speed: 240,
    accel: 2200,
    friction: 1800,
    jumpForce: -460,
    gravity: 1300,
    maxFallSpeed: 720,
    onGround: true,
    landSquash: 0,
    scaleX: 1,
    scaleY: 1,
    tilt: 0,
    animState: "idle",
    animTime: 0,
    facing: 1,
    phase: 0
  },
  obstacles: [],
  platforms: [],
  blocks: [],
  spikes: [],
  rotators: [],
  orbs: [],
  jumpPads: [],
  particles: []
};

function resetGame() {
  state.score = 0;
  state.tempo = state.baseTempo;
  state.timeLeft = state.baseTime;
  state.spawnTimer = 0;
  if (state.levelNumber === 1 || state.levelNumber === 2) {
    state.rotators = [];
  }
  state.blocks = [];
  state.orbs = [];
  state.particles = [];
  if (state.levelNumber === 1) {
    // Easy cyan-themed level: simple wide cyan platform & no spikes
    state.spikes = [];
    state.platforms = [
      { x: viewWidth * 0.3, y: viewHeight - 165, width: 135, height: 12, vx: 55, phase: 0 }
    ];
    state.jumpPads = [
      { x: viewWidth * 0.45, y: viewHeight - 62, width: 48, height: 10, phase: 0 }
    ];
  } else if (state.levelNumber === 2) {
    // Medium purple-themed level: 3 moving platforms & 2 moving spikes
    state.spikes = [
      { x: viewWidth * 0.3, y: viewHeight - 72, width: 32, height: 18, vx: 85, phase: 1 },
      { x: viewWidth * 0.65, y: viewHeight - 72, width: 32, height: 18, vx: -95, phase: 0 }
    ];
    state.platforms = [
      { x: viewWidth * 0.15, y: viewHeight - 165, baseY: viewHeight - 165, width: 100, height: 12, vx: 95, shiftAmp: 14, shiftSpeed: 2.2, phase: 0 },
      { x: viewWidth * 0.55, y: viewHeight - 245, baseY: viewHeight - 245, width: 92, height: 12, vx: -110, shiftAmp: 18, shiftSpeed: 2.6, phase: 1 },
      { x: viewWidth * 0.35, y: viewHeight - 325, baseY: viewHeight - 325, width: 88, height: 12, vx: 125, shiftAmp: 16, shiftSpeed: 3.0, phase: 0 }
    ];
    state.jumpPads = [
      { x: viewWidth * 0.16, y: viewHeight - 62, width: 44, height: 10, phase: 0 },
      { x: viewWidth * 0.8, y: viewHeight - 62, width: 44, height: 10, phase: 1 }
    ];
  } else if (state.levelNumber === 3) {
    // Hard/Fast level: 3 patrolling spikes + narrow shifting platforms for difficult jumping
    state.spikes = [
      { x: viewWidth * 0.22, y: viewHeight - 72, width: 32, height: 18, vx: 110, phase: 1 },
      { x: viewWidth * 0.5, y: viewHeight - 72, width: 32, height: 18, vx: -120, phase: 0 },
      { x: viewWidth * 0.78, y: viewHeight - 72, width: 32, height: 18, vx: 130, phase: 1 }
    ];
    state.platforms = [
      { x: viewWidth * 0.15, y: viewHeight - 175, baseY: viewHeight - 175, width: 76, height: 12, vx: 130, shiftAmp: 22, shiftSpeed: 3.2, phase: 0 },
      { x: viewWidth * 0.62, y: viewHeight - 270, baseY: viewHeight - 270, width: 72, height: 12, vx: -145, shiftAmp: 26, shiftSpeed: 3.6, phase: 1 },
      { x: viewWidth * 0.35, y: viewHeight - 365, baseY: viewHeight - 365, width: 68, height: 12, vx: 160, shiftAmp: 24, shiftSpeed: 4.0, phase: 0 }
    ];
    state.jumpPads = [
      { x: viewWidth * 0.14, y: viewHeight - 62, width: 40, height: 10, phase: 0 },
      { x: viewWidth * 0.82, y: viewHeight - 62, width: 40, height: 10, phase: 1 }
    ];
    state.rotators = [
      { x: viewWidth * 0.5, y: viewHeight * 0.42, radius: 28, angle: 0, rotSpeed: 3.4, phase: 1 }
    ];
  } else {
    // Extreme Gold Final Level: narrow platforms, 4 spikes, 2 counter-rotating hazards
    state.spikes = [
      { x: viewWidth * 0.16, y: viewHeight - 72, width: 30, height: 18, vx: 130, phase: 0 },
      { x: viewWidth * 0.38, y: viewHeight - 72, width: 30, height: 18, vx: -140, phase: 1 },
      { x: viewWidth * 0.62, y: viewHeight - 72, width: 30, height: 18, vx: 145, phase: 0 },
      { x: viewWidth * 0.84, y: viewHeight - 72, width: 30, height: 18, vx: -155, phase: 1 }
    ];
    state.platforms = [
      { x: viewWidth * 0.15, y: viewHeight - 175, baseY: viewHeight - 175, width: 58, height: 11, vx: 155, shiftAmp: 26, shiftSpeed: 4.0, phase: 0 },
      { x: viewWidth * 0.65, y: viewHeight - 275, baseY: viewHeight - 275, width: 56, height: 11, vx: -170, shiftAmp: 28, shiftSpeed: 4.4, phase: 1 },
      { x: viewWidth * 0.38, y: viewHeight - 375, baseY: viewHeight - 375, width: 54, height: 11, vx: 185, shiftAmp: 26, shiftSpeed: 4.8, phase: 0 }
    ];
    state.jumpPads = [
      { x: viewWidth * 0.12, y: viewHeight - 62, width: 36, height: 10, phase: 0 },
      { x: viewWidth * 0.84, y: viewHeight - 62, width: 36, height: 10, phase: 1 }
    ];
    state.rotators = [
      { x: viewWidth * 0.32, y: viewHeight * 0.38, radius: 28, angle: 0, rotSpeed: 4.2, phase: 0 },
      { x: viewWidth * 0.68, y: viewHeight * 0.48, radius: 28, angle: 0, rotSpeed: -4.4, phase: 1 }
    ];
  }
  state.player.x = viewWidth / 2;
  state.player.y = viewHeight - 72;
  state.player.vx = 0;
  state.player.vy = 0;
  state.player.onGround = true;
  state.player.landSquash = 0;
  state.player.animState = "idle";
  state.player.phase = 0;
  state.paused = false;
  state.tutorialStep = 0;
  state.tutorialTimer = 0;
  updateHud();
}

function addScore(points) {
  const mult = state.timeLeft <= 15 ? 2 : 1;
  state.score += points * mult;
  updateHud();
}
function updateHud() {
  tempoEl.textContent = `${state.tempo.toFixed(1)}x`;
  timerEl.textContent = `${Math.max(0, Math.ceil(state.timeLeft))}s`;
  levelNumEl.textContent = state.levelNumber;
  statusTextEl.textContent = state.statusText;
  if (state.score > highScore) {
    highScore = state.score;
    highScoreEl.textContent = highScore;
    localStorage.setItem(STORAGE_KEY, String(highScore));
  }
}

function switchPhase() {
  if (!state.running || state.paused) return;
  state.player.phase = state.player.phase === 0 ? 1 : 0;
  AudioEngine.playSwitch();
  if (state.levelNumber === 1 && state.tutorialStep === 0) {
    state.tutorialStep = 1;
    state.tutorialTimer = 0;
  }
  spawnParticles(state.player.x, state.player.y, PHASES[state.player.phase].color, 10);
}

function spawnParticles(x, y, color, count = 12) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 60 + Math.random() * 160;
    state.particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 0.45 + Math.random() * 0.25,
      maxLife: 0.7,
      color
    });
  }
}

function spawnObstacle() {
  const isEasy = state.levelNumber === 1;
  const phase = isEasy ? 0 : Math.random() < 0.5 ? 0 : 1;
  const gapWidth = isEasy
    ? Math.max(130, viewWidth * 0.42)
    : Math.max(90, Math.min(150, viewWidth * 0.34) - state.tempo * 8);
  const gapX = 20 + Math.random() * Math.max(20, viewWidth - gapWidth - 40);

  state.obstacles.push({
    y: -24,
    height: 22,
    gapX,
    gapWidth,
    phase,
    scored: false
  });

  if (isEasy) {
    // Basic cyan collectible orbs only
    if (Math.random() < 0.65) {
      state.orbs.push({
        x: gapX + gapWidth / 2,
        y: -40,
        radius: 10,
        phase: 0
      });
    }
    return;
  }

  // Complex rhythm pattern in Level 3: syncopated double-barrier
  if (state.levelNumber === 3 && Math.random() < 0.45) {
    const altGapX = Math.max(20, Math.min(viewWidth - gapWidth - 20, viewWidth - gapX - gapWidth));
    state.obstacles.push({
      y: -90,
      height: 20,
      gapX: altGapX,
      gapWidth,
      phase: phase === 0 ? 1 : 0,
      scored: false
    });
  }

  // Occasionally spawn a falling rotating block or collectible orb
  if (Math.random() < 0.55) {
    state.blocks.push({
      x: 24 + Math.random() * (viewWidth - 72),
      y: -60,
      size: 26,
      vx: (Math.random() < 0.5 ? -1 : 1) * (40 + Math.random() * 60),
      angle: Math.random() * Math.PI * 2,
      rotSpeed: (Math.random() < 0.5 ? -1 : 1) * (2.2 + Math.random() * 2.5),
      phase: Math.random() < 0.5 ? 0 : 1
    });
  }
  if (Math.random() < 0.65) {
    state.orbs.push({
      x: gapX + gapWidth / 2,
      y: -40,
      radius: 10,
      phase: Math.random() < 0.5 ? 0 : 1
    });
  }
}

function startGame() {
  AudioEngine.init();
  resetGame();
  state.running = true;
  state.statusText = "PLAYING";
  updateHud();
  state.lastTime = performance.now();
  overlay.classList.add("hidden");
  requestAnimationFrame(loop);
}

function showView(view) {
  [menuView, instructionsView, levelsView, exitView].forEach((v) => v.classList.add("hidden"));
  view.classList.remove("hidden");
}

function gameOver(reason = "GAME OVER", isVictory = false) {
  state.running = false;
  state.statusText = isVictory ? "VICTORY" : "FAILED";
  if (isVictory && state.levelNumber >= unlockedLevel && state.levelNumber < 4) {
    unlockedLevel = state.levelNumber + 1;
    localStorage.setItem(UNLOCK_KEY, String(unlockedLevel));
    refreshLevelLocks();
  }
  AudioEngine.playGameOver();
  updateHud();
  spawnParticles(state.player.x, state.player.y, isVictory ? "#ffd700" : "#ffffff", 24);
  overlayTitle.textContent = isVictory
    ? `LEVEL ${state.levelNumber} VICTORY!`
    : `LEVEL ${state.levelNumber} FAILED`;
  overlaySubtitle.innerHTML = `${reason}<br />Score: <strong>${state.score}</strong> &bull; Best: <strong>${highScore}</strong>`;
  playBtn.textContent = isVictory && state.levelNumber < 4 ? "NEXT LEVEL" : "RESTART LEVEL";
  playBtn.dataset.nextLevel = isVictory && state.levelNumber < 4 ? "true" : "false";
  showView(menuView);
  overlay.classList.remove("hidden");
}

function togglePause() {
  if (!state.running) return;
  state.paused = !state.paused;
  state.statusText = state.paused ? "PAUSED" : "PLAYING";
  updateHud();
  if (state.paused) {
    overlayTitle.textContent = "PAUSED";
    overlaySubtitle.textContent = "Press P to resume or choose an option.";
    playBtn.textContent = "RESUME";
    showView(menuView);
    overlay.classList.remove("hidden");
  } else if (state.levelNumber === 2) {
    // Medium purple-themed level: 3 moving platforms & 2 moving spikes
    state.spikes = [
      { x: viewWidth * 0.3, y: viewHeight - 72, width: 32, height: 18, vx: 85, phase: 1 },
      { x: viewWidth * 0.65, y: viewHeight - 72, width: 32, height: 18, vx: -95, phase: 0 }
    ];
    state.platforms = [
      { x: viewWidth * 0.15, y: viewHeight - 165, baseY: viewHeight - 165, width: 100, height: 12, vx: 95, shiftAmp: 14, shiftSpeed: 2.2, phase: 0 },
      { x: viewWidth * 0.55, y: viewHeight - 245, baseY: viewHeight - 245, width: 92, height: 12, vx: -110, shiftAmp: 18, shiftSpeed: 2.6, phase: 1 },
      { x: viewWidth * 0.35, y: viewHeight - 325, baseY: viewHeight - 325, width: 88, height: 12, vx: 125, shiftAmp: 16, shiftSpeed: 3.0, phase: 0 }
    ];
    state.jumpPads = [
      { x: viewWidth * 0.16, y: viewHeight - 62, width: 44, height: 10, phase: 0 },
      { x: viewWidth * 0.8, y: viewHeight - 62, width: 44, height: 10, phase: 1 }
    ];
  } else {
    overlay.classList.add("hidden");
    state.lastTime = performance.now();
    requestAnimationFrame(loop);
  }
}

function circleIntersectsRect(cx, cy, r, rx, ry, rw, rh) {
  const closestX = Math.max(rx, Math.min(cx, rx + rw));
  const closestY = Math.max(ry, Math.min(cy, ry + rh));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy < r * r;
}

function update(dt) {
  state.timeLeft -= dt;
  if (state.timeLeft <= 0) {
    state.timeLeft = 0;
    updateHud();
    gameOver("You survived the tempo!", true);
    return;
  }
  timerEl.textContent = `${Math.ceil(state.timeLeft)}s`;

  state.beatTime += dt * state.tempo * 2.2;
  AudioEngine.updateMusic();
  if (state.levelNumber === 1 && state.tutorialStep > 0 && state.tutorialStep < 3) {
    state.tutorialTimer += dt;
    if (state.tutorialTimer > 3.5) {
      state.tutorialStep += 1;
      state.tutorialTimer = 0;
    }
  }
  const p = state.player;
  p.animTime += dt * state.tempo;

  const effectiveSpeed = p.speed * (state.tempo / state.baseTempo);
  let inputDir = 0;
  if (state.keys.left) {
    inputDir = -1;
    state.mouseTargetX = null;
  } else if (state.keys.right) {
    inputDir = 1;
    state.mouseTargetX = null;
  } else if (state.mouseTargetX !== null) {
    const dx = state.mouseTargetX - p.x;
    if (Math.abs(dx) > 6) inputDir = Math.sign(dx);
  }

  if (inputDir !== 0) {
    p.vx += inputDir * p.accel * state.tempo * dt;
    p.vx = Math.max(-effectiveSpeed, Math.min(effectiveSpeed, p.vx));
    p.facing = inputDir;
  } else if (state.levelNumber === 2) {
    // Medium purple-themed level: 3 moving platforms & 2 moving spikes
    state.spikes = [
      { x: viewWidth * 0.3, y: viewHeight - 72, width: 32, height: 18, vx: 85, phase: 1 },
      { x: viewWidth * 0.65, y: viewHeight - 72, width: 32, height: 18, vx: -95, phase: 0 }
    ];
    state.platforms = [
      { x: viewWidth * 0.15, y: viewHeight - 165, baseY: viewHeight - 165, width: 100, height: 12, vx: 95, shiftAmp: 14, shiftSpeed: 2.2, phase: 0 },
      { x: viewWidth * 0.55, y: viewHeight - 245, baseY: viewHeight - 245, width: 92, height: 12, vx: -110, shiftAmp: 18, shiftSpeed: 2.6, phase: 1 },
      { x: viewWidth * 0.35, y: viewHeight - 325, baseY: viewHeight - 325, width: 88, height: 12, vx: 125, shiftAmp: 16, shiftSpeed: 3.0, phase: 0 }
    ];
    state.jumpPads = [
      { x: viewWidth * 0.16, y: viewHeight - 62, width: 44, height: 10, phase: 0 },
      { x: viewWidth * 0.8, y: viewHeight - 62, width: 44, height: 10, phase: 1 }
    ];
  } else {
    const drop = p.friction * state.tempo * dt;
    if (Math.abs(p.vx) <= drop) p.vx = 0;
    else p.vx -= Math.sign(p.vx) * drop;
  }

  const moving = Math.abs(p.vx) > 15;
  p.x += p.vx * dt;
  p.x = Math.max(p.radius + 8, Math.min(viewWidth - p.radius - 8, p.x));
  if (p.landSquash > 0) p.landSquash = Math.max(0, p.landSquash - dt * 6);

  // Swept vertical movement + moving platform landing
  const prevBottom = p.y + p.radius;
  const groundY = viewHeight - 72;

  if (!p.onGround || p.vy < 0) {
    p.vy = Math.min(p.maxFallSpeed, p.vy + p.gravity * state.tempo * dt);
    p.y += p.vy * state.tempo * dt;
  }

  let onPlatform = false;
  for (const plat of state.platforms) {
    plat.x += plat.vx * state.tempo * dt;
    if (plat.shiftAmp) {
      plat.y = plat.baseY + Math.sin(state.beatTime * plat.shiftSpeed) * plat.shiftAmp;
    }
    if (plat.x <= 12 || plat.x + plat.width >= viewWidth - 12) {
      plat.vx *= -1;
      plat.x = Math.max(12, Math.min(viewWidth - plat.width - 12, plat.x));
    }

    const currBottom = p.y + p.radius;
    const horizOverlap =
      p.x + p.radius * 0.7 > plat.x && p.x - p.radius * 0.7 < plat.x + plat.width;
    const crossedTop = prevBottom <= plat.y + 6 && currBottom >= plat.y;

    if (p.vy >= 0 && horizOverlap && crossedTop) {
      if (!p.onGround && p.vy > 80) {
        p.landSquash = 1;
        state.score += 1;
        AudioEngine.playLand();
        updateHud();
        spawnParticles(p.x, plat.y, "#ffffff", 6);
      }
      p.y = plat.y - p.radius;
      p.vy = 0;
      p.onGround = true;
      onPlatform = true;
      p.x += plat.vx * state.tempo * dt;
      break;
    }
  }

  if (!onPlatform) {
    if (p.y >= groundY) {
      if (!p.onGround && p.vy > 80) {
        p.landSquash = 1;
        state.score += 1;
        AudioEngine.playLand();
        updateHud();
        spawnParticles(p.x, groundY + p.radius, "#ffffff", 6);
      }
      p.y = groundY;
      p.vy = 0;
      p.onGround = true;
    } else if (p.y < groundY) {
      p.onGround = false;
    }
  }

  // Jump pads (circle-vs-rect)
  for (const pad of state.jumpPads) {
    if (circleIntersectsRect(p.x, p.y, p.radius, pad.x, pad.y, pad.width, pad.height)) {
      p.vy = p.jumpForce * 1.35;
      p.onGround = false;
      AudioEngine.playPad();
      spawnParticles(pad.x + pad.width / 2, pad.y, PHASES[pad.phase].color, 14);
    }
  }

  // Determine animation state (idle, running, jumping, falling)
  if (!p.onGround) {
    p.animState = p.vy < 0 ? "jumping" : "falling";
  } else if (moving) {
    p.animState = "running";
  } else if (state.levelNumber === 2) {
    // Medium purple-themed level: 3 moving platforms & 2 moving spikes
    state.spikes = [
      { x: viewWidth * 0.3, y: viewHeight - 72, width: 32, height: 18, vx: 85, phase: 1 },
      { x: viewWidth * 0.65, y: viewHeight - 72, width: 32, height: 18, vx: -95, phase: 0 }
    ];
    state.platforms = [
      { x: viewWidth * 0.15, y: viewHeight - 165, baseY: viewHeight - 165, width: 100, height: 12, vx: 95, shiftAmp: 14, shiftSpeed: 2.2, phase: 0 },
      { x: viewWidth * 0.55, y: viewHeight - 245, baseY: viewHeight - 245, width: 92, height: 12, vx: -110, shiftAmp: 18, shiftSpeed: 2.6, phase: 1 },
      { x: viewWidth * 0.35, y: viewHeight - 325, baseY: viewHeight - 325, width: 88, height: 12, vx: 125, shiftAmp: 16, shiftSpeed: 3.0, phase: 0 }
    ];
    state.jumpPads = [
      { x: viewWidth * 0.16, y: viewHeight - 62, width: 44, height: 10, phase: 0 },
      { x: viewWidth * 0.8, y: viewHeight - 62, width: 44, height: 10, phase: 1 }
    ];
  } else {
    p.animState = "idle";
  }

  // Smoothly interpolate squash/stretch and tilt
  let targetScaleX = 1;
  let targetScaleY = 1;
  let targetTilt = 0;

  if (p.landSquash > 0) {
    targetScaleX = 1 + p.landSquash * 0.28;
    targetScaleY = 1 - p.landSquash * 0.24;
  } else if (p.animState === "jumping") {
    targetScaleX = 0.86;
    targetScaleY = 1.2;
  } else if (p.animState === "falling") {
    targetScaleX = 0.92;
    targetScaleY = 1.1;
    targetTilt = (p.vx / effectiveSpeed) * 0.12;
  } else if (p.animState === "running") {
    targetTilt = (p.vx / effectiveSpeed) * 0.16;
  }

  const lerp = Math.min(1, dt * 16);
  p.scaleX += (targetScaleX - p.scaleX) * lerp;
  p.scaleY += (targetScaleY - p.scaleY) * lerp;
  p.tilt += (targetTilt - p.tilt) * lerp;

  // Level 3 & 4: frequent automatic tempo changes
  if (state.levelNumber >= 3) {
    state.tempoShiftTimer += dt;
    const shiftEvery = state.levelNumber === 4 ? 3.8 : 5;
    if (state.tempoShiftTimer >= shiftEvery) {
      state.tempoShiftTimer = 0;
      const tempos = state.levelNumber === 4 ? [1.5, 1.8, 2.1] : [1.2, 1.5, 1.85];
      state.baseTempo = tempos[Math.floor(Math.random() * tempos.length)];
      spawnParticles(p.x, p.y, state.levelNumber === 4 ? "#ffd700" : "#ff3b5c", 10);
    }
  }

  state.tempo = state.baseTempo + Math.min(2.5, state.score * 0.04);
  const baseFall = state.levelNumber === 4 ? 260 : state.levelNumber === 3 ? 235 : 190;
  const fallSpeed = baseFall * state.tempo;
  const spawnInterval = Math.max(0.55, 1.35 - (state.tempo - 1) * 0.25);

  state.spawnTimer += dt;
  if (state.spawnTimer >= spawnInterval) {
    state.spawnTimer = 0;
    spawnObstacle();
  }

  for (let i = state.obstacles.length - 1; i >= 0; i--) {
    const obs = state.obstacles[i];
    obs.y += fallSpeed * dt;

    // Accurate circle-vs-rect collision with left & right barrier segments
    const hitLeft = obs.gapX > 0 && circleIntersectsRect(p.x, p.y, p.radius, 0, obs.y, obs.gapX, obs.height);
    const rightStart = obs.gapX + obs.gapWidth;
    const hitRight =
      rightStart < viewWidth &&
      circleIntersectsRect(p.x, p.y, p.radius, rightStart, obs.y, viewWidth - rightStart, obs.height);

    if ((hitLeft || hitRight) && p.phase !== obs.phase) {
      gameOver();
      return;
    }

    if (!obs.scored && obs.y > p.y + p.radius) {
      obs.scored = true;
      const matchedPhase = p.phase === obs.phase;
      state.score += matchedPhase ? 2 : 1;
      if (matchedPhase) {
        spawnParticles(p.x, p.y, PHASES[p.phase].color, 10);
      }
      updateHud();
    }

    if (obs.y > viewHeight + 40) {
      state.obstacles.splice(i, 1);
    }
  }

  // Rotating hazards (Level 3)
  for (const rot of state.rotators) {
    rot.angle += rot.rotSpeed * state.tempo * dt;
    const dist = Math.hypot(p.x - rot.x, p.y - rot.y);
    if (dist < p.radius + rot.radius * 0.75 && p.phase !== rot.phase) {
      gameOver();
      return;
    }
  }

  // Rotating hazards
  for (const rot of state.rotators) {
    const phaseInfo = PHASES[rot.phase];
    ctx.save();
    ctx.translate(rot.x, rot.y);
    ctx.rotate(rot.angle);
    ctx.strokeStyle = phaseInfo.color;
    ctx.lineWidth = 5;
    ctx.shadowColor = phaseInfo.glow;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.moveTo(-rot.radius, 0);
    ctx.lineTo(rot.radius, 0);
    ctx.moveTo(0, -rot.radius);
    ctx.lineTo(0, rot.radius);
    ctx.stroke();
    ctx.restore();
  }

  // Moving spikes (respond to tempo)
  for (const spk of state.spikes) {
    spk.x += spk.vx * state.tempo * dt;
    if (spk.x <= 12 || spk.x + spk.width >= viewWidth - 12) {
      spk.vx *= -1;
      spk.x = Math.max(12, Math.min(viewWidth - spk.width - 12, spk.x));
    }
    if (
      circleIntersectsRect(p.x, p.y, p.radius * 0.85, spk.x, spk.y - spk.height, spk.width, spk.height) &&
      p.phase !== spk.phase
    ) {
      gameOver();
      return;
    }
  }

  // Falling rotating blocks
  for (let i = state.blocks.length - 1; i >= 0; i--) {
    const blk = state.blocks[i];
    blk.y += fallSpeed * 1.15 * dt;
    blk.x += blk.vx * state.tempo * dt;
    blk.angle += blk.rotSpeed * state.tempo * dt;
    if (blk.x <= 8 || blk.x + blk.size >= viewWidth - 8) blk.vx *= -1;

    const hit = circleIntersectsRect(p.x, p.y, p.radius, blk.x, blk.y, blk.size, blk.size);

    if (hit && p.phase !== blk.phase) {
      gameOver();
      return;
    }
    if (!blk.scored && blk.y > p.y + p.radius) {
      blk.scored = true;
      state.score += p.phase === blk.phase ? 2 : 1;
      updateHud();
    }
    if (blk.y > viewHeight + 40) state.blocks.splice(i, 1);
  }

  // Collectible tempo orbs
  for (let i = state.orbs.length - 1; i >= 0; i--) {
    const orb = state.orbs[i];
    orb.y += fallSpeed * 0.9 * dt;
    const dist = Math.hypot(p.x - orb.x, p.y - orb.y);
    if (dist < p.radius + orb.radius) {
      state.score += 3;
      AudioEngine.playScore();
      updateHud();
      spawnParticles(orb.x, orb.y, PHASES[orb.phase].color, 16);
      state.orbs.splice(i, 1);
      continue;
    }
    if (orb.y > viewHeight + 30) state.orbs.splice(i, 1);
  }

  for (let i = state.particles.length - 1; i >= 0; i--) {
    const pt = state.particles[i];
    pt.x += pt.vx * dt * state.tempo;
    pt.y += pt.vy * dt * state.tempo;
    pt.life -= dt * state.tempo;
    if (pt.life <= 0) state.particles.splice(i, 1);
  }
}

function drawBackground() {
  // Deep futuristic gradient
  const grad = ctx.createLinearGradient(0, 0, 0, viewHeight);
  grad.addColorStop(0, "#070913");
  grad.addColorStop(0.5, "#0d1226");
  grad.addColorStop(1, "#090b18");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, viewWidth, viewHeight);

  const beatPulse = 0.5 + 0.5 * Math.sin(state.beatTime * Math.PI * 2);
  const scrollY = (state.beatTime * 36) % 48;

  // Geometric diamond/grid lattice
  ctx.save();
  const isPurpleTheme = state.levelNumber === 2;
  const isRedTheme = state.levelNumber === 3;
  const isGoldTheme = state.levelNumber === 4;
  ctx.strokeStyle = isGoldTheme
    ? `rgba(255, 215, 0, ${0.09 + beatPulse * 0.08})`
    : isRedTheme
      ? `rgba(255, 59, 92, ${0.09 + beatPulse * 0.07})`
      : isPurpleTheme
        ? `rgba(184, 77, 255, ${0.08 + beatPulse * 0.06})`
        : `rgba(0, 229, 255, ${0.06 + beatPulse * 0.05})`;
  ctx.lineWidth = 1;
  const step = 48;
  for (let x = -step; x < viewWidth + step; x += step) {
    for (let y = -step + scrollY; y < viewHeight + step; y += step) {
      ctx.beginPath();
      ctx.moveTo(x, y - 14);
      ctx.lineTo(x + 14, y);
      ctx.lineTo(x, y + 14);
      ctx.lineTo(x - 14, y);
      ctx.closePath();
      ctx.stroke();
    }
  }

  // Beat-synced concentric neon rings
  const cx = viewWidth / 2;
  const cy = viewHeight * 0.42;
  for (let i = 0; i < 3; i++) {
    const phase = (state.beatTime * 0.45 + i / 3) % 1;
    const radius = 30 + phase * Math.min(viewWidth, viewHeight) * 0.55;
    ctx.strokeStyle = i % 2 === 0
      ? `rgba(0, 229, 255, ${(1 - phase) * 0.16})`
      : `rgba(255, 46, 147, ${(1 - phase) * 0.16})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Animated music equalizer bars along the bottom
  const barCount = 24;
  const barWidth = viewWidth / barCount;
  for (let i = 0; i < barCount; i++) {
    const wave = Math.abs(Math.sin(state.beatTime * 3.2 + i * 0.45));
    const barHeight = 10 + wave * (34 + beatPulse * 24);
    ctx.fillStyle = i % 2 === 0
      ? "rgba(0, 229, 255, 0.18)"
      : "rgba(255, 46, 147, 0.18)";
    ctx.fillRect(i * barWidth + 2, viewHeight - barHeight, barWidth - 4, barHeight);
  }
  ctx.restore();
}

function draw() {
  ctx.clearRect(0, 0, viewWidth, viewHeight);
  drawBackground();

  // Obstacles
  for (const obs of state.obstacles) {
    const phaseInfo = PHASES[obs.phase];
    ctx.fillStyle = phaseInfo.color;
    ctx.shadowColor = phaseInfo.glow;
    ctx.shadowBlur = 12;

    // Left bar
    if (obs.gapX > 0) {
      ctx.fillRect(0, obs.y, obs.gapX, obs.height);
    }
    // Right bar
    const rightStart = obs.gapX + obs.gapWidth;
    if (rightStart < viewWidth) {
      ctx.fillRect(rightStart, obs.y, viewWidth - rightStart, obs.height);
    }
  }

function drawPlayer() {
  const p = state.player;
  const pPhase = PHASES[p.phase];

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.tilt);
  ctx.scale(p.scaleX, p.scaleY);
  ctx.shadowColor = pPhase.glow;
  ctx.shadowBlur = 18;

  if (p.animState === "idle") {
    // Gentle breathing bob + rotating outer diamond
    const bob = Math.sin(p.animTime * 4) * 3;
    ctx.translate(0, bob);

    ctx.strokeStyle = pPhase.color;
    ctx.lineWidth = 2;
    ctx.save();
    ctx.rotate(p.animTime * 1.4);
    ctx.strokeRect(-11, -11, 22, 22);
    ctx.restore();

    // Inner core triangle
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(8, 7);
    ctx.lineTo(-8, 7);
    ctx.closePath();
    ctx.fill();
  } else if (p.animState === "running") {
    // Smooth run bob + animated geometric legs
    const stride = Math.sin(p.animTime * 18);
    const runBob = Math.abs(Math.cos(p.animTime * 18)) * -2.5;
    ctx.translate(0, runBob);

    // Body hexagon/diamond
    ctx.fillStyle = pPhase.color;
    ctx.beginPath();
    ctx.moveTo(0, -16);
    ctx.lineTo(13, -2);
    ctx.lineTo(9, 10);
    ctx.lineTo(-9, 10);
    ctx.lineTo(-13, -2);
    ctx.closePath();
    ctx.fill();

    // Visor
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(p.facing > 0 ? 1 : -9, -7, 8, 4);

    // Animated geometric legs
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-4, 10);
    ctx.lineTo(-4 + stride * 9, 19);
    ctx.moveTo(4, 10);
    ctx.lineTo(4 - stride * 9, 19);
    ctx.stroke();
  } else if (p.animState === "jumping") {
    // Jumping: upward diamond + thruster flame
    ctx.fillStyle = pPhase.color;
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(14, 0);
    ctx.lineTo(0, 14);
    ctx.lineTo(-14, 0);
    ctx.closePath();
    ctx.fill();

    const flicker = 6 + Math.abs(Math.sin(p.animTime * 30)) * 8;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(-5, 14);
    ctx.lineTo(5, 14);
    ctx.lineTo(0, 14 + flicker);
    ctx.closePath();
    ctx.fill();
  } else if (state.levelNumber === 2) {
    // Medium purple-themed level: 3 moving platforms & 2 moving spikes
    state.spikes = [
      { x: viewWidth * 0.3, y: viewHeight - 72, width: 32, height: 18, vx: 85, phase: 1 },
      { x: viewWidth * 0.65, y: viewHeight - 72, width: 32, height: 18, vx: -95, phase: 0 }
    ];
    state.platforms = [
      { x: viewWidth * 0.15, y: viewHeight - 165, baseY: viewHeight - 165, width: 100, height: 12, vx: 95, shiftAmp: 14, shiftSpeed: 2.2, phase: 0 },
      { x: viewWidth * 0.55, y: viewHeight - 245, baseY: viewHeight - 245, width: 92, height: 12, vx: -110, shiftAmp: 18, shiftSpeed: 2.6, phase: 1 },
      { x: viewWidth * 0.35, y: viewHeight - 325, baseY: viewHeight - 325, width: 88, height: 12, vx: 125, shiftAmp: 16, shiftSpeed: 3.0, phase: 0 }
    ];
    state.jumpPads = [
      { x: viewWidth * 0.16, y: viewHeight - 62, width: 44, height: 10, phase: 0 },
      { x: viewWidth * 0.8, y: viewHeight - 62, width: 44, height: 10, phase: 1 }
    ];
  } else {
    // Falling: flared air-brake fins
    ctx.fillStyle = pPhase.color;
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(15, 2);
    ctx.lineTo(7, 14);
    ctx.lineTo(-7, 14);
    ctx.lineTo(-15, 2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(-4, -3, 8, 4);
  }

  ctx.restore();
}

  // Moving platforms
  for (const plat of state.platforms) {
    const phaseInfo = PHASES[plat.phase];
    ctx.fillStyle = phaseInfo.color;
    ctx.shadowColor = phaseInfo.glow;
    ctx.shadowBlur = 12;
    ctx.fillRect(plat.x, plat.y, plat.width, plat.height);
  }

  // Jump pads
  for (const pad of state.jumpPads) {
    const phaseInfo = PHASES[pad.phase];
    ctx.fillStyle = phaseInfo.color;
    ctx.shadowColor = phaseInfo.glow;
    ctx.shadowBlur = 14;
    ctx.fillRect(pad.x, pad.y, pad.width, pad.height);
  }

  // Rotating hazards
  for (const rot of state.rotators) {
    const phaseInfo = PHASES[rot.phase];
    ctx.save();
    ctx.translate(rot.x, rot.y);
    ctx.rotate(rot.angle);
    ctx.strokeStyle = phaseInfo.color;
    ctx.lineWidth = 5;
    ctx.shadowColor = phaseInfo.glow;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.moveTo(-rot.radius, 0);
    ctx.lineTo(rot.radius, 0);
    ctx.moveTo(0, -rot.radius);
    ctx.lineTo(0, rot.radius);
    ctx.stroke();
    ctx.restore();
  }

  // Moving spikes
  for (const spk of state.spikes) {
    const phaseInfo = PHASES[spk.phase];
    ctx.fillStyle = phaseInfo.color;
    ctx.shadowColor = phaseInfo.glow;
    ctx.shadowBlur = 12;
    const teeth = 3;
    const toothW = spk.width / teeth;
    for (let t = 0; t < teeth; t++) {
      const sx = spk.x + t * toothW;
      ctx.beginPath();
      ctx.moveTo(sx, spk.y);
      ctx.lineTo(sx + toothW / 2, spk.y - spk.height);
      ctx.lineTo(sx + toothW, spk.y);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Falling rotating blocks
  for (const blk of state.blocks) {
    const phaseInfo = PHASES[blk.phase];
    ctx.save();
    ctx.translate(blk.x + blk.size / 2, blk.y + blk.size / 2);
    ctx.rotate(blk.angle);
    ctx.fillStyle = phaseInfo.color;
    ctx.shadowColor = phaseInfo.glow;
    ctx.shadowBlur = 10;
    ctx.fillRect(-blk.size / 2, -blk.size / 2, blk.size, blk.size);
    ctx.restore();
  }

  // Collectible orbs
  for (const orb of state.orbs) {
    const phaseInfo = PHASES[orb.phase];
    ctx.save();
    ctx.translate(orb.x, orb.y);
    ctx.rotate(state.beatTime * 2);
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = phaseInfo.color;
    ctx.lineWidth = 2.5;
    ctx.shadowColor = phaseInfo.glow;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.moveTo(0, -orb.radius);
    ctx.lineTo(orb.radius, 0);
    ctx.lineTo(0, orb.radius);
    ctx.lineTo(-orb.radius, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  drawPlayer();

  // Countdown Rush banner (final 15s = 2x points)
  if (state.running && state.timeLeft <= 15) {
    ctx.save();
    ctx.font = "bold 12px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(255, 46, 147, 0.9)";
    ctx.fillText("FINAL 15s: 2X POINTS!", viewWidth / 2, 18);
    ctx.restore();
  }

  // Level 1 interactive tutorial prompt
  if (state.levelNumber === 1 && state.running && state.tutorialStep < 3) {
    const messages = [
      "PRESS SPACE OR CLICK TO SWITCH PHASE",
      "MATCH BARRIER COLOR TO PASS THROUGH!",
      "PRESS 1 / 2 / 3 TO CHANGE TEMPO"
    ];
    ctx.save();
    ctx.font = "bold 13px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(7, 9, 16, 0.78)";
    ctx.fillRect(viewWidth / 2 - 165, 22, 330, 30);
    ctx.strokeStyle = "#00e5ff";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(viewWidth / 2 - 165, 22, 330, 30);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(messages[state.tutorialStep], viewWidth / 2, 42);
    ctx.restore();
  }

  // Particles
  for (const pt of state.particles) {
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function loop(now) {
  if (!state.running || state.paused) return;
  const dt = Math.min(0.05, (now - state.lastTime) / 1000);
  state.lastTime = now;

  update(dt);
  if (state.running) {
    draw();
    requestAnimationFrame(loop);
  }
}

function jumpPlayer() {
  if (!state.running || state.paused || !state.player.onGround) return;
  state.player.vy = state.player.jumpForce;
  state.player.onGround = false;
  AudioEngine.playJump();
  spawnParticles(state.player.x, state.player.y + 14, PHASES[state.player.phase].color, 8);
}

function setTempoMode(tempo, speed) {
  state.baseTempo = tempo;
  state.player.speed = speed;
  state.tempo = state.baseTempo + Math.min(2.5, state.score * 0.04);
  updateHud();
}

// Input listeners
window.addEventListener("keydown", (e) => {
  if (e.key === "1") setTempoMode(0.7, 240);
  if (e.key === "2") setTempoMode(1.0, 340);
  if (e.key === "3") setTempoMode(1.5, 460);
  if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") state.keys.left = true;
  if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") state.keys.right = true;
  if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
    jumpPlayer();
  }

  if (e.code === "Space") {
    e.preventDefault();
    if (!state.running) startGame();
    else switchPhase();
  }

  if (e.key === "p" || e.key === "P") {
    togglePause();
  }
  if (e.key === "r" || e.key === "R") {
    startGame();
  }
});

window.addEventListener("keyup", (e) => {
  if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") state.keys.left = false;
  if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") state.keys.right = false;
});

canvas.addEventListener("mousemove", (e) => {
  if (!state.running || state.paused) return;
  const rect = canvas.getBoundingClientRect();
  state.mouseTargetX = e.clientX - rect.left;
});

canvas.addEventListener("contextmenu", (e) => e.preventDefault());

canvas.addEventListener("mousedown", (e) => {
  if (!state.running || state.paused) return;
  if (e.button === 0) {
    switchPhase();
  } else if (e.button === 2) {
    jumpPlayer();
  }
});

playBtn.addEventListener("click", () => {
  if (playBtn.dataset.nextLevel === "true") {
    playBtn.dataset.nextLevel = "false";
    const nextCard = document.querySelector(`.level-card[data-level="${state.levelNumber + 1}"]`);
    if (nextCard) nextCard.click();
  }
  if (state.paused) togglePause();
  else startGame();
});

instructionsBtn.addEventListener("click", () => {
  overlayTitle.textContent = "INSTRUCTIONS";
  showView(instructionsView);
});

levelsBtn.addEventListener("click", () => {
  overlayTitle.textContent = "SELECT LEVEL";
  showView(levelsView);
});

exitBtn.addEventListener("click", () => {
  state.running = false;
  state.paused = false;
  overlayTitle.textContent = "GOODBYE";
  showView(exitView);
});

backBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    overlayTitle.textContent = "G0364: TEMPO SWITCH";
    playBtn.textContent = state.paused ? "RESUME" : "PLAY";
    showView(menuView);
  });
});

levelCards.forEach((card) => {
  card.addEventListener("click", () => {
    levelCards.forEach((c) => c.classList.remove("active"));
    card.classList.add("active");
    state.levelNumber = Number(card.dataset.level || 2);
    state.baseTime = Number(card.dataset.time || 60);
    state.timeLeft = state.baseTime;
    setTempoMode(Number(card.dataset.tempo || 1), Number(card.dataset.speed || 340));
  });
});

window.addEventListener("resize", resizeCanvas);
resizeCanvas();
refreshLevelLocks();
