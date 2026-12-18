// Ultra-lightweight Web Audio API synthesizer for Ludo and Monopoly events
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

window.AudioSettings = {
  master: 0.8,
  dice: 0.9,
  fanfare: 0.75,
  muted: false,
  load() {
    try {
      const saved = JSON.parse(localStorage.getItem('game_audio_settings') || '{}');
      if (saved.master !== undefined) this.master = Math.max(0, Math.min(1, saved.master / 100));
      if (saved.dice !== undefined) this.dice = Math.max(0, Math.min(1, saved.dice / 100));
      if (saved.fanfare !== undefined) this.fanfare = Math.max(0, Math.min(1, saved.fanfare / 100));
      if (saved.muted !== undefined) this.muted = !!saved.muted;
    } catch(e) {}
  }
};
window.AudioSettings.load();

// Master compressor to keep everything smooth
const masterCompressor = audioCtx.createDynamicsCompressor();
masterCompressor.connect(audioCtx.destination);
masterCompressor.threshold.value = -24;
masterCompressor.knee.value = 30;
masterCompressor.ratio.value = 12;
masterCompressor.attack.value = 0.003;
masterCompressor.release.value = 0.25;

function playSmoothTone(freq, type, duration, vol = 0.1, category = 'fanfare') {
  if (window.AudioSettings.muted) return;
  const factor = window.AudioSettings.master * (category === 'dice' ? window.AudioSettings.dice : window.AudioSettings.fanfare);
  const effectiveVol = vol * factor;
  if (effectiveVol <= 0.0001) return;

  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  const filter = audioCtx.createBiquadFilter();
  
  osc.type = type;
  osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
  
  filter.type = 'lowpass';
  filter.frequency.value = 800; // Cut off sharp highs
  
  gain.gain.setValueAtTime(0, audioCtx.currentTime); 
  gain.gain.linearRampToValueAtTime(effectiveVol, audioCtx.currentTime + Math.min(0.08, duration/2));
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
  
  osc.connect(filter);
  filter.connect(gain);
  gain.connect(masterCompressor);
  
  osc.start();
  osc.stop(audioCtx.currentTime + duration);
}

// Function to play a soft percussive noise (for dice)
function playSoftNoise(duration, vol, category = 'dice') {
  if (window.AudioSettings.muted) return;
  const factor = window.AudioSettings.master * (category === 'dice' ? window.AudioSettings.dice : window.AudioSettings.fanfare);
  const effectiveVol = vol * factor;
  if (effectiveVol <= 0.0001) return;

  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  const bufferSize = Math.floor(audioCtx.sampleRate * duration);
  const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  
  const noiseSource = audioCtx.createBufferSource();
  noiseSource.buffer = buffer;
  
  const filter = audioCtx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 400; // Low, hollow wooden sound
  filter.Q.value = 1.5;
  
  const gain = audioCtx.createGain();
  gain.gain.setValueAtTime(0, audioCtx.currentTime);
  gain.gain.linearRampToValueAtTime(effectiveVol, audioCtx.currentTime + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
  
  noiseSource.connect(filter);
  filter.connect(gain);
  gain.connect(masterCompressor);
  
  noiseSource.start();
}

// Function to play a realistic physical die/pawn collision on wooden board with felt damping
function playRealisticDieImpact(pitch = 360, vol = 0.28, brightness = 1200) {
  if (window.AudioSettings.muted) return;
  const factor = window.AudioSettings.master * window.AudioSettings.dice;
  const effectiveVol = vol * factor;
  if (effectiveVol <= 0.0001) return;

  try {
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    const now = audioCtx.currentTime;

    // 1. Resonant wood/felt body thump (warm sine with natural pitch drop)
    const bodyOsc = audioCtx.createOscillator();
    const bodyGain = audioCtx.createGain();
    const bodyFilter = audioCtx.createBiquadFilter();

    bodyOsc.type = 'sine';
    bodyOsc.frequency.setValueAtTime(pitch, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(Math.max(80, pitch * 0.45), now + 0.038);

    bodyFilter.type = 'lowpass';
    bodyFilter.frequency.setValueAtTime(650, now);

    bodyGain.gain.setValueAtTime(effectiveVol * 0.85, now);
    bodyGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.04);

    bodyOsc.connect(bodyFilter);
    bodyFilter.connect(bodyGain);
    bodyGain.connect(masterCompressor);

    bodyOsc.start(now);
    bodyOsc.stop(now + 0.045);

    // 2. High-damped acoustic edge click (filtered pink/random noise for tactile texture)
    const clickDuration = 0.018;
    const sampleCount = Math.floor(audioCtx.sampleRate * clickDuration);
    const buffer = audioCtx.createBuffer(1, sampleCount, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.25));
    }

    const clickSource = audioCtx.createBufferSource();
    clickSource.buffer = buffer;

    const clickFilter = audioCtx.createBiquadFilter();
    clickFilter.type = 'bandpass';
    clickFilter.frequency.setValueAtTime(brightness, now);
    clickFilter.Q.setValueAtTime(2.2, now);

    const clickGain = audioCtx.createGain();
    clickGain.gain.setValueAtTime(effectiveVol * 0.7, now);
    clickGain.gain.exponentialRampToValueAtTime(0.0005, now + clickDuration);

    clickSource.connect(clickFilter);
    clickFilter.connect(clickGain);
    clickGain.connect(masterCompressor);

    clickSource.start(now);
    clickSource.stop(now + clickDuration + 0.005);
  } catch (e) {}
}

const unlockAudio = () => {
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
};
window.addEventListener('click', unlockAudio, { passive: true });
window.addEventListener('touchstart', unlockAudio, { passive: true });
window.addEventListener('pointerdown', unlockAudio, { passive: true });
window.addEventListener('keydown', unlockAudio, { passive: true });

window.SoundFX = {
  rollDice: () => {
    try {
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      if (window.AudioSettings.muted) return;

      // Realistic physical deceleration of tumbling bounces (~480ms):
      // Initial toss -> tumbling bounces -> edge wobble -> soft settling double-tap
      const bounces = [
        { t: 0,   vol: 0.36, pitch: 420, bright: 1500 },
        { t: 45,  vol: 0.30, pitch: 380, bright: 1400 },
        { t: 95,  vol: 0.26, pitch: 440, bright: 1450 },
        { t: 155, vol: 0.22, pitch: 390, bright: 1300 },
        { t: 225, vol: 0.18, pitch: 420, bright: 1200 },
        { t: 305, vol: 0.14, pitch: 370, bright: 1100 },
        { t: 390, vol: 0.11, pitch: 340, bright: 1000 },
        { t: 450, vol: 0.08, pitch: 320, bright: 920  },
        { t: 475, vol: 0.05, pitch: 310, bright: 880  }
      ];

      bounces.forEach(b => {
        const jitterTime = Math.max(0, b.t + (Math.random() * 6 - 3));
        const jitterPitch = b.pitch + (Math.random() * 26 - 13);
        setTimeout(() => {
          playRealisticDieImpact(jitterPitch, b.vol, b.bright);
        }, jitterTime);
      });
    } catch (e) {}
  },

  hop: () => {
    // Soft, tactile wooden pawn step onto board tile (smooth navigation)
    try {
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      if (window.AudioSettings.muted) return;
      const factor = window.AudioSettings.master * window.AudioSettings.dice;
      const effectiveVol = 0.055 * factor;
      if (effectiveVol <= 0.0001) return;

      const now = audioCtx.currentTime;

      // Resonant body tap
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      const filter = audioCtx.createBiquadFilter();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(160, now + 0.045);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(750, now);

      gain.gain.setValueAtTime(effectiveVol, now);
      gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.048);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(masterCompressor);

      osc.start(now);
      osc.stop(now + 0.05);

      // Delicate felt landing tap
      playRealisticDieImpact(380, 0.04, 1100);
    } catch (e) {}
  },

  navClick: () => {
    // Smooth, modern tactile navigation haptic tap
    try {
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      if (window.AudioSettings.muted) return;
      const factor = window.AudioSettings.master * window.AudioSettings.fanfare;
      const effectiveVol = 0.04 * factor;
      if (effectiveVol <= 0.0001) return;

      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(980, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.028);

      gain.gain.setValueAtTime(effectiveVol, now);
      gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.03);

      osc.connect(gain);
      gain.connect(masterCompressor);

      osc.start(now);
      osc.stop(now + 0.032);
    } catch (e) {}
  },

  navigate: () => {
    if (window.SoundFX && window.SoundFX.navClick) {
      window.SoundFX.navClick();
    }
  },

  cash: () => {
    // Crisp coins / transaction chime
    try {
      playSmoothTone(987.77, 'sine', 0.12, 0.2); // B5
      setTimeout(() => playSmoothTone(1318.51, 'sine', 0.22, 0.22), 80); // E6
    } catch (e) {}
  },
  jail: () => {
    // Heavy jail cell bar clang
    try {
      playSmoothTone(120, 'sawtooth', 0.45, 0.3);
      setTimeout(() => playSmoothTone(85, 'sawtooth', 0.55, 0.35), 140);
    } catch (e) {}
  },
  card: () => {
    // Card draw flutter
    try {
      playSmoothTone(587.33, 'triangle', 0.1, 0.15);
      setTimeout(() => playSmoothTone(880, 'triangle', 0.16, 0.18), 70);
    } catch (e) {}
  },
  moveToken: () => {
    if (window.SoundFX && window.SoundFX.hop) {
      window.SoundFX.hop();
    } else {
      playSmoothTone(350, 'sine', 0.14, 0.025);
    }
  },
  captureToken: () => {
    playSmoothTone(200, 'sine', 0.3, 0.15);
    setTimeout(() => playSmoothTone(150, 'sine', 0.4, 0.15), 150);
  },
  homeToken: () => {
    playSmoothTone(523.25, 'sine', 0.5, 0.1);
    setTimeout(() => playSmoothTone(659.25, 'sine', 0.5, 0.1), 200);
    setTimeout(() => playSmoothTone(783.99, 'sine', 0.8, 0.15), 400);
  },
  turnChange: () => {
    // Silenced
  },
  winGame: () => {
    [523.25, 659.25, 783.99, 1046.50].forEach((f, i) => {
      setTimeout(() => playSmoothTone(f, 'sine', 0.8, 0.15), i * 300);
    });
  }
};
