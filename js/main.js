// ==========================================
// Timing Slash — Stage 2 Polished Build
// ==========================================

const FALLBACK_DATA = {
  config: {
    targetDurationSec: 90,
    skillDraftIntervalSec: 15,
    playerBaseHp: 5,
    playerBaseAtk: 20,
    perfectWindowMs: 90,
    goodWindowMs: 180,
    perfectCounterMult: 1.5,
    goodCounterMult: 0.6,
    hitstopPerfectMs: 55,
    hitstopGoodMs: 22
  },
  enemies: [
    { id: "slime_basic", name: "기본 슬라임", hp: 40, atk: 1, telegraphMs: 900, attackIntervalMs: 1400, comboHits: 1, color: "#4ade80" },
    { id: "dash_imp", name: "속공 임프", hp: 35, atk: 1, telegraphMs: 620, attackIntervalMs: 1050, comboHits: 1, color: "#facc15" },
    { id: "heavy_golem", name: "중갑 골렘", hp: 90, atk: 2, telegraphMs: 1200, attackIntervalMs: 1800, comboHits: 2, color: "#a855f7" },
    { id: "boss_reaper", name: "시간의 사신 (BOSS)", hp: 260, atk: 2, telegraphMs: 780, attackIntervalMs: 1500, comboHits: 3, color: "#ef4444" }
  ],
  skills: [
    { id: "wide_window", name: "예리한 감각", desc: "Perfect 판정 시간 +25ms 증가", effectType: "perfect_window_add", value: 25 },
    { id: "crit_surge", name: "일섬 강화", desc: "Perfect 반격 피해 배율 +0.4 증가", effectType: "perfect_mult_add", value: 0.4 },
    { id: "chain_lightning", name: "연쇄 번개", desc: "3콤보마다 추가 고정 피해 25", effectType: "combo_bonus_dmg", value: 25 },
    { id: "vampiric_parry", name: "흡혈 패링", desc: "Perfect 5회 누적 시 HP 1 회복", effectType: "perfect_heal_count", value: 5 },
    { id: "heavy_edge", name: "강화된 칼날", desc: "기본 공격력 +8 증가", effectType: "base_atk_add", value: 8 },
    { id: "slow_time", name: "시간 왜곡", desc: "적 공격 예고 시간 +120ms 여유", effectType: "telegraph_add", value: 120 }
  ],
  waves: [
    { startSec: 0, endSec: 25, pool: ["slime_basic"] },
    { startSec: 25, endSec: 50, pool: ["slime_basic", "dash_imp"] },
    { startSec: 50, endSec: 75, pool: ["dash_imp", "heavy_golem"] },
    { startSec: 75, endSec: 90, pool: ["boss_reaper"], isBossWave: true }
  ]
};

// DOM 참조
const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");

const hpBarEl = document.getElementById("hp-bar");
const waveLabelEl = document.getElementById("wave-label");
const timerDisplayEl = document.getElementById("timer-display");
const comboDisplayEl = document.getElementById("combo-display");

const startOverlay = document.getElementById("start-overlay");
const skillModal = document.getElementById("skill-modal");
const skillCardsEl = document.getElementById("skill-cards");
const resultOverlay = document.getElementById("result-overlay");
const resultTitleEl = document.getElementById("result-title");

const soundToggleBtn = document.getElementById("sound-toggle-btn");
const debugPanel = document.getElementById("debug-panel");
const debugToggleBtn = document.getElementById("debug-toggle-btn");
const debugCloseBtn = document.getElementById("debug-close-btn");
const debugResetBtn = document.getElementById("debug-reset-btn");

const sliderPerfect = document.getElementById("slider-perfect");
const sliderSpeed = document.getElementById("slider-speed");
const sliderAtk = document.getElementById("slider-atk");
const valPerfect = document.getElementById("val-perfect");
const valSpeed = document.getElementById("val-speed");
const valAtk = document.getElementById("val-atk");

let gameData = null;
let state = "title";
let lastTimestamp = 0;

const debug = {
  perfectWindowMs: 90,
  attackSpeedMult: 1.0,
  playerBaseAtk: 20
};

let run = null;

async function loadGameData() {
  try {
    const res = await fetch("./data/game_data.json");
    if (!res.ok) throw new Error("HTTP " + res.status);
    gameData = await res.json();
  } catch (err) {
    console.warn("data/game_data.json 로드 실패 — 기본 데이터로 실행합니다.", err);
    gameData = structuredClone(FALLBACK_DATA);
  }
  syncDebugDefaults();
}

function syncDebugDefaults() {
  const cfg = gameData.config;
  debug.perfectWindowMs = cfg.perfectWindowMs;
  debug.attackSpeedMult = 1.0;
  debug.playerBaseAtk = cfg.playerBaseAtk;

  sliderPerfect.value = debug.perfectWindowMs;
  sliderSpeed.value = debug.attackSpeedMult;
  sliderAtk.value = debug.playerBaseAtk;
  updateDebugLabels();
}

function updateDebugLabels() {
  valPerfect.textContent = `${debug.perfectWindowMs}ms`;
  valSpeed.textContent = `${debug.attackSpeedMult.toFixed(1)}x`;
  valAtk.textContent = `${debug.playerBaseAtk}`;
}

function resizeCanvas() {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;
  canvas.width = Math.floor(rect.width * dpr);
  canvas.height = Math.floor(rect.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function startNewRun() {
  window.SoundFX?.unlock();
  const cfg = gameData.config;
  run = {
    elapsedMs: 0,
    nextDraftSec: cfg.skillDraftIntervalSec,
    bossSpawned: false,
    hitstopMs: 0,
    shakeMs: 0,
    shakeIntensity: 0,
    screenFlash: { color: null, alpha: 0 },

    player: {
      hp: cfg.playerBaseHp,
      maxHp: cfg.playerBaseHp,
      atkBonus: 0,
      perfectWindowBonus: 0,
      perfectMultBonus: 0,
      telegraphBonusMs: 0,
      comboBonusDmg: 0,
      vampiricCount: 0,
      perfectStreakForHeal: 0,
      lungeX: 0,
      knockbackX: 0,
      parryGlowMs: 0
    },

    enemy: null,
    attack: null,
    nextAttackAtMs: 700,

    combo: 0,
    maxCombo: 0,
    perfectCount: 0,
    goodCount: 0,
    missCount: 0,
    totalDamage: 0,
    acquiredSkills: [],
    floatingTexts: [],
    particles: [],
    slashes: []
  };

  spawnNextEnemy();
  updateHud();
  startOverlay.classList.add("hidden");
  skillModal.classList.add("hidden");
  resultOverlay.classList.add("hidden");
  state = "playing";
}

function getCurrentWave() {
  const sec = run.elapsedMs / 1000;
  const waves = gameData.waves;
  for (let i = 0; i < waves.length; i++) {
    if (sec >= waves[i].startSec && sec < waves[i].endSec) {
      return { index: i + 1, wave: waves[i] };
    }
  }
  return { index: waves.length, wave: waves[waves.length - 1] };
}

function spawnNextEnemy(forceBoss = false) {
  const { wave } = getCurrentWave();
  let enemyId;

  if (forceBoss || wave.isBossWave) {
    enemyId = "boss_reaper";
    run.bossSpawned = true;
  } else {
    const pool = wave.pool;
    enemyId = pool[Math.floor(Math.random() * pool.length)];
  }

  const tpl = gameData.enemies.find((e) => e.id === enemyId) || gameData.enemies[0];
  run.enemy = {
    ...tpl,
    currentHp: tpl.hp,
    maxHp: tpl.hp,
    hitFlashMs: 0,
    knockbackX: 0
  };
  run.attack = null;
  run.nextAttackAtMs = run.elapsedMs + 650;

  if (enemyId === "boss_reaper") {
    window.SoundFX?.playBoss();
    triggerShake(260, 9);
    addFloatingText("BOSS 등장!", 0.5, 0.28, "#ef4444", 32);
  }
}

function startEnemyAttack(hitIndex = 0) {
  const enemy = run.enemy;
  const speed = debug.attackSpeedMult;
  const baseDur = hitIndex === 0
    ? enemy.telegraphMs + run.player.telegraphBonusMs
    : 350;
  const durationMs = Math.max(220, baseDur / speed);

  run.attack = {
    startTimeMs: run.elapsedMs,
    impactTimeMs: run.elapsedMs + durationMs,
    durationMs,
    hitIndex,
    totalHits: enemy.comboHits
  };
}

function handleParryInput() {
  window.SoundFX?.unlock();
  if (state !== "playing" || !run || !run.enemy || !run.attack) return;

  const cfg = gameData.config;
  const diff = Math.abs(run.elapsedMs - run.attack.impactTimeMs);
  const perfectWindow = debug.perfectWindowMs + run.player.perfectWindowBonus;
  const goodWindow = Math.max(cfg.goodWindowMs, perfectWindow + 40);

  if (diff <= perfectWindow) {
    resolveJudge("PERFECT");
  } else if (diff <= goodWindow) {
    resolveJudge("GOOD");
  } else {
    resolveJudge("MISS", "EARLY MISS");
  }
}

function resolveJudge(type, customLabel = null) {
  const cfg = gameData.config;
  const p = run.player;
  const e = run.enemy;
  const baseAtk = debug.playerBaseAtk + p.atkBonus;

  if (type === "PERFECT") {
    run.perfectCount++;
    run.combo++;
    run.maxCombo = Math.max(run.maxCombo, run.combo);

    let dmg = Math.round(baseAtk * (cfg.perfectCounterMult + p.perfectMultBonus));

    if (p.comboBonusDmg > 0 && run.combo % 3 === 0) {
      dmg += p.comboBonusDmg;
      addFloatingText(`⚡ +${p.comboBonusDmg}`, 0.68, 0.34, "#38bdf8", 22);
      spawnParticles(0.72, 0.54, "#38bdf8", 16);
    }

    if (p.vampiricCount > 0) {
      p.perfectStreakForHeal++;
      if (p.perfectStreakForHeal >= p.vampiricCount) {
        p.perfectStreakForHeal = 0;
        if (p.hp < p.maxHp) {
          p.hp++;
          addFloatingText("HP +1", 0.28, 0.36, "#4ade80", 20);
        }
      }
    }

    window.SoundFX?.playPerfect();
    applyDamageToEnemy(dmg, 18);
    run.hitstopMs = cfg.hitstopPerfectMs;
    triggerShake(150, 9);
    triggerFlash("rgba(250, 204, 21, 0.26)");
    p.lungeX = 48;
    p.parryGlowMs = 220;
    spawnParticles(0.54, 0.56, "#facc15", 22);
    spawnSlash(0.68, 0.56, "#facc15", 1.25);
    addFloatingText("PERFECT!", 0.5, 0.34, "#facc15", 30);
    addFloatingText(`-${dmg}`, 0.72, 0.42, "#fde047", 24);
  } else if (type === "GOOD") {
    run.goodCount++;
    const dmg = Math.round(baseAtk * cfg.goodCounterMult);

    window.SoundFX?.playGood();
    applyDamageToEnemy(dmg, 8);
    run.hitstopMs = cfg.hitstopGoodMs;
    triggerShake(80, 4);
    triggerFlash("rgba(255, 255, 255, 0.16)");
    p.lungeX = 24;
    spawnParticles(0.52, 0.56, "#e2e8f0", 10);
    spawnSlash(0.68, 0.56, "#e2e8f0", 0.85);
    addFloatingText("GOOD", 0.5, 0.36, "#e2e8f0", 24);
    addFloatingText(`-${dmg}`, 0.72, 0.42, "#cbd5e1", 19);
  } else {
    run.missCount++;
    run.combo = 0;
    p.hp = Math.max(0, p.hp - e.atk);
    p.knockbackX = -34;

    window.SoundFX?.playMiss();
    triggerShake(190, 11);
    triggerFlash("rgba(239, 68, 68, 0.34)");
    spawnParticles(0.28, 0.56, "#ef4444", 16);
    addFloatingText(customLabel || "MISS", 0.5, 0.36, "#ef4444", 26);
    addFloatingText(`-${e.atk} HP`, 0.28, 0.42, "#f87171", 20);

    if (p.hp <= 0) {
      updateHud();
      endGame(false);
      return;
    }
  }

  if (run.enemy && run.enemy.currentHp > 0) {
    const nextHit = run.attack.hitIndex + 1;
    if (nextHit < run.attack.totalHits) {
      startEnemyAttack(nextHit);
    } else {
      run.attack = null;
      const interval = Math.max(450, run.enemy.attackIntervalMs / debug.attackSpeedMult);
      run.nextAttackAtMs = run.elapsedMs + interval;
    }
  }

  updateHud();
}

function applyDamageToEnemy(dmg, knockback = 10) {
  run.totalDamage += dmg;
  run.enemy.currentHp = Math.max(0, run.enemy.currentHp - dmg);
  run.enemy.hitFlashMs = 130;
  run.enemy.knockbackX = knockback;

  if (run.enemy.currentHp <= 0) {
    spawnParticles(0.72, 0.56, run.enemy.color, 26);
    const wasBoss = run.enemy.id === "boss_reaper";
    if (wasBoss) {
      endGame(true);
    } else {
      spawnNextEnemy(false);
    }
  }
}

function openSkillDraft() {
  state = "skill_draft";
  const pool = [...gameData.skills];
  const picks = [];

  while (picks.length < 3 && pool.length > 0) {
    const idx = Math.floor(Math.random() * pool.length);
    picks.push(pool.splice(idx, 1)[0]);
  }

  skillCardsEl.innerHTML = "";
  picks.forEach((skill) => {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "skill-card";
    card.innerHTML = `<h3>${skill.name}</h3><p>${skill.desc}</p>`;
    card.addEventListener("click", (ev) => {
      ev.stopPropagation();
      window.SoundFX?.playSkill();
      applySkill(skill);
      skillModal.classList.add("hidden");
      state = "playing";
    });
    skillCardsEl.appendChild(card);
  });

  skillModal.classList.remove("hidden");
}

function applySkill(skill) {
  const p = run.player;
  run.acquiredSkills.push(skill.name);

  switch (skill.effectType) {
    case "perfect_window_add": p.perfectWindowBonus += skill.value; break;
    case "perfect_mult_add": p.perfectMultBonus += skill.value; break;
    case "combo_bonus_dmg": p.comboBonusDmg += skill.value; break;
    case "perfect_heal_count":
      p.vampiricCount = p.vampiricCount === 0 ? skill.value : Math.max(2, p.vampiricCount - 1);
      break;
    case "base_atk_add": p.atkBonus += skill.value; break;
    case "telegraph_add": p.telegraphBonusMs += skill.value; break;
  }

  addFloatingText(`스킬 획득: ${skill.name}`, 0.5, 0.24, "#38bdf8", 18);
}

function endGame(isVictory) {
  state = isVictory ? "victory" : "gameover";
  if (isVictory) window.SoundFX?.playVictory();
  else window.SoundFX?.playGameOver();

  resultTitleEl.textContent = isVictory ? "VICTORY! BOSS 격파" : "GAME OVER";
  resultTitleEl.style.color = isVictory ? "#4ade80" : "#ef4444";

  const totalJudges = run.perfectCount + run.goodCount + run.missCount;
  const perfectRatio = totalJudges > 0 ? Math.round((run.perfectCount / totalJudges) * 100) : 0;

  document.getElementById("stat-time").textContent = formatTime(run.elapsedMs / 1000);
  document.getElementById("stat-perfect").textContent = `${perfectRatio}% (${run.perfectCount}/${totalJudges})`;
  document.getElementById("stat-combo").textContent = `${run.maxCombo}`;
  document.getElementById("stat-damage").textContent = `${run.totalDamage.toLocaleString()}`;

  const skillContainer = document.getElementById("stat-skills");
  skillContainer.innerHTML = run.acquiredSkills.length === 0
    ? "없음"
    : run.acquiredSkills.map((name) => `<span class="skill-tag">${name}</span>`).join("");

  resultOverlay.classList.remove("hidden");
}

// 연출 유틸리티
function triggerShake(durationMs, intensity) {
  run.shakeMs = durationMs;
  run.shakeIntensity = intensity;
}

function triggerFlash(color) {
  run.screenFlash = { color, alpha: 1 };
}

function addFloatingText(text, normX, normY, color, size = 22) {
  run.floatingTexts.push({ text, normX, normY, color, size, ageMs: 0, lifeMs: 720 });
}

function spawnParticles(normX, normY, color, count = 14) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 120 + Math.random() * 260;
    run.particles.push({
      normX,
      normY,
      dx: 0,
      dy: 0,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 60,
      size: 2.5 + Math.random() * 4,
      color,
      ageMs: 0,
      lifeMs: 280 + Math.random() * 220
    });
  }
}

function spawnSlash(normX, normY, color, scale = 1) {
  run.slashes.push({
    normX,
    normY,
    color,
    scale,
    angle: -0.6 + (Math.random() - 0.5) * 0.4,
    ageMs: 0,
    lifeMs: 180
  });
}

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function updateHud() {
  if (!run) return;
  const p = run.player;
  hpBarEl.textContent = "❤️".repeat(p.hp) + "🖤".repeat(Math.max(0, p.maxHp - p.hp));
  const { index, wave } = getCurrentWave();
  waveLabelEl.textContent = wave.isBossWave ? "BOSS WAVE" : `WAVE ${index}`;
  timerDisplayEl.textContent = `${formatTime(run.elapsedMs / 1000)} / ${formatTime(gameData.config.targetDurationSec)}`;
  comboDisplayEl.textContent = `${run.combo}`;
}

// 업데이트
function update(dtMs) {
  if (state !== "playing" || !run) return;

  if (run.hitstopMs > 0) {
    run.hitstopMs = Math.max(0, run.hitstopMs - dtMs);
    return;
  }

  run.elapsedMs += dtMs;
  const elapsedSec = run.elapsedMs / 1000;

  if (!run.bossSpawned && elapsedSec >= 75) {
    spawnNextEnemy(true);
  }

  if (elapsedSec >= run.nextDraftSec && run.nextDraftSec <= 75) {
    run.nextDraftSec += gameData.config.skillDraftIntervalSec;
    openSkillDraft();
    return;
  }

  if (!run.attack && run.elapsedMs >= run.nextAttackAtMs) {
    startEnemyAttack(0);
  } else if (run.attack) {
    const perfectWindow = debug.perfectWindowMs + run.player.perfectWindowBonus;
    const goodWindow = Math.max(gameData.config.goodWindowMs, perfectWindow + 40);
    if (run.elapsedMs > run.attack.impactTimeMs + goodWindow) {
      resolveJudge("MISS");
    }
  }

  // 모션·연출 감쇠
  run.player.lungeX *= 0.8;
  run.player.knockbackX *= 0.82;
  if (run.player.parryGlowMs > 0) run.player.parryGlowMs = Math.max(0, run.player.parryGlowMs - dtMs);
  if (run.enemy) {
    run.enemy.knockbackX *= 0.8;
    if (run.enemy.hitFlashMs > 0) run.enemy.hitFlashMs = Math.max(0, run.enemy.hitFlashMs - dtMs);
  }
  if (run.shakeMs > 0) run.shakeMs = Math.max(0, run.shakeMs - dtMs);
  if (run.screenFlash.alpha > 0) run.screenFlash.alpha = Math.max(0, run.screenFlash.alpha - dtMs / 220);

  const dtSec = dtMs / 1000;
  run.particles = run.particles.filter((pt) => {
    pt.ageMs += dtMs;
    pt.dx += pt.vx * dtSec;
    pt.dy += pt.vy * dtSec;
    pt.vy += 420 * dtSec;
    return pt.ageMs < pt.lifeMs;
  });

  run.slashes = run.slashes.filter((sl) => {
    sl.ageMs += dtMs;
    return sl.ageMs < sl.lifeMs;
  });

  run.floatingTexts = run.floatingTexts.filter((ft) => {
    ft.ageMs += dtMs;
    return ft.ageMs < ft.lifeMs;
  });

  updateHud();
}

// 벡터 실루엣 렌더링
function drawPlayer(cx, groundY, size, glowMs) {
  ctx.save();
  ctx.translate(cx, groundY);

  // 바닥 그림자
  ctx.fillStyle = "rgba(0,0,0,0.4)";
  ctx.beginPath();
  ctx.ellipse(0, 2, size * 0.48, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  // 망토
  ctx.fillStyle = "#1d4ed8";
  ctx.beginPath();
  ctx.moveTo(-size * 0.2, -size * 0.72);
  ctx.lineTo(-size * 0.52, -size * 0.08);
  ctx.lineTo(-size * 0.12, -size * 0.14);
  ctx.closePath();
  ctx.fill();

  // 몸통 & 투구
  ctx.fillStyle = glowMs > 0 ? "#fef08a" : "#38bdf8";
  ctx.fillRect(-size * 0.26, -size * 0.68, size * 0.52, size * 0.62);
  ctx.beginPath();
  ctx.arc(0, -size * 0.82, size * 0.24, 0, Math.PI * 2);
  ctx.fill();

  // 바이저
  ctx.fillStyle = "#0b0f19";
  ctx.fillRect(0, -size * 0.88, size * 0.2, size * 0.09);

  // 검 (패링 성공 시 황금빛 발광)
  ctx.strokeStyle = glowMs > 0 ? "#facc15" : "#e2e8f0";
  ctx.lineWidth = glowMs > 0 ? 6 : 4;
  ctx.beginPath();
  ctx.moveTo(size * 0.22, -size * 0.45);
  ctx.lineTo(size * 0.72, -size * 0.92);
  ctx.stroke();

  ctx.restore();
}

function drawEnemy(cx, groundY, size, enemy) {
  ctx.save();
  ctx.translate(cx, groundY);
  const fill = enemy.hitFlashMs > 0 ? "#ffffff" : enemy.color;

  // 바닥 그림자
  ctx.fillStyle = "rgba(0,0,0,0.4)";
  ctx.beginPath();
  ctx.ellipse(0, 2, size * 0.55, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = fill;

  if (enemy.id === "slime_basic") {
    ctx.beginPath();
    ctx.arc(0, -size * 0.36, size * 0.46, Math.PI, 0);
    ctx.lineTo(size * 0.46, 0);
    ctx.lineTo(-size * 0.46, 0);
    ctx.closePath();
    ctx.fill();
  } else if (enemy.id === "dash_imp") {
    // 날렵한 삼각형 임프 + 뿔
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.95);
    ctx.lineTo(size * 0.42, 0);
    ctx.lineTo(-size * 0.42, 0);
    ctx.closePath();
    ctx.fill();
  } else if (enemy.id === "heavy_golem") {
    // 묵직한 육각 중갑 골렘
    ctx.fillRect(-size * 0.48, -size * 1.05, size * 0.96, size * 1.05);
    ctx.fillStyle = "#1e1b4b";
    ctx.fillRect(-size * 0.34, -size * 0.85, size * 0.36, size * 0.14);
  } else {
    // 보스 사신 (로브 + 낫)
    ctx.beginPath();
    ctx.moveTo(0, -size * 1.25);
    ctx.lineTo(size * 0.56, 0);
    ctx.lineTo(-size * 0.56, 0);
    ctx.closePath();
    ctx.fill();
    // 낫
    ctx.strokeStyle = "#fca5a5";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-size * 0.3, -size * 0.25);
    ctx.lineTo(-size * 0.72, -size * 1.15);
    ctx.arc(-size * 0.52, -size * 1.08, size * 0.35, Math.PI * 0.95, Math.PI * 1.75);
    ctx.stroke();
  }

  // 눈 (적대감 표현)
  ctx.fillStyle = "#0b0f19";
  ctx.fillRect(-size * 0.22, -size * 0.58, size * 0.12, size * 0.08);

  ctx.restore();
}

// 렌더링
function render() {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (w === 0 || h === 0) return;

  const dpr = window.devicePixelRatio || 1;
  if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
    resizeCanvas();
  }

  // 아케이드 배경 그라데이션
  const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
  bgGrad.addColorStop(0, "#0b1120");
  bgGrad.addColorStop(1, "#0f172a");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  if (run && run.shakeMs > 0) {
    const dx = (Math.random() - 0.5) * run.shakeIntensity * 2;
    const dy = (Math.random() - 0.5) * run.shakeIntensity * 2;
    ctx.translate(dx, dy);
  }

  const groundY = h * 0.68;
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w * 0.08, groundY);
  ctx.lineTo(w * 0.92, groundY);
  ctx.stroke();

  if (run && run.enemy) {
    const unitSize = Math.min(86, w * 0.13);
    const playerX = w * 0.28 + run.player.lungeX + run.player.knockbackX;
    const enemyX = w * 0.72 + run.enemy.knockbackX;

    drawPlayer(playerX, groundY, unitSize, run.player.parryGlowMs);
    drawEnemy(enemyX, groundY, unitSize, run.enemy);

    // 플레이어 라벨
    ctx.fillStyle = "#94a3b8";
    ctx.font = "bold 12px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("PLAYER", playerX, groundY + 22);

    // 적 이름 & HP 바
    const e = run.enemy;
    const barW = Math.max(120, unitSize * 1.5);
    const barH = 10;
    const barX = enemyX - barW / 2;
    const barY = groundY - unitSize * 1.38;

    ctx.fillStyle = "#1e293b";
    ctx.fillRect(barX, barY, barW, barH);
    ctx.fillStyle = e.id === "boss_reaper" ? "#f43f5e" : "#ef4444";
    ctx.fillRect(barX, barY, barW * (e.currentHp / e.maxHp), barH);

    ctx.fillStyle = "#f1f5f9";
    ctx.font = "bold 13px sans-serif";
    ctx.fillText(`${e.name} (${e.currentHp}/${e.maxHp})`, enemyX, barY - 8);

    // 공격 예고 링
    if (run.attack) {
      const centerX = enemyX;
      const centerY = groundY - unitSize * 0.55;
      const targetRadius = unitSize * 0.68;
      const startRadius = targetRadius * 2.55;
      const progress = (run.elapsedMs - run.attack.startTimeMs) / run.attack.durationMs;
      const currentRadius = Math.max(10, startRadius - (startRadius - targetRadius) * progress);

      ctx.strokeStyle = "rgba(250, 204, 21, 0.85)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(centerX, centerY, targetRadius, 0, Math.PI * 2);
      ctx.stroke();

      const nearPerfect = Math.abs(run.elapsedMs - run.attack.impactTimeMs) <= (debug.perfectWindowMs + run.player.perfectWindowBonus);
      ctx.strokeStyle = nearPerfect ? "#fde047" : "#fb7185";
      ctx.lineWidth = nearPerfect ? 7 : 3;
      ctx.beginPath();
      ctx.arc(centerX, centerY, currentRadius, 0, Math.PI * 2);
      ctx.stroke();

      if (run.attack.totalHits > 1) {
        ctx.fillStyle = "#facc15";
        ctx.font = "bold 14px sans-serif";
        ctx.fillText(`연타 ${run.attack.hitIndex + 1} / ${run.attack.totalHits}`, centerX, groundY + 24);
      }
    }

    // 슬래시 궤적 렌더링
    run.slashes.forEach((sl) => {
      const t = sl.ageMs / sl.lifeMs;
      ctx.save();
      ctx.translate(w * sl.normX, h * sl.normY);
      ctx.rotate(sl.angle);
      ctx.globalAlpha = Math.max(0, 1 - t);
      ctx.strokeStyle = sl.color;
      ctx.lineWidth = 10 * (1 - t) * sl.scale;
      ctx.beginPath();
      ctx.arc(0, 0, 58 * sl.scale, -0.9, 0.9);
      ctx.stroke();
      ctx.restore();
    });

    // 스파크 파티클 렌더링
    run.particles.forEach((pt) => {
      const alpha = Math.max(0, 1 - pt.ageMs / pt.lifeMs);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.fillRect(w * pt.normX + pt.dx, h * pt.normY + pt.dy, pt.size, pt.size);
      ctx.restore();
    });

    // 플로팅 텍스트 렌더링
    run.floatingTexts.forEach((ft) => {
      const ratio = ft.ageMs / ft.lifeMs;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - ratio);
      ctx.fillStyle = ft.color;
      ctx.font = `800 ${ft.size}px sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText(ft.text, w * ft.normX, h * ft.normY - ratio * 42);
      ctx.restore();
    });
  }

  ctx.restore();

  if (run && run.screenFlash.alpha > 0 && run.screenFlash.color) {
    ctx.save();
    ctx.globalAlpha = run.screenFlash.alpha;
    ctx.fillStyle = run.screenFlash.color;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
}

function gameLoop(timestamp) {
  if (!lastTimestamp) lastTimestamp = timestamp;
  const dtMs = Math.min(50, timestamp - lastTimestamp);
  lastTimestamp = timestamp;

  update(dtMs);
  render();
  requestAnimationFrame(gameLoop);
}

function bindEvents() {
  window.addEventListener("resize", resizeCanvas);

  canvas.addEventListener("mousedown", (e) => {
    if (e.button === 0) handleParryInput();
  });

  canvas.addEventListener("touchstart", (e) => {
    e.preventDefault();
    handleParryInput();
  }, { passive: false });

  window.addEventListener("keydown", (e) => {
    if (e.code === "Space") {
      e.preventDefault();
      if (state === "playing") handleParryInput();
    }
  });

  document.getElementById("start-btn").addEventListener("click", startNewRun);
  document.getElementById("restart-btn").addEventListener("click", startNewRun);

  if (soundToggleBtn) {
    soundToggleBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const isMuted = window.SoundFX?.toggle();
      soundToggleBtn.textContent = isMuted ? "🔇 OFF" : "🔊 SFX";
    });
  }

  debugToggleBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    debugPanel.classList.toggle("collapsed");
  });

  debugCloseBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    debugPanel.classList.add("collapsed");
  });

  debugPanel.addEventListener("mousedown", (e) => e.stopPropagation());
  debugPanel.addEventListener("touchstart", (e) => e.stopPropagation());

  sliderPerfect.addEventListener("input", () => {
    debug.perfectWindowMs = Number(sliderPerfect.value);
    updateDebugLabels();
  });

  sliderSpeed.addEventListener("input", () => {
    debug.attackSpeedMult = Number(sliderSpeed.value);
    updateDebugLabels();
  });

  sliderAtk.addEventListener("input", () => {
    debug.playerBaseAtk = Number(sliderAtk.value);
    updateDebugLabels();
  });

  debugResetBtn.addEventListener("click", () => syncDebugDefaults());
}

(async function init() {
  resizeCanvas();
  bindEvents();
  await loadGameData();
  requestAnimationFrame(gameLoop);
})();