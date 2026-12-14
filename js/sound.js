// ==========================================
// Web Audio API 기반 무설치 효과음 엔진
// ==========================================
window.SoundFX = (() => {
  let audioCtx = null;
  let muted = false;

  function ensureContext() {
    if (muted) return null;
    if (!audioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      audioCtx = new AudioCtx();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }
    return audioCtx;
  }

  function playTone({ freqStart, freqEnd, duration, type = "sine", gain = 0.18, delay = 0 }) {
    const ctx = ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const vol = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }

    vol.gain.setValueAtTime(0.001, now);
    vol.gain.linearRampToValueAtTime(gain, now + 0.01);
    vol.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(vol);
    vol.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  return {
    unlock() {
      ensureContext();
    },
    toggle() {
      muted = !muted;
      return muted;
    },
    isMuted() {
      return muted;
    },
    // 경쾌한 금속성 저스트 패링음
    playPerfect() {
      playTone({ freqStart: 980, freqEnd: 1760, duration: 0.12, type: "triangle", gain: 0.22 });
      playTone({ freqStart: 1480, freqEnd: 2200, duration: 0.18, type: "sine", gain: 0.16, delay: 0.03 });
    },
    // 묵직한 일반 가드음
    playGood() {
      playTone({ freqStart: 420, freqEnd: 260, duration: 0.09, type: "triangle", gain: 0.18 });
    },
    // 낮은 피격/미스 경고음
    playMiss() {
      playTone({ freqStart: 180, freqEnd: 70, duration: 0.2, type: "sawtooth", gain: 0.2 });
    },
    // 스킬 선택 완료음
    playSkill() {
      playTone({ freqStart: 523, freqEnd: 659, duration: 0.1, type: "sine", gain: 0.16 });
      playTone({ freqStart: 659, freqEnd: 1046, duration: 0.16, type: "sine", gain: 0.18, delay: 0.08 });
    },
    // 보스 등장 경보음
    playBoss() {
      playTone({ freqStart: 160, freqEnd: 110, duration: 0.28, type: "sawtooth", gain: 0.22 });
      playTone({ freqStart: 140, freqEnd: 90, duration: 0.35, type: "sawtooth", gain: 0.22, delay: 0.22 });
    },
    // 승리 팡파르
    playVictory() {
      [523, 659, 784, 1046].forEach((f, idx) => {
        playTone({ freqStart: f, freqEnd: f * 1.02, duration: 0.18, type: "triangle", gain: 0.16, delay: idx * 0.09 });
      });
    },
    // 게임 오버음
    playGameOver() {
      playTone({ freqStart: 300, freqEnd: 180, duration: 0.2, type: "sawtooth", gain: 0.15 });
      playTone({ freqStart: 180, freqEnd: 90, duration: 0.35, type: "sawtooth", gain: 0.16, delay: 0.18 });
    }
  };
})();