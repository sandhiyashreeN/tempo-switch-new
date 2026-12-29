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

const PHASES = [
  { name: "cyan", color: "#00e5ff", glow: "rgba(0, 229, 255, 0.45)" },
  { name: "magenta", color: "#ff2e93", glow: "rgba(255, 46, 147, 0.45)" }
];

const STORAGE_KEY = "tempo_switch_high_score";

let highScore = Number(localStorage.getItem(STORAGE_KEY) || 0);
highScoreEl.textContent = highScore;

const state = {
  running: false,
  paused: false,
  score: 0,
  baseTempo: 1,
  tempo: 1,
  lastTime: 0,
  spawnTimer: 0,
  beatTime: 0,
  keys: { left: false, right: false },
  player: {
    x: viewWidth / 2,
    y: viewHeight - 72,
    radius: 16,
    speed: 340,
    phase: 0
  },
  obstacles: [],
  particles: []
};

function resetGame() {
  state.score = 0;
  state.tempo = state.baseTempo;
  state.spawnTimer = 0;
  state.obstacles = [];
  state.particles = [];
  state.player.x = viewWidth / 2;
  state.player.y = viewHeight - 72;
  state.player.phase = 0;
  state.paused = false;
  updateHud();
}

function updateHud() {
  scoreEl.textContent = state.score;
  tempoEl.textContent = `${state.tempo.toFixed(1)}x`;
  if (state.score > highScore) {
    highScore = state.score;
    highScoreEl.textContent = highScore;
    localStorage.setItem(STORAGE_KEY, String(highScore));
  }
}

function switchPhase() {
  if (!state.running || state.paused) return;
  state.player.phase = state.player.phase === 0 ? 1 : 0;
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
  const phase = Math.random() < 0.5 ? 0 : 1;
  const gapWidth = Math.max(90, Math.min(150, viewWidth * 0.34) - state.tempo * 8);
  const gapX = 20 + Math.random() * Math.max(20, viewWidth - gapWidth - 40);

  state.obstacles.push({
    y: -24,
    height: 22,
    gapX,
    gapWidth,
    phase,
    scored: false
  });
}

function startGame() {
  resetGame();
  state.running = true;
  state.lastTime = performance.now();
  overlay.classList.add("hidden");
  requestAnimationFrame(loop);
}

function showView(view) {
  [menuView, instructionsView, levelsView, exitView].forEach((v) => v.classList.add("hidden"));
  view.classList.remove("hidden");
}

function gameOver() {
  state.running = false;
  spawnParticles(state.player.x, state.player.y, "#ffffff", 24);
  overlayTitle.textContent = "GAME OVER";
  overlaySubtitle.innerHTML = `Final Score: <strong>${state.score}</strong><br />Press <strong>PLAY</strong> or <strong>SPACE</strong> to try again.`;
  playBtn.textContent = "PLAY AGAIN";
  showView(menuView);
  overlay.classList.remove("hidden");
}

function togglePause() {
  if (!state.running) return;
  state.paused = !state.paused;
  if (state.paused) {
    overlayTitle.textContent = "PAUSED";
    overlaySubtitle.textContent = "Press P to resume or choose an option.";
    playBtn.textContent = "RESUME";
    showView(menuView);
    overlay.classList.remove("hidden");
  } else {
    overlay.classList.add("hidden");
    state.lastTime = performance.now();
    requestAnimationFrame(loop);
  }
}

function update(dt) {
  state.beatTime += dt * state.tempo * 2.2;
  const p = state.player;
  if (state.keys.left) p.x -= p.speed * dt;
  if (state.keys.right) p.x += p.speed * dt;
  p.x = Math.max(p.radius + 8, Math.min(viewWidth - p.radius - 8, p.x));

  state.tempo = state.baseTempo + Math.min(2.5, state.score * 0.04);
  const fallSpeed = 190 * state.tempo;
  const spawnInterval = Math.max(0.55, 1.35 - (state.tempo - 1) * 0.25);

  state.spawnTimer += dt;
  if (state.spawnTimer >= spawnInterval) {
    state.spawnTimer = 0;
    spawnObstacle();
  }

  for (let i = state.obstacles.length - 1; i >= 0; i--) {
    const obs = state.obstacles[i];
    obs.y += fallSpeed * dt;

    // Collision check with player
    const withinY = p.y + p.radius > obs.y && p.y - p.radius < obs.y + obs.height;
    if (withinY) {
      const inGap = p.x - p.radius > obs.gapX && p.x + p.radius < obs.gapX + obs.gapWidth;
      if (!inGap && p.phase !== obs.phase) {
        gameOver();
        return;
      }
    }

    if (!obs.scored && obs.y > p.y + p.radius) {
      obs.scored = true;
      state.score += 1;
      updateHud();
    }

    if (obs.y > viewHeight + 40) {
      state.obstacles.splice(i, 1);
    }
  }

  for (let i = state.particles.length - 1; i >= 0; i--) {
    const pt = state.particles[i];
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.life -= dt;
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
  ctx.strokeStyle = `rgba(0, 229, 255, ${0.06 + beatPulse * 0.05})`;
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

  // Player
  const p = state.player;
  const pPhase = PHASES[p.phase];
  ctx.shadowColor = pPhase.glow;
  ctx.shadowBlur = 18;
  ctx.fillStyle = pPhase.color;
  ctx.beginPath();
  ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(p.x, p.y, p.radius * 0.42, 0, Math.PI * 2);
  ctx.fill();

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

// Input listeners
window.addEventListener("keydown", (e) => {
  if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") state.keys.left = true;
  if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") state.keys.right = true;

  if (e.code === "Space") {
    e.preventDefault();
    if (!state.running) startGame();
    else switchPhase();
  }

  if (e.key === "p" || e.key === "P") {
    togglePause();
  }
});

window.addEventListener("keyup", (e) => {
  if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") state.keys.left = false;
  if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") state.keys.right = false;
});

canvas.addEventListener("pointerdown", () => {
  if (state.running && !state.paused) switchPhase();
});

playBtn.addEventListener("click", () => {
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
    state.baseTempo = Number(card.dataset.tempo || 1);
    tempoEl.textContent = `${state.baseTempo.toFixed(1)}x`;
  });
});

window.addEventListener("resize", resizeCanvas);
resizeCanvas();
