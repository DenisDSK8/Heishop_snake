
// ====== Config (fácil de ajustar) ======
const COLS = 16;   // largura do tabuleiro (células)
const ROWS = 14;   // altura do tabuleiro (células)
const TILE = 48;   // cada célula (px) — combine com o sprite 48×48

// Velocidade (ms por passo) — menor = mais rápido
let STEP_MS_START = 120;
let STEP_DELTA = 8;         // quanto acelera
let SPEEDUP_EVERY = 4;      // acelera a cada X comidas
let STEP_MS_MIN = 50;       // mínimo

const BG = "#145d25";
const SNAKE_COLOR = "#2adf53";
const SNAKE_STROKE = "#0c7a2d";

// ====== Canvas (nítido em retina) ======
const DPR = window.devicePixelRatio || 1;
const canvas = document.getElementById("game");
const cssW = COLS * TILE;
const cssH = ROWS * TILE;
canvas.style.width = cssW + "px";
canvas.style.height = cssH + "px";
canvas.width = Math.floor(cssW * DPR);
canvas.height = Math.floor(cssH * DPR);
const ctx = canvas.getContext("2d");
ctx.scale(DPR, DPR);
ctx.imageSmoothingEnabled = true;

// ====== Sprite HEISHOP (com contorno/sombra) ======
const foodImg = new Image();
foodImg.src = "./heishop_food_48_fx.png";

// ====== Sons (WebAudio, sem arquivos externos) ======
let audioCtx = null;
function ensureAudio() { if (!audioCtx) audioCtx = new (window.AudioContext||window.webkitAudioContext)(); }
function beep({freq=440, type='sine', dur=0.08, vol=0.15}){
  if (!audioCtx) return; const t0 = audioCtx.currentTime; const osc = audioCtx.createOscillator(); const g = audioCtx.createGain();
  osc.type = type; osc.frequency.value = freq; g.gain.value = vol; osc.connect(g).connect(audioCtx.destination); osc.start(t0); osc.stop(t0+dur);
}
function slide({from=600, to=200, dur=0.25, vol=0.18, type='sawtooth'}){
  if (!audioCtx) return; const t0 = audioCtx.currentTime; const o = audioCtx.createOscillator(); const g = audioCtx.createGain();
  o.type = type; o.frequency.setValueAtTime(from, t0); o.frequency.exponentialRampToValueAtTime(to, t0+dur);
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0+dur);
  o.connect(g).connect(audioCtx.destination); o.start(t0); o.stop(t0+dur);
}

// Desbloqueia áudio com primeira interação
window.addEventListener('pointerdown', () => { ensureAudio(); }, {once:true});
window.addEventListener('keydown', () => { ensureAudio(); }, {once:true});

// ====== Leaderboard (localStorage) ======
const LB_KEY = 'snake_heishop_lb';
function loadLB(){ try { return JSON.parse(localStorage.getItem(LB_KEY)||'[]'); } catch { return []; } }
function saveLB(list){ localStorage.setItem(LB_KEY, JSON.stringify(list)); }
function addScore(name, score){
  const lb = loadLB();
  lb.push({name:name||'YOU', score, ts: Date.now()});
  lb.sort((a,b)=> b.score - a.score || a.ts - b.ts);
  saveLB(lb.slice(0, 10));
}
function showOverlay(show){ document.getElementById('overlay').style.display = show? 'flex':'none'; }
function renderLB(){
  const lb = loadLB();
  const el = document.getElementById('lb');
  if (!lb.length){ el.innerHTML = '<p>Nenhuma pontuação ainda.</p>'; return; }
  let rows = lb.map((e,i)=>`<tr><td>${i+1}</td><td>${e.name}</td><td style="text-align:right">${e.score}</td></tr>`).join('');
  el.innerHTML = `<table><thead><tr><th>#</th><th>Nome</th><th style="text-align:right">Score</th></tr></thead><tbody>${rows}</tbody></table>`;
}

// ====== Estado ======
let snake, dir, nextDir, food, score, stepMs, eatenCount, running, lastTime, acc;

function reset() {
  snake = [{ x: Math.floor(COLS/2), y: Math.floor(ROWS/2) }, { x: Math.floor(COLS/2)-1, y: Math.floor(ROWS/2) }];
  dir = { x: 1, y: 0 };
  nextDir = { ...dir };
  score = 0; eatenCount = 0; stepMs = STEP_MS_START; running = true; lastTime = 0; acc = 0;
  placeFood(); draw(true); updateHUD(); hideGameOver();
}

function updateHUD() { document.getElementById('score').textContent = score; }

function randomFreeCell() {
  const used = new Set(snake.map(s => s.x + "," + s.y));
  let x, y; let tries = 0;
  do { x = Math.floor(Math.random()*COLS); y = Math.floor(Math.random()*ROWS); tries++; } while (used.has(x+","+y) && tries < 1000);
  return { x, y };
}

function placeFood() { food = randomFreeCell(); }

function gameOver() {
  running = false; draw(); showSaveScore();
}

function setDirection(nx, ny) { if (nx === -dir.x && ny === -dir.y) return; nextDir = { x: nx, y: ny }; }

// ====== Teclado ======
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'arrowup' || k === 'w') setDirection(0,-1);
  else if (k === 'arrowdown' || k === 's') setDirection(0,1);
  else if (k === 'arrowleft' || k === 'a') setDirection(-1,0);
  else if (k === 'arrowright' || k === 'd') setDirection(1,0);
  else if (k === ' ') running = !running;
  else if (k === 'r') reset();
});

// ====== Toque (swipe) ======
let touchStart = null;
canvas.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; touchStart = { x: t.clientX, y: t.clientY }; }, {passive:true});
canvas.addEventListener('touchend', (e) => {
  if (!touchStart) return; const t = e.changedTouches[0]; const dx = t.clientX - touchStart.x; const dy = t.clientY - touchStart.y; const ax = Math.abs(dx), ay = Math.abs(dy);
  if (Math.max(ax,ay) > 20){ if (ax>ay) setDirection(Math.sign(dx),0); else setDirection(0,Math.sign(dy)); }
  touchStart = null;
});

// ====== Loop ======
function tick() {
  requestAnimationFrame(tick);
  const now = performance.now();
  const dt = lastTime ? now - lastTime : 0; lastTime = now;
  if (!running) return; acc += dt; if (acc < stepMs) return; acc = 0;

  dir = nextDir; const head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };

  // ==== WRAP nas bordas ====
  head.x = (head.x + COLS) % COLS;
  head.y = (head.y + ROWS) % ROWS;

  // Colisão com corpo
  if (snake.some(seg => seg.x === head.x && seg.y === head.y)) { slide({from:600,to:120,dur:0.32}); gameOver(); return; }

  snake.unshift(head);

  // Comer
  if (head.x === food.x && head.y === food.y) {
    score++; eatenCount++; updateHUD(); placeFood(); beep({freq:620, type:'square', dur:0.05, vol:0.2});
    if (eatenCount % SPEEDUP_EVERY === 0 && stepMs > STEP_MS_MIN) stepMs = Math.max(STEP_MS_MIN, stepMs - STEP_DELTA);
  } else { snake.pop(); }

  draw();
}

function draw(clearOnly=false){
  ctx.fillStyle = BG; ctx.fillRect(0,0,cssW,cssH);
  // Grid sutil
  ctx.strokeStyle = 'rgba(0,0,0,0.08)'; ctx.lineWidth = 1;
  for (let x = 0.5; x <= cssW; x += TILE) { ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,cssH); ctx.stroke(); }
  for (let y = 0.5; y <= cssH; y += TILE) { ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(cssW,y); ctx.stroke(); }
  if (clearOnly) return;

  // Comida (logo HEISHOP)
  if (foodImg.complete) ctx.drawImage(foodImg, food.x*TILE, food.y*TILE, TILE, TILE);
  else { ctx.fillStyle = '#fff'; ctx.fillRect(food.x*TILE+8, food.y*TILE+8, TILE-16, TILE-16); }

  // Cobra
  ctx.lineWidth = 2;
  for (let i=0;i<snake.length;i++){
    const s = snake[i]; const x = s.x*TILE, y = s.y*TILE;
    ctx.fillStyle = SNAKE_COLOR; ctx.strokeStyle = SNAKE_STROKE;
    ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x+3,y+3,TILE-6,TILE-6,8); else ctx.rect(x+3,y+3,TILE-6,TILE-6);
    ctx.fill(); ctx.stroke();
    if (i===0){ ctx.fillStyle = '#0b3b16'; const e=Math.max(3,Math.floor(TILE*0.08)); ctx.beginPath(); ctx.arc(x+TILE*0.30,y+TILE*0.35,e,0,Math.PI*2); ctx.fill(); ctx.beginPath(); ctx.arc(x+TILE*0.70,y+TILE*0.35,e,0,Math.PI*2); ctx.fill(); }
  }
}

// ====== Overlay e leaderboard ======
function hideGameOver(){ showOverlay(false); }
function showSaveScore(){
  document.getElementById('ovTitle').textContent = 'Game Over — Pontuação: ' + score;
  document.getElementById('saveRow').style.display = 'flex';
  renderLB(); showOverlay(true); document.getElementById('playerName').focus();
}

document.getElementById('btnSave').addEventListener('click', ()=>{
  const name = (document.getElementById('playerName').value||'').trim().slice(0,20) || 'YOU';
  addScore(name, score); document.getElementById('playerName').value='';
  document.getElementById('saveRow').style.display = 'none'; renderLB();
});

document.getElementById('btnSkip').addEventListener('click', ()=>{
  document.getElementById('saveRow').style.display = 'none'; renderLB();
});

// ====== Start ======
foodImg.decode?.().catch(()=>{}).finally(()=>{ reset(); requestAnimationFrame(tick); });
