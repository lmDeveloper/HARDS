// Cinematic Wizarding World Sound Engine (Great Hall Stereo Reverb + Celesta + Harp + Warm Strings)
class MagicSoundFX {
  constructor() {
    this.enabled = true;
    this.bgmEnabled = true;
    this.voiceEnabled = true;
    this.ctx = null;
    this.master = null;
    this.reverb = null;
    this.dryGain = null;
    this.wetGain = null;
    this.bgmTimer = null;
    this.bgmFaction = 'hogwarts';
    this.bgmStep = 0;
    this.currentVoiceAudio = null;
    this.customBgmAudio = null;
    this._bgmWanted = false;
    this._unlockBound = false;
  }

  _bindGestureUnlock() {
    if (this._unlockBound || typeof window === 'undefined') return;
    this._unlockBound = true;
    const tryResume = () => {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (this._bgmWanted && this.enabled && this.bgmEnabled && this.customBgmAudio && this.customBgmAudio.paused) {
        this.customBgmAudio.play().catch(() => {});
      }
    };
    window.addEventListener('pointerdown', tryResume, { passive: true });
    window.addEventListener('touchend', tryResume, { passive: true });
    window.addEventListener('click', tryResume, { passive: true });
  }

  _ensureCtx() {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      // Master compressor to keep everything silky-smooth and never harsh
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 18;
      comp.ratio.value = 4;
      comp.attack.value = 0.005;
      comp.release.value = 0.2;

      const masterGain = this.ctx.createGain();
      masterGain.gain.value = 0.85;
      comp.connect(masterGain);
      masterGain.connect(this.ctx.destination);
      this.master = comp;

      // Dry / Wet bus for lush Great Hall cathedral reverb
      this.dryGain = this.ctx.createGain();
      this.dryGain.gain.value = 0.72;
      this.dryGain.connect(this.master);

      this.reverb = this.ctx.createConvolver();
      this.reverb.buffer = this._createHallImpulse(2.1, 2.6);
      this.wetGain = this.ctx.createGain();
      this.wetGain.gain.value = 0.52;
      this.reverb.connect(this.wetGain);
      this.wetGain.connect(this.master);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  // Generate a warm, velvety Great Hall stereo reverb impulse response
  _createHallImpulse(durationSec = 2.1, decay = 2.6) {
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * durationSec);
    const buf = this.ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, decay);
        const white = (Math.random() * 2 - 1) * env;
        // One-pole low-pass for warm stone-hall acoustics (no metallic hiss)
        lp = lp * 0.78 + white * 0.22;
        data[i] = lp;
      }
    }
    return buf;
  }

  // Authentic Celesta / Music-Box Bell (inspired by Hedwig's Theme)
  _playCelesta(freq, startOffset, duration = 1.15, volume = 0.14) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + startOffset;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3400, now);
    filter.frequency.exponentialRampToValueAtTime(1200, now + duration);
    filter.connect(this.dryGain);
    filter.connect(this.reverb);

    // Warm fundamental + slight chorus detune for rich acoustic shimmer
    const partials = [
      { mult: 1.0, detune: -2, gain: volume, type: 'sine', dur: duration },
      { mult: 1.0, detune: +2, gain: volume * 0.55, type: 'sine', dur: duration * 0.95 },
      { mult: 2.0, detune: 0, gain: volume * 0.22, type: 'sine', dur: duration * 0.55 },
      { mult: 3.0, detune: 0, gain: volume * 0.07, type: 'triangle', dur: duration * 0.28 }
    ];

    for (const p of partials) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = p.type;
      osc.frequency.setValueAtTime(freq * p.mult, now);
      osc.detune.setValueAtTime(p.detune, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(p.gain, now + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0002, now + p.dur);
      osc.connect(g);
      g.connect(filter);
      osc.start(now);
      osc.stop(now + p.dur + 0.04);
    }
  }

  // Concert Harp pluck (silky, round, luminous)
  _playHarp(freq, startOffset, duration = 1.2, volume = 0.11) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + startOffset;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2800, now);
    filter.frequency.exponentialRampToValueAtTime(680, now + duration);
    filter.connect(this.dryGain);
    filter.connect(this.reverb);

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(volume, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0002, now + duration);
    osc.connect(g);
    g.connect(filter);
    osc.start(now);
    osc.stop(now + duration + 0.04);
  }

  // Velvety Orchestral String Pad swell
  _playStringPad(freqs, startOffset, duration = 1.4, volume = 0.055) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + startOffset;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1050, now);
    filter.connect(this.reverb);
    filter.connect(this.dryGain);

    for (const f of freqs) {
      for (const det of [-6, 6]) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, now);
        osc.detune.setValueAtTime(det, now);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(volume / freqs.length, now + 0.16);
        g.gain.exponentialRampToValueAtTime(0.0002, now + duration);
        osc.connect(g);
        g.connect(filter);
        osc.start(now);
        osc.stop(now + duration + 0.05);
      }
    }
  }

  // ==================== 1. 单位部署音效（霍格沃茨主题钢片琴 vs 布斯巴顿水晶竖琴） ====================
  playDeploy(unit) {
    if (!this.enabled) return;
    const isBB = unit.faction === 'beauxbatons';

    if (isBB) {
      // Beauxbatons: Dreamy French Impressionist Harp + Celesta (Dmaj9 waltz)
      this._playStringPad([293.66, 369.99, 440.0], 0, 1.35, 0.06); // D4 F#4 A4
      const melody = [
        { f: 587.33, t: 0.00 }, // D5
        { f: 739.99, t: 0.09 }, // F#5
        { f: 880.00, t: 0.18 }, // A5
        { f: 1108.73, t: 0.27 }, // C#6
        { f: 1318.51, t: 0.38 }  // E6
      ];
      melody.forEach(n => this._playHarp(n.f, n.t, 1.15, 0.11));
      this._playCelesta(1318.51, 0.38, 1.3, 0.1);
    } else {
      // Hogwarts: Enchanted Celesta Waltz inspired by Hedwig's Theme (B4 -> E5 -> G5 -> F#5 -> E5)
      this._playStringPad([246.94, 329.63, 392.0], 0.02, 1.45, 0.065); // B3 E4 G4 warm strings
      const motif = [
        { f: 493.88, t: 0.00, v: 0.12 }, // B4
        { f: 659.25, t: 0.12, v: 0.14 }, // E5
        { f: 783.99, t: 0.26, v: 0.13 }, // G5
        { f: 739.99, t: 0.36, v: 0.12 }, // F#5
        { f: 659.25, t: 0.48, v: 0.14 }  // E5
      ];
      motif.forEach(n => this._playCelesta(n.f, n.t, 1.1, n.v));
    }

    // Subtle high crystal sparkle for special keywords
    const kws = unit.keywords || [];
    if (kws.includes('illusion')) {
      this._playCelesta(1567.98, 0.44, 1.2, 0.075); // G6 shimmer
    } else if (kws.includes('flying')) {
      this._playHarp(1174.66, 0.42, 0.9, 0.07); // D6 airy chime
    }
  }

  // ==================== 2. 指令施法音效（璀璨利底亚竖琴魔法扫弦 + 圣辉和弦） ====================
  playSpell() {
    if (!this.enabled) return;
    // Lush E-Lydian harp sweep (magical, uplifting, cinematic)
    const sweep = [329.63, 415.30, 493.88, 622.25, 739.99, 830.61, 987.77, 1244.51];
    sweep.forEach((f, i) => this._playHarp(f, i * 0.048, 1.1, 0.095));
    this._playCelesta(1479.98, 0.36, 1.35, 0.11); // F#6 radiant top sparkle
    this._playStringPad([329.63, 493.88, 622.25], 0.14, 1.35, 0.06);
  }

  // ==================== 3. 单位被消灭音效（唯美空灵的下行星光消散八音盒） ====================
  playDeath() {
    if (!this.enabled) return;
    const cadence = [
      { f: 987.77, t: 0.00 }, // B5
      { f: 880.00, t: 0.09 }, // A5
      { f: 783.99, t: 0.19 }, // G5
      { f: 739.99, t: 0.29 }, // F#5
      { f: 659.25, t: 0.41 }  // E5
    ];
    cadence.forEach(n => this._playCelesta(n.f, n.t, 1.25, 0.095));
    this._playStringPad([246.94, 329.63], 0.1, 1.3, 0.045);
  }

  // ==================== 4. 攻击 / 移动 / 幻术 / 反制 / 回合 ====================
  playAttack() {
    if (!this.enabled) return;
    this._playHarp(659.25, 0, 0.45, 0.11);
    this._playCelesta(987.77, 0.05, 0.6, 0.1);
    this._playHarp(493.88, 0.1, 0.55, 0.09);
  }

  // Crisp magical hit / hurt impact sound when a unit or HQ takes damage
  playHit(amount = 2, isHQ = false) {
    if (!this.enabled) return;
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + 0.08; // slight delay after attack launch so hit lands naturally

    // 1. Tactile low-mid impact thud (heavier for HQ or big hits)
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    const startF = isHQ ? 145 : 210;
    const endF = isHQ ? 42 : 68;
    osc.frequency.setValueAtTime(startF, now);
    osc.frequency.exponentialRampToValueAtTime(endF, now + 0.18);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(Math.min(0.24, 0.13 + amount * 0.018), now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0005, now + (isHQ ? 0.34 : 0.22));
    osc.connect(g);
    g.connect(this.dryGain);
    g.connect(this.reverb);
    osc.start(now);
    osc.stop(now + 0.38);

    // 2. Magical spark / shield crackle noise burst
    const dur = isHQ ? 0.24 : 0.15;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.2);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(isHQ ? 950 : 1500, now);
    bp.Q.value = 1.4;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.11, now);
    ng.gain.exponentialRampToValueAtTime(0.0008, now + dur);
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(this.dryGain);
    ng.connect(this.reverb);
    noise.start(now);

    // 3. Subtle descending hurt recoil chime (minor 2nd drop for "ouch" feel)
    this._playCelesta(isHQ ? 311.13 : 466.16, 0.09, 0.28, 0.065);
    this._playCelesta(isHQ ? 293.66 : 440.0, 0.16, 0.35, 0.055);
  }

  playIllusion() {
    if (!this.enabled) return;
    // Mysterious shimmering whole-tone celesta flourish
    [659.25, 739.99, 830.61, 987.77, 1318.51].forEach((f, i) => this._playCelesta(f, i * 0.065, 1.15, 0.1));
    this._playStringPad([329.63, 415.30, 523.25], 0.05, 1.3, 0.055);
  }

  playCounter() {
    if (!this.enabled) return;
    [493.88, 659.25, 987.77, 1174.66].forEach((f, i) => this._playCelesta(f, i * 0.06, 0.95, 0.1));
  }

  playMove() {
    if (!this.enabled) return;
    this._playHarp(587.33, 0, 0.42, 0.075);
    this._playHarp(783.99, 0.06, 0.48, 0.07);
  }

  playTurnStart() {
    if (!this.enabled) return;
    this._playCelesta(659.25, 0, 0.85, 0.09);
    this._playCelesta(783.99, 0.11, 0.95, 0.09);
    this._playCelesta(987.77, 0.22, 1.15, 0.1);
  }

  // ==================== 5. 角色出场白真人拟声配音（优先播放 Neural MP3） ====================
  speakQuote(unit) {
    if (!this.enabled || !this.voiceEnabled || !unit || !unit.quote) return;
    // Stop any previously playing voice line cleanly
    if (this.currentVoiceAudio) {
      try {
        this.currentVoiceAudio.pause();
        this.currentVoiceAudio.currentTime = 0;
      } catch (_) {}
    }

    const cardId = unit.cardId || unit.id;
    if (cardId) {
      const audio = new Audio(`assets/voices/${cardId}.mp3`);
      audio.volume = 0.92;
      this.currentVoiceAudio = audio;
      audio.play().catch(() => {
        // Fallback only if file missing or autoplay blocked
        this._speakFallback(unit);
      });
      return;
    }
    this._speakFallback(unit);
  }

  _speakFallback(unit) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(unit.quote);
      utter.lang = 'zh-CN';
      utter.pitch = unit.voicePitch || 1.0;
      utter.rate = unit.voiceRate || 1.02;
      utter.volume = 0.85;
      window.speechSynthesis.speak(utter);
    } catch (_) {}
  }

  // Soft Cinematic Timpani / Deep Orchestral Bass Drum for dramatic swells
  _playTimpani(freq = 82.41, startOffset = 0, duration = 0.85, volume = 0.14) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * 1.18, now);
    osc.frequency.exponentialRampToValueAtTime(freq, now + 0.09);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(volume, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0002, now + duration);
    osc.connect(g);
    g.connect(this.dryGain);
    g.connect(this.reverb);
    osc.start(now);
    osc.stop(now + duration + 0.04);
  }

  // Allow loading user's own local MP3/WAV movie theme to loop seamlessly
  setCustomBGM(url) {
    this.stopBGM();
    if (this.customBgmAudio) {
      this.customBgmAudio.pause();
      this.customBgmAudio = null;
    }
    const audio = new Audio(url);
    audio.loop = true;
    audio.preload = 'auto';
    audio.playsInline = true;
    audio.volume = 0.42;
    this.customBgmAudio = audio;
    this._bgmWanted = true;
    this._bindGestureUnlock();
    if (this.enabled && this.bgmEnabled) {
      audio.play().catch(() => {});
    }
  }

  // ==================== 6. 游戏过程循环背景音乐（默认播放 Hedwig's Theme 原声） ====================
  startBGM(faction = 'hogwarts') {
    this.bgmFaction = faction;
    this._bgmWanted = true;
    this._bindGestureUnlock();
    if (!this.enabled || !this.bgmEnabled) return;

    // Auto-load Hedwig's Theme BGM as the default looping game music
    if (!this.customBgmAudio) {
      const audio = new Audio('assets/bgm_hedwig.m4a');
      audio.loop = true;
      audio.preload = 'auto';
      audio.playsInline = true;
      audio.volume = 0.42;
      this.customBgmAudio = audio;
    }
    if (this.customBgmAudio.paused) {
      this.customBgmAudio.play().catch(() => {});
    }
  }

  stopBGM() {
    this._bgmWanted = false;
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    if (this.customBgmAudio) {
      this.customBgmAudio.pause();
    }
  }
}

window.MagicSoundFX = MagicSoundFX;
