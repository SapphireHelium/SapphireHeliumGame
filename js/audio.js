// Bộ phát âm thanh & nhạc nền thư giãn bằng Web Audio API (không cần file MP3 ngoài)
class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.scene = "lobby"; // "lobby" | "game"
    this.bgmTimer = null;
    this.step = 0;
  }

  ensureCtx() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  unlock() {
    this.ensureCtx();
    if (this.scene === "lobby" && !this.muted) {
      this.startLobbyBgm();
    }
  }

  isMuted() {
    return this.muted;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted) {
      this.stopLobbyBgm();
    } else {
      this.ensureCtx();
      if (this.scene === "lobby") this.startLobbyBgm();
      this.playClick();
    }
    window.dispatchEvent(new CustomEvent("sahe:mute", { detail: { muted: this.muted } }));
    return this.muted;
  }

  setScene(scene) {
    this.scene = scene;
    if (scene === "game") {
      this.stopLobbyBgm();
    } else if (!this.muted) {
      this.startLobbyBgm();
    }
  }

  // Nhạc nền chờ sảnh nhẹ nhàng, thư giãn (hợp âm pentatonic êm dịu)
  startLobbyBgm() {
    if (this.bgmTimer || this.muted || this.scene !== "lobby") return;
    const chords = [
      [261.63, 329.63, 392.0, 493.88], // Cmaj7
      [220.0, 261.63, 329.63, 392.0],  // Am7
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [196.0, 246.94, 293.66, 392.0],  // G6
    ];
    const chimes = [523.25, 587.33, 659.25, 783.99, 659.25, 493.88, 523.25, 440.0];

    const playBar = () => {
      if (this.muted || this.scene !== "lobby") {
        this.stopLobbyBgm();
        return;
      }
      const ctx = this.ensureCtx();
      if (!ctx || ctx.state !== "running") return;

      const now = ctx.currentTime;
      const chord = chords[this.step % chords.length];

      // Lớp pad ấm áp
      chord.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.016 - idx * 0.002, now + 0.9);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 3.4);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 3.6);
      });

      // Nốt chuông nhẹ ở phách 1 và 3
      const bell = chimes[this.step % chimes.length];
      this.softTone(bell, now + 0.35, 1.4, 0.025, "triangle");
      this.softTone(chimes[(this.step + 2) % chimes.length], now + 1.85, 1.3, 0.018, "sine");

      this.step += 1;
    };

    playBar();
    this.bgmTimer = setInterval(playBar, 3500);
  }

  stopLobbyBgm() {
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  softTone(freq, startTime, dur, peak, type = "sine") {
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peak, startTime + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.05);
  }

  playTone(freq, dur = 0.12, type = "sine", vol = 0.08, endFreq = null) {
    if (this.muted) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  }

  playClick() {
    this.playTone(620, 0.07, "triangle", 0.06, 460);
  }

  playReady() {
    this.playTone(523.25, 0.09, "triangle", 0.07);
    setTimeout(() => this.playTone(659.25, 0.14, "triangle", 0.07), 70);
  }

  playMoveX() {
    this.playTone(560, 0.09, "triangle", 0.09, 340);
  }

  playMoveO() {
    this.playTone(390, 0.11, "sine", 0.1, 250);
  }

  playStart() {
    [392, 523.25, 659.25, 783.99].forEach((f, i) => {
      setTimeout(() => this.playTone(f, 0.2, "triangle", 0.075), i * 85);
    });
  }

  playWin() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      setTimeout(() => this.playTone(f, 0.28, "triangle", 0.09), i * 95);
    });
  }

  playLose() {
    [349.23, 311.13, 261.63].forEach((f, i) => {
      setTimeout(() => this.playTone(f, 0.24, "sawtooth", 0.04), i * 115);
    });
  }

  playDraw() {
    [440, 440, 523.25].forEach((f, i) => {
      setTimeout(() => this.playTone(f, 0.16, "sine", 0.06), i * 110);
    });
  }

  playTick() {
    this.playTone(880, 0.045, "square", 0.025);
  }
}

export const audio = new AudioEngine();
