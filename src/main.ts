import './style.css';

type Mode = 'menu' | 'playing' | 'paused' | 'over';
type HazardKind = 'spikes' | 'block' | 'gap';
type Hazard = { x: number; width: number; kind: HazardKind; passed: boolean };
type BossPhase = 'warningLow' | 'laserLow' | 'warningHigh' | 'laserHigh' | 'escape';
type Boss = { time: number; phase: BossPhase; phaseTime: number; x: number; cycle: number };
type Projectile = { x: number; y: number; vx: number; vy: number };
type Particle = { x: number; y: number; vx: number; vy: number; life: number; maxLife: number; color: string };
const W = 960, H = 540, FLOOR = 418, SIZE = 39, PX = 190;
const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const ctx = canvas.getContext('2d', { alpha: false })!;
const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const hud = el<HTMLElement>('hud');
const menu = el<HTMLElement>('menu');
const pause = el<HTMLElement>('pause');
const gameover = el<HTMLElement>('gameover');
const scoreLabel = el<HTMLElement>('score');
const highLabel = el<HTMLElement>('highScore');
const scoreOnMenu = el<HTMLElement>('menuRecord');
const scoreAtEnd = el<HTMLElement>('finalScore');
const recordAtEnd = el<HTMLElement>('endRecord');
const newRecord = el<HTMLElement>('newRecord');
const soundButton = el<HTMLButtonElement>('sound');
const speedLabel = el<HTMLElement>('speedValue');
const hint = el<HTMLElement>('hint');

const storedNumber = (key: string): number => {
  try { return Math.max(0, Number(localStorage.getItem(key)) || 0); } catch { return 0; }
};
let highScore = storedNumber('blockbum-high-score');
let audioEnabled = true;
try { audioEnabled = localStorage.getItem('blockbum-sound') !== 'off'; } catch { /* private mode */ }
let audio: AudioContext | null = null;
let musicStep = 0, musicClock = 0;
function tone(freq: number, duration = 0.09, type: OscillatorType = 'square', gain = 0.04): void {
  if (!audioEnabled) return;
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') void audio.resume();
    const oscillator = audio.createOscillator(), volume = audio.createGain();
    oscillator.type = type; oscillator.frequency.setValueAtTime(freq, audio.currentTime);
    volume.gain.setValueAtTime(gain, audio.currentTime);
    volume.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + duration);
    oscillator.connect(volume).connect(audio.destination);
    oscillator.start(); oscillator.stop(audio.currentTime + duration);
  } catch { /* audio unavailable in this browser */ }
}

function instrument(freq: number, duration: number, preset: 'piano' | 'jump' | 'laser' | 'hit' | 'alert'): void {
  if (!audioEnabled) return;
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') void audio.resume();
    const now = audio.currentTime;
    const osc = audio.createOscillator(), env = audio.createGain(), filter = audio.createBiquadFilter();
    osc.type = preset === 'piano' ? 'triangle' : preset === 'laser' ? 'sawtooth' : 'square';
    filter.type = 'lowpass'; filter.frequency.value = preset === 'piano' ? 1750 : 3000;
    const volume = preset === 'laser' ? .035 : preset === 'alert' ? .026 : .048;
    env.gain.setValueAtTime(.0001, now);
    env.gain.exponentialRampToValueAtTime(volume, now + .012);
    env.gain.exponentialRampToValueAtTime(.0001, now + duration);
    osc.frequency.setValueAtTime(Math.max(40, freq), now);
    if (preset === 'jump') osc.frequency.exponentialRampToValueAtTime(freq * 1.8, now + duration);
    if (preset === 'laser') osc.frequency.exponentialRampToValueAtTime(Math.max(45, freq * .38), now + duration);
    if (preset === 'hit') osc.frequency.exponentialRampToValueAtTime(60, now + duration);
    osc.connect(filter).connect(env).connect(audio.destination);
    osc.start(now); osc.stop(now + duration + .02);
  } catch { /* Browser may block or not support audio */ }
}
function chord(notes: number[]): void { notes.forEach((n, i) => instrument(n, .22 + i * .03, 'piano')); }
function soundToggle(): void {
  audioEnabled = !audioEnabled;
  soundButton.textContent = audioEnabled ? '♫ SOM: LIGADO' : '♫ SOM: DESLIGADO';
  try { localStorage.setItem('blockbum-sound', audioEnabled ? 'on' : 'off'); } catch { /* storage unavailable */ }
}
soundButton.textContent = audioEnabled ? '♫ SOM: LIGADO' : '♫ SOM: DESLIGADO';
soundButton.addEventListener('click', soundToggle);

let mode: Mode = 'menu';
let distance = 0, bonus = 0, score = 0, speed = 220, timer = 0, nextSpawn = 890, lastTime = 0;
let y = FLOOR - SIZE, velocityY = 0, onGround = true, rotation = 0, screenShake = 0;
let coyote = 0, jumpBuffer = 0, gamepadJumpHeld = false, gamepadPauseHeld = false;
let hazards: Hazard[] = [], particles: Particle[] = [];
let boss: Boss | null = null, nextBossAt = 23, bossCount = 0, hoverEnergy = 100;
let projectiles: Projectile[] = [], shotClock = 0;
const BOSS_PHASES: { phase: BossPhase; duration: number }[] = [
  { phase: 'warningLow', duration: 2.4 }, { phase: 'laserLow', duration: 3.2 },
  { phase: 'warningHigh', duration: 2.1 }, { phase: 'laserHigh', duration: 2.8 },
  { phase: 'warningLow', duration: 1.8 }, { phase: 'laserLow', duration: 2.9 },
  { phase: 'escape', duration: 1.3 }
];
const held = new Set<string>();
let focusIndex = 0;
const rng = (min: number, max: number): number => min + Math.random() * (max - min);

function buttonsVisible(): HTMLButtonElement[] {
  const parent = mode === 'menu' ? menu : mode === 'paused' ? pause : gameover;
  return Array.from(parent.querySelectorAll<HTMLButtonElement>('button'));
}
function setFocus(index: number): void {
  const buttons = buttonsVisible();
  if (!buttons.length) return;
  focusIndex = (index + buttons.length) % buttons.length;
  buttons.forEach((button, i) => button.classList.toggle('focused', i === focusIndex));
  buttons[focusIndex].focus({ preventScroll: true });
}
function updatePanels(): void {
  menu.classList.toggle('hidden', mode !== 'menu');
  pause.classList.toggle('hidden', mode !== 'paused');
  gameover.classList.toggle('hidden', mode !== 'over');
  hud.classList.toggle('hidden', mode !== 'playing' && mode !== 'paused');
  scoreOnMenu.textContent = String(highScore);
  highLabel.textContent = String(highScore);
  el<HTMLElement>('touchControls').classList.toggle('hidden', mode !== 'playing');
  hint.classList.toggle('hidden', mode !== 'playing' || timer > 5);
  if (mode !== 'playing') setFocus(0);
}
function makeParticles(x: number, py: number, color: string, count: number): void {
  for (let i = 0; i < count; i++) particles.push({
    x, y: py, vx: rng(-180, 180), vy: rng(-210, 40), life: rng(0.25, 0.7), maxLife: 0.7, color
  });
}
function reset(): void {
  distance = 0; bonus = 0; score = 0; speed = 220; timer = 0; nextSpawn = 890;
  y = FLOOR - SIZE; velocityY = 0; rotation = 0; onGround = true; coyote = 0; jumpBuffer = 0;
  gamepadJumpHeld = false; gamepadPauseHeld = false; musicStep = 0;
  hint.classList.remove('hidden');
  hazards = []; particles = []; screenShake = 0; held.clear(); musicClock = 0; boss = null; nextBossAt = 23; bossCount = 0; hoverEnergy = 100; projectiles = []; shotClock = 0;
}
function start(): void {
  reset(); mode = 'playing'; updatePanels(); chord([261.63, 329.63, 392]); 
}
function goMenu(): void { mode = 'menu'; held.clear(); updatePanels(); }
function togglePause(): void {
  if (mode === 'playing') { mode = 'paused'; held.clear(); updatePanels(); }
  else if (mode === 'paused') { mode = 'playing'; held.clear(); updatePanels(); lastTime = performance.now(); }
}
function die(): void {
  if (mode !== 'playing') return;
  mode = 'over'; held.clear(); screenShake = 11;
  makeParticles(PX + SIZE / 2, y + SIZE / 2, '#ffe36e', 35);
  const isRecord = score > highScore;
  if (isRecord) {
    highScore = score;
    try { localStorage.setItem('blockbum-high-score', String(highScore)); } catch { /* storage unavailable */ }
  }
  newRecord.classList.toggle('hidden', !isRecord);
  scoreAtEnd.textContent = String(score);
  recordAtEnd.textContent = String(highScore);
  instrument(180, .44, 'hit');
  updatePanels();
}
function jump(): void {
  if (mode !== 'playing') return;
  jumpBuffer = 0.14;
  tryJump();
}
function tryJump(): void {
  if (jumpBuffer <= 0 || (!onGround && coyote <= 0)) return;
  velocityY = -660; onGround = false; coyote = 0; jumpBuffer = 0;
  hint.classList.add('hidden');
  makeParticles(PX + SIZE * 0.5, FLOOR - 2, '#6df6fa', 7);
  instrument(340, .2, 'jump');
}
function normalizeKey(e: KeyboardEvent): string {
  return e.key === ' ' ? 'Space' : e.key;
}
window.addEventListener('keydown', (event) => {
  const key = normalizeKey(event);
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Enter', 'Escape', 'Backspace'].includes(key)) event.preventDefault();
  if (mode !== 'playing') {
    if (key === 'Escape' || key === 'Backspace' || key.toLowerCase() === 'p') {
      if (mode === 'paused') togglePause();
      else if (mode === 'over') goMenu();
      return;
    }
    if (key === 'ArrowUp' || key === 'ArrowLeft') { if (!event.repeat) setFocus(focusIndex - 1); return; }
    if (key === 'ArrowDown' || key === 'ArrowRight') { if (!event.repeat) setFocus(focusIndex + 1); return; }
    if (key === 'Enter' || key === 'Space') { if (!event.repeat) buttonsVisible()[focusIndex]?.click(); return; }
    return;
  }
  if (key === 'Escape' || key === 'Backspace' || key.toLowerCase() === 'p') { if (!event.repeat) togglePause(); return; }
  held.add(key);
  if ((key === 'ArrowUp' || key === 'Space' || key === 'w') && !event.repeat) jump();
});
window.addEventListener('keyup', e => held.delete(normalizeKey(e)));
window.addEventListener('blur', () => { if (mode === 'playing') togglePause(); });
canvas.addEventListener('pointerdown', () => { if (mode === 'playing') jump(); });
el<HTMLButtonElement>('touchJump').addEventListener('pointerdown', (e) => { e.preventDefault(); held.add('TouchJump'); jump(); });
['pointerup','pointercancel','pointerleave'].forEach(type => el<HTMLButtonElement>('touchJump').addEventListener(type, () => held.delete('TouchJump')));
el<HTMLButtonElement>('touchPause').addEventListener('click', () => { if (mode === 'playing') togglePause(); });
el<HTMLButtonElement>('play').addEventListener('click', start);
el<HTMLButtonElement>('retry').addEventListener('click', start);
el<HTMLButtonElement>('home').addEventListener('click', goMenu);
el<HTMLButtonElement>('resume').addEventListener('click', togglePause);
el<HTMLButtonElement>('pauseHome').addEventListener('click', goMenu);
updatePanels();

function spawn(): void {
  const difficulty = Math.min(1, timer / 110);
  const choice = Math.random();
  let kind: HazardKind = choice < 0.24 ? 'gap' : choice < 0.66 ? 'spikes' : 'block';
  // Avoid punishing the player with immediately successive difficult patterns.
  if (timer < 8 && kind === 'gap') kind = 'spikes';
  const width = kind === 'gap' ? rng(72, 110 + difficulty * 12) :
    kind === 'spikes' ? rng(33, 67 + difficulty * 18) : rng(32, 48);
  hazards.push({ x: nextSpawn, width, kind, passed: false });
  // At least 350px of clear space, with difficulty affecting frequency.
  nextSpawn += width + rng(375 - difficulty * 55, 540 - difficulty * 65);
}

function beginBoss(): void {
  bossCount++;
  boss = { time: 0, phase: 'warningLow', phaseTime: 0, x: W + 90, cycle: 0 };
  // No random obstacles during the encounter. Existing obstacles are cleared to prevent unfair hits.
  hazards = hazards.filter(h => h.x + h.width < distance + PX - 80);
  nextSpawn = distance + W + 800; projectiles = []; shotClock = 0;
  chord([220, 277.18, 329.63]);
}
function updateBoss(dt: number): void {
  if (!boss) return;
  const b = boss;
  b.time += dt; b.phaseTime += dt;
  b.x += (W - 128 - b.x) * Math.min(1, dt * 3);
  const active = b.phase === 'laserLow' || b.phase === 'laserHigh';
  const low = b.phase === 'laserLow';
  const upper = b.phase === 'laserHigh';
  // Holding UP levitates the character while the lower laser is active.
  const lifting = held.has('ArrowUp') || held.has('Space') || held.has('w') || held.has('GamepadJump') || held.has('TouchJump');
  if (lifting && hoverEnergy > 0 && !onGround) {
    velocityY = Math.min(velocityY, -205);
    hoverEnergy = Math.max(0, hoverEnergy - 24 * dt);
  } else if (onGround) hoverEnergy = Math.min(100, hoverEnergy + 65 * dt);
  else hoverEnergy = Math.min(100, hoverEnergy + 12 * dt);
  // The creature throws a slow glowing orb during warning phases, not during the laser itself.
  if (b.phase === 'warningHigh' || b.phase === 'warningLow') {
    shotClock += dt;
    if (shotClock >= 1.55 && b.phaseTime < BOSS_PHASES[b.cycle].duration - .38) {
      shotClock = 0;
      const startY = b.phase === 'warningHigh' ? 220 : FLOOR - 115;
      const dx = PX - b.x;
      const dy = (y + SIZE / 2) - startY;
      const length = Math.max(1, Math.hypot(dx, dy));
      projectiles.push({ x: b.x, y: startY, vx: dx / length * 255, vy: dy / length * 255 });
      instrument(530, .16, 'laser');
    }
  }
  for (const shot of projectiles) {
    shot.x += shot.vx * dt; shot.y += shot.vy * dt;
    if (Math.abs(shot.x - (PX + SIZE / 2)) < SIZE * .38 + 8 &&
        Math.abs(shot.y - (y + SIZE / 2)) < SIZE * .38 + 8) {
      die(); return;
    }
  }
  projectiles = projectiles.filter(p => p.x > -30 && p.x < W + 60 && p.y > -30 && p.y < H + 60);
  if (active) {
    // Beam spans the arena; upper beam is deliberately above the standing character.
    const beamTop = low ? FLOOR - 43 : 246;
    const beamBottom = low ? FLOOR - 20 : 269;
    if (y + SIZE - 7 > beamTop && y + 7 < beamBottom) {
      die(); return;
    }
  }
  if (b.phaseTime >= BOSS_PHASES[b.cycle].duration) {
    b.phaseTime = 0; b.cycle++;
    if (b.cycle >= BOSS_PHASES.length) {
      boss = null; projectiles = []; bonus += 500; nextBossAt = timer + 50;
      nextSpawn = distance + W + 340;
      makeParticles(W - 140, 225, '#ffdd6b', 45);
      chord([523.25, 659.25, 783.99]); return;
    }
    b.phase = BOSS_PHASES[b.cycle].phase;
    if (b.phase === 'laserLow' || b.phase === 'laserHigh') instrument(760, .46, 'laser');
    else if (b.phase !== 'escape') instrument(680, .16, 'alert');
  }
  if (b.phase.startsWith('warning') && Math.floor(b.phaseTime * 3) !== Math.floor((b.phaseTime - dt) * 3))
    instrument(660, .08, 'alert');
}
function inGap(x: number): boolean {
  return hazards.some(h => h.kind === 'gap' && x > h.x + 4 && x < h.x + h.width - 4);
}
function pollGamepad(): void {
  if (!navigator.getGamepads) return;
  const pad = Array.from(navigator.getGamepads()).find((p): p is Gamepad => p !== null);
  if (!pad) { held.delete('GamepadRight'); held.delete('GamepadLeft'); gamepadJumpHeld = false; gamepadPauseHeld = false; return; }
  const pressed = (n: number): boolean => Boolean(pad.buttons[n]?.pressed);
  const right = pressed(15) || (pad.axes[0] ?? 0) > 0.5;
  const left = pressed(14) || (pad.axes[0] ?? 0) < -0.5;
  right ? held.add('GamepadRight') : held.delete('GamepadRight');
  left ? held.add('GamepadLeft') : held.delete('GamepadLeft');
  const jumpPressed = pressed(0) || pressed(12);
  jumpPressed ? held.add('GamepadJump') : held.delete('GamepadJump');
  const pausePressed = pressed(9);
  if (mode === 'playing' && jumpPressed && !gamepadJumpHeld) jump();
  if (pausePressed && !gamepadPauseHeld) togglePause();
  gamepadJumpHeld = jumpPressed;
  gamepadPauseHeld = pausePressed;
}
function update(dt: number): void {
  screenShake = Math.max(0, screenShake - 30 * dt);
  particles.forEach(p => { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 420 * dt; p.life -= dt; });
  particles = particles.filter(p => p.life > 0);
  if (mode !== 'playing') return;
  timer += dt;
  jumpBuffer = Math.max(0, jumpBuffer - dt);
  coyote = Math.max(0, coyote - dt);
  if (timer > 5) hint.classList.add('hidden');
  const base = Math.min(405, 220 + timer * 1.35);
  const target = held.has('ArrowRight') || held.has('d') || held.has('GamepadRight') ? base * 1.28 :
    held.has('ArrowLeft') || held.has('a') || held.has('GamepadLeft') ? base * 0.65 : base;
  speed += (target - speed) * Math.min(1, dt * 3.5);
  speedLabel.textContent = String(Math.round(speed / 10));
  const previous = distance; distance += speed * dt;
  if (!boss && timer >= nextBossAt) beginBoss();
  if (!boss && nextSpawn < distance + W * 1.5) spawn();
  // Physics. The feet can stand on a ledge if either half is still supported.
  const footWorldX = distance + PX + SIZE * 0.5;
  const supported = !inGap(footWorldX);
  velocityY += 1750 * dt; const previousBottom = y + SIZE;
  y += velocityY * dt;
  if (supported && velocityY >= 0 && previousBottom <= FLOOR + 8 && y + SIZE >= FLOOR) {
    if (!onGround) { tone(240, 0.035, 'triangle', 0.018); makeParticles(PX + SIZE / 2, FLOOR, '#8bdbff', 3); }
    y = FLOOR - SIZE; velocityY = 0; onGround = true; coyote = 0.09;
    rotation = Math.round(rotation / (Math.PI / 2)) * (Math.PI / 2);
  } else {
    if (onGround && supported) coyote = 0.09;
    onGround = false;
    if (!supported && velocityY >= 0) velocityY = Math.max(velocityY, 80);
  }
  tryJump();
  if (boss) updateBoss(dt);
  if (mode !== 'playing') return;
  // Keep the character inside the play field while hovering.
  if (y < 92) { y = 92; velocityY = Math.max(0, velocityY); }
  if (!onGround) rotation += dt * 5.1;
  if (y > H + 100) { die(); return; }
  const playerX = distance + PX;
  for (const hazard of hazards) {
    if (!boss && hazard.kind !== 'gap') {
      const h = hazard.kind === 'block' ? 50 : 28;
      const top = FLOOR - h;
      // Smaller hitboxes than visible art make play on a TV remote more forgiving.
      if (playerX + SIZE - 7 > hazard.x + 4 && playerX + 7 < hazard.x + hazard.width - 4 &&
          y + SIZE - 5 > top + 4 && y + 7 < FLOOR - 3) {
        die(); return;
      }
    }
    if (!hazard.passed && hazard.x + hazard.width < playerX) {
      hazard.passed = true;
      bonus += 35;
      instrument(740, .15, 'piano');
    }
  }
  hazards = hazards.filter(h => h.x + h.width > distance - 100);
  score = Math.floor(distance / 12) + bonus;
  scoreLabel.textContent = String(score);
  if (score > highScore) highLabel.textContent = String(score);
  if (onGround && Math.floor(previous / 35) !== Math.floor(distance / 35)) {
    makeParticles(PX + 6, FLOOR, '#8ae2fc', 1);
  }
  // Original synthesized notes; external Mr. Forge Studio instrument files are not part of this repository.
  musicClock += dt;
  if (musicClock >= 0.22) {
    musicClock -= 0.22;
    const notes = [330, 392, 494, 392, 440, 523, 392, 294];
    if (musicStep % 2 === 0) tone(notes[musicStep % notes.length], 0.1, 'triangle', 0.009);
    musicStep++;
  }
}
function block(x: number, py: number, w: number, h: number, color: string, edge = '#182348'): void {
  ctx.fillStyle = edge; ctx.fillRect(Math.floor(x) + 3, Math.floor(py) + 4, w, h);
  ctx.fillStyle = color; ctx.fillRect(Math.floor(x), Math.floor(py), w, h);
  ctx.fillStyle = 'rgba(255,255,255,.23)'; ctx.fillRect(Math.floor(x) + 3, Math.floor(py) + 3, Math.max(0, w - 6), 4);
}
function draw(): void {
  const t = performance.now() / 1000;
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#10172f'); sky.addColorStop(1, '#22386c');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  ctx.save();
  if (screenShake > 0) ctx.translate(rng(-screenShake, screenShake), rng(-screenShake, screenShake));
  // Parallax skyline and retro grid.
  for (let layer = 0; layer < 2; layer++) {
    const drift = (distance * (0.12 + layer * 0.1)) % 140;
    for (let i = -1; i < 9; i++) {
      const x = i * 140 - drift;
      const height = 60 + ((i * 47 + layer * 89 + 800) % 110);
      ctx.fillStyle = layer === 0 ? '#1b2752' : '#263b6a';
      ctx.fillRect(x, FLOOR - 42 - height, 95 + layer * 16, height);
      ctx.fillStyle = layer === 0 ? '#2a4975' : '#3d5b85';
      for (let py = FLOOR - height - 20; py < FLOOR - 56; py += 19)
        for (let j = 0; j < 3; j++) ctx.fillRect(x + 15 + j * 28, py, 6, 8);
    }
  }
  const offset = mode === 'menu' ? t * 45 : distance;
  ctx.fillStyle = '#1c294f'; ctx.fillRect(0, FLOOR, W, H - FLOOR);
  ctx.fillStyle = '#29466a';
  for (let x = -(offset % 40); x < W; x += 40) ctx.fillRect(x, FLOOR + 21, 2, H - FLOOR);
  for (let yy = FLOOR + 40; yy < H; yy += 40) ctx.fillRect(0, yy, W, 2);
  // Carve each gap out of the floor.
  if (mode === 'playing' || mode === 'paused' || mode === 'over') {
    for (const hazard of hazards) if (hazard.kind === 'gap') {
      const x = hazard.x - distance;
      ctx.fillStyle = '#0b1129'; ctx.fillRect(x, FLOOR, hazard.width, H - FLOOR);
      ctx.fillStyle = '#ff6da9'; ctx.fillRect(x - 5, FLOOR - 4, 5, 10); ctx.fillRect(x + hazard.width, FLOOR - 4, 5, 10);
    }
  }
  ctx.fillStyle = '#49d5db'; ctx.fillRect(0, FLOOR - 3, W, 7);
  for (const hazard of hazards) {
    const x = hazard.x - distance;
    if (x < -150 || x > W + 100) continue;
    if (hazard.kind === 'gap') {
      ctx.fillStyle = '#0b1129'; ctx.fillRect(x, FLOOR - 3, hazard.width, H - FLOOR + 3);
      continue;
    }
    if (hazard.kind === 'block') {
      block(x, FLOOR - 50, hazard.width, 50, '#ff9b6a');
      ctx.fillStyle = '#fff2a5'; ctx.fillRect(x + 11, FLOOR - 38, 7, 8);
    } else {
      const count = Math.max(1, Math.ceil(hazard.width / 24));
      ctx.fillStyle = '#ff6b9c';
      for (let i = 0; i < count; i++) {
        const left = x + i * hazard.width / count;
        const right = x + (i + 1) * hazard.width / count;
        ctx.beginPath(); ctx.moveTo(left, FLOOR); ctx.lineTo((left + right) / 2, FLOOR - 31); ctx.lineTo(right, FLOOR); ctx.closePath(); ctx.fill();
      }
    }
  }

  if (boss) {
    const b = boss;
    const warn = b.phase === 'warningLow' || b.phase === 'warningHigh';
    const low = b.phase === 'warningLow' || b.phase === 'laserLow';
    const laser = b.phase === 'laserLow' || b.phase === 'laserHigh';
    const beamY = low ? FLOOR - 43 : 246;
    // Clear visible warning before every laser: striped lane and a phase label.
    if (warn || laser) {
      ctx.fillStyle = warn ? 'rgba(255,195,65,.24)' : 'rgba(255,45,124,.22)';
      ctx.fillRect(0, beamY, W - 95, 23);
      if (warn) {
        ctx.fillStyle = '#ffdb73';
        for (let xx = (t * -170) % 50; xx < W - 90; xx += 50) ctx.fillRect(xx, beamY + 9, 23, 5);
      } else {
        ctx.shadowColor = '#ff3c8b'; ctx.shadowBlur = 22;
        ctx.fillStyle = '#ff57a8'; ctx.fillRect(0, beamY + 6, W - 96, 11);
        ctx.fillStyle = '#fff2fa'; ctx.fillRect(0, beamY + 10, W - 96, 3);
        ctx.shadowBlur = 0;
      }
    }
    ctx.save();
    ctx.translate(b.x, b.phase === 'laserHigh' || b.phase === 'warningHigh' ? 192 : FLOOR - 132);
    ctx.fillStyle = '#7b3b9a'; ctx.fillRect(-24, -24, 61, 57);
    ctx.fillStyle = '#e777dc'; ctx.fillRect(-18, -18, 48, 44);
    ctx.fillStyle = '#222344'; ctx.fillRect(-6, -3, 10, 10);ctx.fillRect(17, -3, 10, 10);
    ctx.fillStyle = '#ffe9aa';ctx.fillRect(-6, 20, 33, 5);
    ctx.restore();
    for (const shot of projectiles) {
      ctx.save();ctx.shadowColor = '#f7bdff';ctx.shadowBlur = 20;
      ctx.fillStyle = '#fff3c9';ctx.beginPath();ctx.arc(shot.x,shot.y,12,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle = '#e176f8';ctx.lineWidth = 5;ctx.stroke();ctx.restore();
    }
    ctx.fillStyle = '#fff1b5';ctx.font = 'bold 21px sans-serif';ctx.textAlign = 'center';
    ctx.fillText(warn ? (low ? '⚠ LASER NO CHÃO — SEGURE ↑' : '⚠ LASER NO ALTO — FIQUE EMBAIXO') :
      laser ? (low ? 'SEGURE ↑ PARA FLUTUAR!' : 'FIQUE NO CHÃO!') : 'BOSS DERROTADO!', W / 2, 118);
    ctx.fillStyle = '#1c2850';ctx.fillRect(24, H - 48, 180, 15);
    ctx.fillStyle = '#58e9ff';ctx.fillRect(26, H - 46, 176 * hoverEnergy / 100, 11);
    ctx.fillStyle = '#fff';ctx.font = '14px sans-serif';ctx.textAlign = 'left';ctx.fillText('ENERGIA DE VOO', 25, H - 56);
  }
  // Decorative floor cap, excluding gaps.
  for (let x = -(offset % 38); x < W; x += 38) {
    if (mode !== 'menu' && inGap(distance + x + 18)) continue;
    ctx.fillStyle = '#65f0e9'; ctx.fillRect(x + 5, FLOOR + 3, 20, 3);
  }
  if (mode !== 'menu') {
    ctx.save();
    ctx.translate(PX + SIZE / 2, y + SIZE / 2);
    ctx.rotate(rotation);
    ctx.shadowColor = '#71f9ff'; ctx.shadowBlur = 15;
    block(-SIZE / 2, -SIZE / 2, SIZE, SIZE, '#ffde63');
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#1b2752';
    ctx.fillRect(-10, -5, 7, 8); ctx.fillRect(6, -5, 7, 8); ctx.fillRect(-4, 8, 12, 4);
    ctx.restore();
  } else {
    ctx.save();ctx.translate(PX, FLOOR - SIZE - 6 + Math.sin(t * 3) * 6);
    block(0, 0, SIZE, SIZE, '#ffde63');ctx.fillStyle = '#1b2752';ctx.fillRect(8, 10, 6, 7);ctx.fillRect(25, 10, 6, 7);ctx.restore();
  }
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color; ctx.fillRect(p.x, p.y, 5, 5);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
  // Simple tv-safe vignette.
  ctx.fillStyle = 'rgba(4,8,25,.12)';ctx.fillRect(0, 0, W, 13);
}
function frame(now: number): void {
  const dt = Math.min(0.033, Math.max(0, (now - (lastTime || now)) / 1000));
  lastTime = now;
  pollGamepad();
  update(dt);
  draw();
  requestAnimationFrame(frame);
}
function resize(): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
  ctx.imageSmoothingEnabled = false;
}
window.addEventListener('resize', resize);
resize(); requestAnimationFrame(frame);
