// Astraeum Skyriders — a flying-lance arena game using Anh Nguyen's Astraeum art.
// Plain browser JavaScript, no build step. Open index.html to play.
"use strict";

(() => {
  const W = 960, H = 540, TICK = 1000 / 60;
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;

  // ---------- Tuning ----------
  const T = {
    gravity: 0.2, flapPower: 3.9, maxRise: -5.5, maxFall: 6.5,
    airAccel: 0.16, groundAccel: 0.3, maxSpeed: 3.6,
    airDrag: 0.996, groundDrag: 0.82, flapRepeat: 12,
    clashMargin: 6, lives: 3, respawnTicks: 180, shieldTicks: 150,
    crystalLife: 600, killPoints: [500, 750, 1000], crystalPoints: 250,
    crystalAirBonus: 250, waveBonus: 1000,
  };
  const TIERS = [
    { dragon: "dragon-shade", rider: "rider-scorpio", speed: 2.2, flapEvery: 24, aim: 0.5 },
    { dragon: "dragon-frost", rider: "rider-aquarius", speed: 2.8, flapEvery: 17, aim: 0.75 },
    { dragon: "dragon-void", rider: "rider-capricorn", speed: 3.3, flapEvery: 12, aim: 0.95 },
  ];
  const PLAYERS = [
    { name: "Aries", dragon: "dragon-ember", rider: "rider-aries", color: "#ff8a5c",
      keys: { left: ["KeyA"], right: ["KeyD"], flap: ["KeyW", "Space"] }, spawn: [190, 460] },
    { name: "Leo", dragon: "dragon-gold", rider: "rider-leo", color: "#ffd54a",
      keys: { left: ["ArrowLeft"], right: ["ArrowRight"], flap: ["ArrowUp"] }, spawn: [730, 460] },
  ];

  // Ledges: x, y, width. Height is always 18. The floor spans the full width.
  const LEDGES = [
    [0, 500, 960, 40],
    [70, 395, 190], [610, 410, 250], [335, 300, 190],
    [0, 205, 150], [880, 205, 80], [690, 180, 170], [285, 110, 140],
  ].map(([x, y, w, h = 18]) => ({ x, y, w, h }));
  const RUNES = [ // enemy portals sit on these ledges
    { x: 430, y: 300 }, { x: 775, y: 180 }, { x: 165, y: 395 }, { x: 355, y: 110 },
  ];
  const CANDLES = [[85, 395], [240, 395], [625, 410], [840, 410], [350, 300], [505, 300], [20, 205], [700, 180], [300, 110]];

  // ---------- Assets ----------
  const IMG = {};
  const names = ["dragon-ember", "dragon-gold", "dragon-shade", "dragon-frost", "dragon-void",
    "rider-aries", "rider-leo", "rider-scorpio", "rider-capricorn", "rider-aquarius",
    "stone", "stone-top", "amethyst", "sapphire", "candle", "rune"];
  let loaded = 0;
  for (const n of names) {
    const img = new Image();
    img.onload = () => { loaded++; };
    img.src = `assets/${n}.png`;
    IMG[n] = img;
  }

  // ---------- Input ----------
  const down = new Set(), pressed = new Set();
  addEventListener("keydown", e => {
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
    if (!down.has(e.code)) pressed.add(e.code);
    down.add(e.code);
    audio.unlock();
  });
  addEventListener("keyup", e => down.delete(e.code));
  addEventListener("blur", () => down.clear());
  const any = (codes, set = down) => codes.some(c => set.has(c));

  // ---------- Sound ----------
  const audio = {
    ctx: null, muted: false,
    unlock() { if (!this.ctx) try { this.ctx = new AudioContext(); } catch { /* no audio */ } },
    tone(freq, dur, type = "square", vol = 0.05, slide = 0) {
      if (this.muted || !this.ctx) return;
      const t = this.ctx.currentTime, o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.linearRampToValueAtTime(freq + slide, t + dur);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(this.ctx.destination); o.start(t); o.stop(t + dur);
    },
  };
  const sfx = {
    flap: () => audio.tone(140, 0.07, "triangle", 0.04, -40),
    win: () => { audio.tone(520, 0.08); audio.tone(780, 0.12, "square", 0.04); },
    lose: () => audio.tone(300, 0.4, "sawtooth", 0.05, -220),
    bump: () => audio.tone(200, 0.05, "square", 0.04),
    gem: () => audio.tone(990, 0.1, "sine", 0.06, 300),
    wave: () => { audio.tone(440, 0.15, "triangle", 0.06); setTimeout(() => audio.tone(660, 0.25, "triangle", 0.06), 150); },
  };

  // ---------- Game state ----------
  const BOX_W = 40, BOX_H = 46;
  let game;
  const rand = (a, b) => a + Math.random() * (b - a);
  const wrapDx = (from, to) => { let d = to - from; if (d > W / 2) d -= W; if (d < -W / 2) d += W; return d; };

  function newRider(x, y, extra) {
    return { x, y, vx: 0, vy: 0, facing: 1, onGround: false, flapTimer: 0, anim: 0, ...extra };
  }

  function newGame(playerCount) {
    game = {
      mode: "play", tick: 0, wave: 0, banner: 0, paused: false,
      players: PLAYERS.slice(0, playerCount).map((cfg, i) => newRider(cfg.spawn[0], cfg.spawn[1] - BOX_H, {
        cfg, index: i, score: 0, lives: T.lives, dead: false, out: false, respawn: 0, shield: T.shieldTicks,
      })),
      enemies: [], crystals: [], particles: [], popups: [], queue: [], spawnTimer: 0,
    };
    startWave();
  }

  function startWave() {
    game.wave++;
    const n = game.wave;
    const count = Math.min(2 + n, 9);
    game.queue = [];
    for (let i = 0; i < count; i++) {
      const r = Math.random();
      const t3 = n >= 4 ? Math.min(0.12 * (n - 3), 0.4) : 0;
      const t2 = Math.min(0.15 * (n - 1), 0.5);
      game.queue.push(r < t3 ? 2 : r < t3 + t2 ? 1 : 0);
    }
    game.spawnTimer = 90;
    game.banner = 120;
    sfx.wave();
  }

  function spawnEnemy(tier) {
    const alive = game.players.filter(p => !p.dead && !p.out);
    const safe = RUNES.filter(r => alive.every(p => Math.hypot(wrapDx(p.x, r.x), p.y - r.y) > 140));
    const rune = (safe.length ? safe : RUNES)[Math.floor(Math.random() * (safe.length || RUNES.length))];
    const speedUp = Math.min(1 + 0.03 * (game.wave - 1), 1.3);
    game.enemies.push(newRider(rune.x - BOX_W / 2, rune.y - BOX_H, {
      tier, rise: 50, speedUp, facing: Math.random() < 0.5 ? -1 : 1,
      flapTimer: Math.floor(rand(0, TIERS[tier].flapEvery)), wander: rand(-1, 1), wanderTimer: 0,
    }));
  }

  // ---------- Physics ----------
  function flap(r) {
    r.vy = Math.max(T.maxRise, r.vy - T.flapPower);
    r.onGround = false;
    r.anim += 3;
  }

  function move(r, dir, accelScale = 1, maxSpeed = T.maxSpeed) {
    if (dir) {
      r.vx += dir * (r.onGround ? T.groundAccel : T.airAccel) * accelScale;
      r.facing = dir;
    } else {
      r.vx *= r.onGround ? T.groundDrag : T.airDrag;
    }
    r.vx = Math.max(-maxSpeed, Math.min(maxSpeed, r.vx));
    r.vy = Math.min(T.maxFall, r.vy + T.gravity);

    const px = r.x, py = r.y;
    r.x += r.vx; r.y += r.vy;
    if (r.x > W) r.x -= W; if (r.x < -BOX_W) r.x += W;
    if (r.y < 0) { r.y = 0; r.vy = Math.abs(r.vy) * 0.5; }
    r.onGround = false;
    for (const L of LEDGES) {
      for (const shift of [0, -W, W]) { // check wrapped copies near the edges
        const lx = L.x + shift;
        if (r.x + BOX_W <= lx || r.x >= lx + L.w || r.y + BOX_H <= L.y || r.y >= L.y + L.h) continue;
        if (py + BOX_H <= L.y + 0.01) { r.y = L.y - BOX_H; r.vy = 0; r.onGround = true; }
        else if (py >= L.y + L.h - 0.01) { r.y = L.y + L.h; r.vy = Math.abs(r.vy) * 0.3; }
        else { r.x = px; r.vx = -r.vx * 0.6; }
      }
    }
    if (r.y > H) { r.y = H - BOX_H - 40; r.vy = 0; } // safety net
    r.anim += r.onGround ? (dir ? 0.25 : 0) : 0.2;
  }

  function overlap(a, b) {
    const dx = Math.abs(wrapDx(a.x, b.x));
    return dx < BOX_W - 6 && Math.abs(a.y - b.y) < BOX_H - 8;
  }

  function bounceApart(a, b) {
    const dir = Math.sign(wrapDx(a.x, b.x)) || 1;
    a.vx = -dir * 3; b.vx = dir * 3;
    a.x -= dir * 3; b.x += dir * 3;
    a.vy = Math.min(a.vy, -1); b.vy = Math.min(b.vy, -1);
    sfx.bump();
  }

  // ---------- Update ----------
  function updatePlayer(p) {
    if (p.out) return;
    if (p.dead) {
      if (--p.respawn <= 0) {
        if (p.lives <= 0) { p.out = true; return; }
        Object.assign(p, newRider(p.cfg.spawn[0], p.cfg.spawn[1] - BOX_H, {}), { dead: false, shield: T.shieldTicks });
      }
      return;
    }
    const k = p.cfg.keys;
    const dir = (any(k.right) ? 1 : 0) - (any(k.left) ? 1 : 0);
    if (any(k.flap, pressed)) { flap(p); p.flapTimer = T.flapRepeat; sfx.flap(); }
    else if (any(k.flap) && --p.flapTimer <= 0) { flap(p); p.flapTimer = T.flapRepeat; sfx.flap(); }
    if (p.shield > 0 && (dir || any(k.flap))) p.shield = Math.min(p.shield, 60);
    if (p.shield > 0) p.shield--;
    move(p, dir);
  }

  function updateEnemy(e) {
    if (e.rise > 0) { e.rise--; return; }
    const tier = TIERS[e.tier];
    const targets = game.players.filter(p => !p.dead && !p.out);
    let target = null, best = Infinity;
    for (const p of targets) {
      const d = Math.hypot(wrapDx(e.x, p.x), p.y - e.y);
      if (d < best) { best = d; target = p; }
    }
    let dir;
    if (target && Math.random() < tier.aim) {
      dir = Math.sign(wrapDx(e.x, target.x)) || e.facing;
    } else {
      if (--e.wanderTimer <= 0) { e.wander = Math.random() < 0.5 ? -1 : 1; e.wanderTimer = rand(60, 160); }
      dir = e.wander;
    }
    const wantY = target ? target.y - 30 : 200;
    if (--e.flapTimer <= 0) {
      if (e.y > wantY || e.onGround || e.vy > 3) flap(e);
      e.flapTimer = tier.flapEvery + Math.floor(rand(-4, 5));
    }
    move(e, dir, e.speedUp, tier.speed * e.speedUp);
  }

  function killEnemy(e, p) {
    game.enemies.splice(game.enemies.indexOf(e), 1);
    const pts = T.killPoints[e.tier];
    p.score += pts;
    popup(e.x + BOX_W / 2, e.y, `+${pts}`, p.cfg.color);
    burst(e.x + BOX_W / 2, e.y + BOX_H / 2, ["#b58cff", "#7fd3ff", "#6a4a7a"][e.tier], 18);
    game.crystals.push({ x: e.x + BOX_W / 2 - 10, y: e.y + 10, vy: -2, vx: e.vx * 0.5, life: T.crystalLife,
      kind: e.tier === 2 ? "sapphire" : "amethyst", landed: false, wait: 40 });
    sfx.win();
  }

  function killPlayer(p) {
    p.dead = true; p.lives--; p.respawn = T.respawnTicks;
    burst(p.x + BOX_W / 2, p.y + BOX_H / 2, p.cfg.color, 24);
    popup(p.x + BOX_W / 2, p.y, p.lives > 0 ? `${p.lives} left` : "out!", "#ff6b6b");
    sfx.lose();
  }

  function updateCrystals() {
    for (const c of game.crystals) {
      c.life--;
      if (!c.landed) {
        c.vy = Math.min(T.maxFall, c.vy + T.gravity); c.y += c.vy; c.x += c.vx; c.vx *= 0.98;
        if (c.x > W) c.x -= W; if (c.x < -20) c.x += W;
        for (const L of LEDGES) {
          if (c.vy > 0 && c.x + 16 > L.x && c.x < L.x + L.w && c.y + 26 >= L.y && c.y + 26 - c.vy <= L.y + 1) {
            c.y = L.y - 26; c.landed = true;
          }
        }
      }
      if (c.wait > 0) { c.wait--; continue; } // can't be grabbed the instant it drops
      for (const p of game.players) {
        if (p.dead || p.out) continue;
        if (Math.abs(wrapDx(p.x + BOX_W / 2, c.x + 10)) < 28 && Math.abs(p.y + BOX_H / 2 - (c.y + 13)) < 32) {
          const pts = T.crystalPoints + (c.landed ? 0 : T.crystalAirBonus);
          p.score += pts; c.life = 0;
          popup(c.x + 10, c.y, c.landed ? `+${pts}` : `catch! +${pts}`, "#c9b6ff");
          sfx.gem();
          break;
        }
      }
    }
    game.crystals = game.crystals.filter(c => c.life > 0);
  }

  function burst(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), s = rand(1, 4);
      game.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 1, life: rand(25, 50), color });
    }
  }
  function popup(x, y, text, color) { game.popups.push({ x, y, text, color, life: 60 }); }

  function update() {
    if (pressed.has("KeyM")) audio.muted = !audio.muted;
    if (game.mode === "title") {
      if (pressed.has("Digit1") || pressed.has("Numpad1")) newGame(1);
      else if (pressed.has("Digit2") || pressed.has("Numpad2")) newGame(2);
      return;
    }
    if (game.mode === "over") {
      if (pressed.has("KeyR") || pressed.has("Enter")) game = { mode: "title" };
      return;
    }
    if (pressed.has("KeyP") || pressed.has("Escape")) game.paused = !game.paused;
    if (game.paused) return;
    game.tick++;
    if (game.banner > 0) game.banner--;

    if (game.queue.length && --game.spawnTimer <= 0) {
      spawnEnemy(game.queue.shift());
      game.spawnTimer = 50;
    }
    game.players.forEach(updatePlayer);
    game.enemies.forEach(updateEnemy);

    const live = game.players.filter(p => !p.dead && !p.out);
    for (const p of live) {
      for (const e of [...game.enemies]) {
        if (e.rise > 0 || p.dead || !overlap(p, e)) continue;
        const dy = e.y - p.y; // positive: player rides higher
        if (p.shield > 0 || Math.abs(dy) <= T.clashMargin) bounceApart(p, e);
        else if (dy > 0) killEnemy(e, p);
        else killPlayer(p);
      }
    }
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) if (overlap(live[i], live[j])) bounceApart(live[i], live[j]);
    }
    updateCrystals();
    for (const q of game.particles) { q.x += q.vx; q.y += q.vy; q.vy += 0.1; q.life--; }
    game.particles = game.particles.filter(q => q.life > 0);
    for (const q of game.popups) { q.y -= 0.6; q.life--; }
    game.popups = game.popups.filter(q => q.life > 0);

    if (!game.queue.length && !game.enemies.length) {
      const survivors = game.players.filter(p => !p.out);
      for (const p of survivors) { p.score += T.waveBonus; popup(p.x + BOX_W / 2, p.y - 10, `wave +${T.waveBonus}`, "#9effa0"); }
      startWave();
    }
    if (game.players.every(p => p.out)) { game.mode = "over"; game.final = teamScore(); }
  }

  const teamScore = () => game.players.reduce((s, p) => s + p.score, 0);

  // ---------- Drawing ----------
  const STARS = Array.from({ length: 120 }, () => ({ x: Math.random() * W, y: Math.random() * 470, s: Math.random() }));

  function drawBackground(t) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#0b0a1d"); g.addColorStop(1, "#1d1630");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    for (const s of STARS) {
      ctx.globalAlpha = 0.35 + 0.4 * Math.sin(t * 0.03 + s.s * 20) ** 2;
      ctx.fillStyle = s.s > 0.85 ? "#c9b6ff" : "#ffffff";
      ctx.fillRect(s.x, s.y, s.s > 0.9 ? 2 : 1, s.s > 0.9 ? 2 : 1);
    }
    ctx.globalAlpha = 1;
    // distant tower pillars
    ctx.fillStyle = "rgba(60, 50, 85, 0.35)";
    for (const x of [120, 470, 820]) ctx.fillRect(x, 60, 26, 440);
  }

  function drawLedges(t) {
    for (const L of LEDGES) {
      for (let x = L.x; x < L.x + L.w; x += 32) {
        const w = Math.min(32, L.x + L.w - x);
        for (let y = L.y; y < L.y + L.h; y += 32) {
          const h = Math.min(32, L.y + L.h - y);
          ctx.drawImage(IMG["stone"], 0, 0, w, h, x, y, w, h);
        }
        ctx.drawImage(IMG["stone-top"], 0, 0, w, 6, x, L.y, w, 6);
      }
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.fillRect(L.x, L.y + L.h - 3, L.w, 3);
    }
    for (const r of RUNES) {
      ctx.globalAlpha = 0.55 + 0.25 * Math.sin(t * 0.06 + r.x);
      ctx.drawImage(IMG.rune, r.x - 28, r.y - 14, 56, 14);
      ctx.globalAlpha = 1;
    }
    for (const [x, y] of CANDLES) {
      const glow = ctx.createRadialGradient(x + 9, y - 18, 2, x + 9, y - 18, 46);
      glow.addColorStop(0, `rgba(255,190,110,${0.28 + 0.06 * Math.sin(t * 0.2 + x)})`);
      glow.addColorStop(1, "rgba(255,190,110,0)");
      ctx.fillStyle = glow; ctx.fillRect(x - 40, y - 64, 98, 90);
      ctx.drawImage(IMG.candle, x, y - 27);
    }
  }

  function drawRider(r, dragonImg, riderImg, lanceColor) {
    const frame = r.onGround && Math.abs(r.vx) < 0.3 ? 0 : Math.floor(r.anim) % 9;
    for (const shift of [0, -W, W]) {
      const cx = r.x + BOX_W / 2 + shift;
      if (cx < -80 || cx > W + 80) continue;
      ctx.save();
      ctx.translate(cx, r.y);
      ctx.scale(r.facing, 1);
      ctx.drawImage(IMG[dragonImg], frame * 92, 0, 92, 92, -38, -8, 69, 69); // 0.75 scale
      ctx.drawImage(IMG[riderImg], -27, -6, 38, 29);
      ctx.strokeStyle = lanceColor; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-8, 14); ctx.lineTo(28, 6); ctx.stroke();
      ctx.fillStyle = lanceColor; ctx.fillRect(26, 4, 5, 4);
      ctx.restore();
    }
  }

  function drawWorld() {
    for (const c of game.crystals) {
      if (c.life < 180 && Math.floor(c.life / 8) % 2) continue;
      ctx.drawImage(IMG[c.kind], c.x, c.y, 20, 26);
    }
    for (const e of game.enemies) {
      const tier = TIERS[e.tier];
      if (e.rise > 0) {
        ctx.save(); ctx.globalAlpha = 1 - e.rise / 50;
        ctx.beginPath(); ctx.rect(e.x - 30, 0, BOX_W + 60, e.y + BOX_H); ctx.clip();
        ctx.translate(0, e.rise * 0.8);
        drawRider(e, tier.dragon, tier.rider, "#9aa0b5");
        ctx.restore();
      } else drawRider(e, tier.dragon, tier.rider, "#9aa0b5");
    }
    for (const p of game.players) {
      if (p.dead || p.out) continue;
      if (p.shield > 0 && Math.floor(p.shield / 5) % 2) ctx.globalAlpha = 0.45;
      drawRider(p, p.cfg.dragon, p.cfg.rider, "#f2d17a");
      ctx.globalAlpha = 1;
      ctx.fillStyle = p.cfg.color; ctx.font = "bold 11px monospace"; ctx.textAlign = "center";
      ctx.fillText(`P${p.index + 1}`, p.x + BOX_W / 2, p.y - 14);
    }
    for (const q of game.particles) { ctx.globalAlpha = Math.min(1, q.life / 20); ctx.fillStyle = q.color; ctx.fillRect(q.x, q.y, 3, 3); }
    ctx.globalAlpha = 1;
    ctx.font = "bold 14px monospace"; ctx.textAlign = "center";
    for (const q of game.popups) { ctx.globalAlpha = Math.min(1, q.life / 20); ctx.fillStyle = q.color; ctx.fillText(q.text, q.x, q.y); }
    ctx.globalAlpha = 1;
  }

  function drawHud() {
    ctx.fillStyle = "rgba(7,6,13,0.7)"; ctx.fillRect(0, 0, W, 26);
    ctx.font = "bold 14px monospace"; ctx.textBaseline = "middle";
    game.players.forEach((p, i) => {
      ctx.textAlign = i === 0 ? "left" : "right";
      ctx.fillStyle = p.cfg.color;
      const hearts = "◆".repeat(Math.max(0, p.lives)) + "◇".repeat(Math.max(0, T.lives - p.lives));
      const status = p.out ? "OUT" : p.dead ? `back in ${Math.ceil(p.respawn / 60)}` : hearts;
      ctx.fillText(`P${i + 1} ${p.cfg.name} ${String(p.score).padStart(6, "0")}  ${status}`, i === 0 ? 10 : W - 10, 13);
    });
    ctx.textAlign = "center"; ctx.fillStyle = "#e9e2ff";
    const left = game.enemies.length + game.queue.length;
    ctx.fillText(`WAVE ${game.wave}  ·  TEAM ${teamScore()}  ·  FOES ${left}`, W / 2, 13);
    ctx.textBaseline = "alphabetic";
    if (game.banner > 0) bigText(`WAVE ${game.wave}`, game.wave > 1 ? "Clear the skies!" : "Ride higher than your foe to win a clash");
    if (game.paused) bigText("PAUSED", "Press P to continue");
  }

  function bigText(title, sub) {
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(7,6,13,0.55)"; ctx.fillRect(0, H / 2 - 60, W, 100);
    ctx.fillStyle = "#f2d17a"; ctx.font = "bold 40px monospace"; ctx.fillText(title, W / 2, H / 2 - 10);
    ctx.fillStyle = "#e9e2ff"; ctx.font = "16px monospace"; ctx.fillText(sub, W / 2, H / 2 + 22);
  }

  function drawTitle(t) {
    drawBackground(t); drawLedges(t);
    ctx.fillStyle = "rgba(7,6,13,0.72)"; ctx.fillRect(130, 70, 700, 380);
    ctx.textAlign = "center";
    ctx.fillStyle = "#f2d17a"; ctx.font = "bold 46px monospace"; ctx.fillText("ASTRAEUM SKYRIDERS", W / 2, 140);
    ctx.fillStyle = "#c9b6ff"; ctx.font = "16px monospace";
    ctx.fillText("Dragon riders clash above the tower. The higher lance wins.", W / 2, 175);
    ctx.fillStyle = "#e9e2ff"; ctx.font = "15px monospace";
    const lines = [
      "P1 Aries:  A / D move   ·   W or Space flap",
      "P2 Leo:    ← / → move   ·   ↑ flap",
      "Tap flap to climb. Hold it to keep flapping.",
      "Defeated foes drop crystals — grab them for points.",
      "3 lives each · P pause · M mute",
    ];
    lines.forEach((l, i) => ctx.fillText(l, W / 2, 225 + i * 26));
    if (Math.floor(t / 30) % 2) {
      ctx.fillStyle = "#f2d17a"; ctx.font = "bold 20px monospace";
      ctx.fillText("Press 1 for one rider  ·  Press 2 for two riders", W / 2, 400);
    }
  }

  function draw(t) {
    if (loaded < names.length) {
      ctx.fillStyle = "#07060d"; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#e9e2ff"; ctx.textAlign = "center"; ctx.font = "16px monospace";
      ctx.fillText(`Loading art ${loaded}/${names.length}…`, W / 2, H / 2);
      return;
    }
    if (game.mode === "title") return drawTitle(t);
    drawBackground(t); drawLedges(t); drawWorld(); drawHud();
    if (game.mode === "over") bigText("GAME OVER", `Team score ${game.final} · wave ${game.wave} · press R`);
  }

  // ---------- Loop ----------
  game = { mode: "title" };
  let last = performance.now(), acc = 0, frames = 0;
  function loop(now) {
    acc += Math.min(250, now - last); last = now;
    while (acc >= TICK) { update(); pressed.clear(); acc -= TICK; frames++; }
    draw(frames);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // Small hook for automated checks in the browser console.
  window.skyriders = { get game() { return game; }, newGame, LEDGES, TUNING: T };
})();
