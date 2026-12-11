import { APP_STATE, getSoundVolume } from './core.js';
import { showToast } from './ui_helpers.js';

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGainNode = null;
    this.activeVoices = new Set();
    this.audioBuffers = new Map();
    this.renderedSynthWavCache = new Map();
  }

  init() {
    if (!this.ctx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioContextClass();
      this.masterGainNode = this.ctx.createGain();
      this.masterGainNode.gain.setValueAtTime(APP_STATE.masterVolume, this.ctx.currentTime);
      this.masterGainNode.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  setMasterVolume(val) {
    if (this.masterGainNode && this.ctx) {
      this.masterGainNode.gain.setTargetAtTime(val, this.ctx.currentTime, 0.02);
    }
  }

  updateStopButtonState() {
    const panicBtn = document.getElementById('panicStopBtn');
    if (!panicBtn) return;
    if (this.activeVoices.size > 0 || APP_STATE.routingMode === 'bot') {
      panicBtn.classList.add('is-active');
    } else {
      panicBtn.classList.remove('is-active');
    }
  }

  stopAll() {
    if (this.ctx) {
      const now = this.ctx.currentTime;
      this.activeVoices.forEach(voice => {
        try {
          if (voice.gainNode) {
            voice.gainNode.gain.cancelScheduledValues(now);
            voice.gainNode.gain.setValueAtTime(voice.gainNode.gain.value, now);
            voice.gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.03);
            setTimeout(() => {
              try {
                if (voice.sources) {
                  voice.sources.forEach(s => { try { s.stop(); } catch (e) {} });
                } else if (voice.source) {
                  voice.source.stop();
                }
              } catch (e) {}
            }, 40);
          } else if (voice.sources) {
            voice.sources.forEach(s => { try { s.stop(); } catch (e) {} });
          } else if (voice.source) {
            voice.source.stop();
          }
        } catch (e) {}
      });
      this.activeVoices.clear();
    }
    this.updateStopButtonState();
    document.querySelectorAll('.sound-btn').forEach(btn => btn.classList.remove('is-playing'));
  }

  async playSound(soundItem, onComplete) {
    this.init();

    if (!APP_STATE.stackMode) {
      this.stopAll();
    }

    const now = this.ctx.currentTime;
    const voiceGain = this.ctx.createGain();
    const soundVol = getSoundVolume(soundItem);
    voiceGain.gain.setValueAtTime(soundVol, now);
    voiceGain.connect(this.masterGainNode);

    let duration = 1.0;

    if (soundItem.isBuiltin && soundItem.synthType) {
      const synthSources = [];
      duration = this.playProceduralSound(this.ctx, soundItem.synthType, voiceGain, synthSources);

      const voiceRef = { sources: synthSources, gainNode: voiceGain };
      this.activeVoices.add(voiceRef);
      this.updateStopButtonState();

      setTimeout(() => {
        if (this.activeVoices.has(voiceRef)) {
          this.activeVoices.delete(voiceRef);
          this.updateStopButtonState();
        }
        if (onComplete) onComplete();
      }, duration * 1000);
    } else if (soundItem.audioData) {
      let buffer = this.audioBuffers.get(soundItem.id);
      if (!buffer) {
        try {
          const arrayBuf = await this.base64ToArrayBuffer(soundItem.audioData);
          buffer = await this.ctx.decodeAudioData(arrayBuf);
          this.audioBuffers.set(soundItem.id, buffer);
        } catch (err) {
          showToast('Failed to decode audio file', 'error');
          return;
        }
      }

      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(voiceGain);
      source.start(now);
      duration = buffer.duration;

      const voiceRef = { source, gainNode: voiceGain };
      this.activeVoices.add(voiceRef);
      this.updateStopButtonState();

      source.onended = () => {
        this.activeVoices.delete(voiceRef);
        this.updateStopButtonState();
        if (onComplete) onComplete();
      };
      return duration;
    }

    return duration;
  }

  getSynthDuration(type) {
    const durations = {
      airhorn: 0.9,
      bruh: 0.8,
      rimshot: 0.7,
      laser: 0.4,
      sad_trombone: 1.6,
      coin: 0.5,
      siren: 1.3,
      quack: 0.4,
      boing: 0.6,
      bassdrop: 1.4
    };
    return durations[type] || 1.0;
  }

  playProceduralSound(ctx, type, outGain, synthSources = []) {
    const now = ctx.currentTime;
    const length = this.getSynthDuration(type);

    switch (type) {
      case 'airhorn': {
        const blasts = [0, 0.22, 0.44];
        blasts.forEach(startOffset => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(470, now + startOffset);
          osc.frequency.exponentialRampToValueAtTime(460, now + startOffset + 0.16);

          gain.gain.setValueAtTime(0, now + startOffset);
          gain.gain.linearRampToValueAtTime(0.7, now + startOffset + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + 0.17);

          osc.connect(gain);
          gain.connect(outGain);
          osc.start(now + startOffset);
          osc.stop(now + startOffset + 0.18);
          synthSources.push(osc);
        });
        break;
      }
      case 'bruh': {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(140, now);
        osc.frequency.exponentialRampToValueAtTime(80, now + 0.5);
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(600, now);
        filter.frequency.exponentialRampToValueAtTime(250, now + 0.5);
        gain.gain.setValueAtTime(0.8, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(outGain);
        osc.start(now);
        osc.stop(now + 0.65);
        synthSources.push(osc);
        break;
      }
      case 'rimshot': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.setValueAtTime(160, now);
        osc.frequency.exponentialRampToValueAtTime(50, now + 0.12);
        gain.gain.setValueAtTime(0.9, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.12);
        osc.connect(gain);
        gain.connect(outGain);
        osc.start(now);
        osc.stop(now + 0.15);
        synthSources.push(osc);

        const bufferSize = Math.floor(ctx.sampleRate * 0.4);
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
        const noise = ctx.createBufferSource();
        noise.buffer = buffer;
        const noiseFilter = ctx.createBiquadFilter();
        noiseFilter.type = 'highpass';
        noiseFilter.frequency.value = 6000;
        const noiseGain = ctx.createGain();
        noiseGain.gain.setValueAtTime(0.6, now + 0.14);
        noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
        noise.connect(noiseFilter);
        noiseFilter.connect(noiseGain);
        noiseGain.connect(outGain);
        noise.start(now + 0.14);
        noise.stop(now + 0.55);
        synthSources.push(noise);
        break;
      }
      case 'laser': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(1200, now);
        osc.frequency.exponentialRampToValueAtTime(80, now + 0.3);
        gain.gain.setValueAtTime(0.6, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.32);
        osc.connect(gain);
        gain.connect(outGain);
        osc.start(now);
        osc.stop(now + 0.35);
        synthSources.push(osc);
        break;
      }
      case 'sad_trombone': {
        const notes = [293.66, 277.18, 261.63, 246.94];
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sawtooth';
          const t = now + idx * 0.35;
          osc.frequency.setValueAtTime(freq, t);
          if (idx === 3) osc.frequency.linearRampToValueAtTime(freq - 15, t + 0.4);
          gain.gain.setValueAtTime(0, t);
          gain.gain.linearRampToValueAtTime(0.4, t + 0.05);
          gain.gain.exponentialRampToValueAtTime(0.01, t + 0.32);
          osc.connect(gain);
          gain.connect(outGain);
          osc.start(t);
          osc.stop(t + 0.34);
          synthSources.push(osc);
        });
        break;
      }
      case 'coin': {
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gain = ctx.createGain();
        osc1.type = 'square';
        osc2.type = 'square';
        osc1.frequency.setValueAtTime(987.77, now);
        osc2.frequency.setValueAtTime(1318.51, now + 0.08);
        gain.gain.setValueAtTime(0.4, now);
        gain.gain.setValueAtTime(0.4, now + 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(outGain);
        osc1.start(now);
        osc1.stop(now + 0.08);
        osc2.start(now + 0.08);
        osc2.stop(now + 0.45);
        synthSources.push(osc1, osc2);
        break;
      }
      case 'siren': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(450, now);
        osc.frequency.linearRampToValueAtTime(900, now + 0.3);
        osc.frequency.linearRampToValueAtTime(450, now + 0.6);
        osc.frequency.linearRampToValueAtTime(900, now + 0.9);
        osc.frequency.linearRampToValueAtTime(450, now + 1.2);
        gain.gain.setValueAtTime(0.5, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 1.2);
        osc.connect(gain);
        gain.connect(outGain);
        osc.start(now);
        osc.stop(now + 1.25);
        synthSources.push(osc);
        break;
      }
      case 'quack': {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(350, now);
        osc.frequency.exponentialRampToValueAtTime(200, now + 0.3);
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1200, now);
        filter.Q.value = 4;
        gain.gain.setValueAtTime(0.8, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(outGain);
        osc.start(now);
        osc.stop(now + 0.32);
        synthSources.push(osc);
        break;
      }
      case 'boing': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(150, now);
        osc.frequency.exponentialRampToValueAtTime(600, now + 0.4);
        gain.gain.setValueAtTime(0.7, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.55);
        osc.connect(gain);
        gain.connect(outGain);
        osc.start(now);
        osc.stop(now + 0.58);
        synthSources.push(osc);
        break;
      }
      case 'bassdrop': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(120, now);
        osc.frequency.exponentialRampToValueAtTime(28, now + 1.2);
        gain.gain.setValueAtTime(1.0, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 1.3);
        osc.connect(gain);
        gain.connect(outGain);
        osc.start(now);
        osc.stop(now + 1.35);
        synthSources.push(osc);
        break;
      }
    }
    return length;
  }

  async renderBuiltinToWavDataUrl(synthType) {
    if (this.renderedSynthWavCache.has(synthType)) {
      return this.renderedSynthWavCache.get(synthType);
    }
    const sampleRate = 48000;
    const duration = this.getSynthDuration(synthType);
    const frameCount = Math.ceil(sampleRate * duration);
    const offlineCtx = new OfflineAudioContext(1, frameCount, sampleRate);
    this.playProceduralSound(offlineCtx, synthType, offlineCtx.destination, []);
    const renderedBuffer = await offlineCtx.startRendering();
    const wavDataUrl = this.audioBufferToWavDataUrl(renderedBuffer);
    this.renderedSynthWavCache.set(synthType, wavDataUrl);
    return wavDataUrl;
  }

  audioBufferToWavDataUrl(buffer) {
    const numChannels = buffer.numberOfChannels;
    const sampleRate = buffer.sampleRate;
    const length = buffer.length * numChannels * 2;
    const arrayBuffer = new ArrayBuffer(44 + length);
    const view = new DataView(arrayBuffer);

    const writeString = (offset, str) => {
      for (let i = 0; i < str.length; i++) {
        view.setUint8(offset + i, str.charCodeAt(i));
      }
    };

    writeString(0, 'RIFF');
    view.setUint32(4, 36 + length, true);
    writeString(8, 'WAVE');
    writeString(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * numChannels * 2, true);
    view.setUint16(32, numChannels * 2, true);
    view.setUint16(34, 16, true);
    writeString(36, 'data');
    view.setUint32(40, length, true);

    let offset = 44;
    const channelData = buffer.getChannelData(0);
    for (let i = 0; i < channelData.length; i++) {
      const sample = Math.max(-1, Math.min(1, channelData[i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7FFF, true);
      offset += 2;
    }

    const bytes = new Uint8Array(arrayBuffer);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    return 'data:audio/wav;base64,' + window.btoa(binary);
  }

  base64ToArrayBuffer(base64) {
    return new Promise((resolve, reject) => {
      try {
        const binaryString = window.atob(base64.split(',')[1] || base64);
        const len = binaryString.length;
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) {
          bytes[i] = binaryString.charCodeAt(i);
        }
        resolve(bytes.buffer);
      } catch (e) {
        reject(e);
      }
    });
  }
}

export const audio = new AudioEngine();
