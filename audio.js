import { zoneWeights } from './zones.js';

// Dört bölge için döngüye giren ses dosyaları. Dosya yoksa o bölge sessiz kalır, sayfa bozulmaz.
// Kendi seslerini kullanmak için audio/ klasöründeki dosyaları aynı adla değiştirmen yeterli.
const NAMES = ['mentol', 'narenciye', 'chakra', 'pitta'];
// Her bölge için sırayla bu uzantılar denenir; ilk bulunan kullanılır.
// Kendi dosyanı audio/ klasörüne mentol.mp3 gibi yüklersen, hazır .wav yerine o çalar.
const EXTENSIONS = ['mp3', 'ogg', 'm4a', 'wav'];

export class ScentAudio {
  constructor() {
    this.urls = NAMES.map((name) => EXTENSIONS.map((ext) => new URL(`../audio/${name}.${ext}`, import.meta.url).href));
    this.ctx = null;
    this.master = null;
    this.zoneGains = [];
    this.loaded = [false, false, false, false];
    this.started = false;
    this.starting = null;
    this.enabled = true;
    this.masterLevel = 0.9;
  }

  // Tarayıcılar sesi ancak bir tıklama / dokunuştan sonra başlatır; bu yüzden bir kullanıcı eyleminde çağır.
  start() {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
      return this.starting;
    }
    this.started = true;
    this.starting = this._init();
    return this.starting;
  }

  async _init() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;

    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(this.ctx.destination);
    if (this.ctx.state === 'suspended') await this.ctx.resume().catch(() => {});

    const buffers = await Promise.all(this.urls.map((url) => this._load(url)));
    const startAt = this.ctx.currentTime + 0.1;

    buffers.forEach((buffer, i) => {
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      gain.connect(this.master);
      this.zoneGains[i] = gain;
      if (!buffer) return;

      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(gain);
      source.start(startAt);
      this.loaded[i] = true;
    });

    this.setEnabled(this.enabled);
  }

  async _load(urls) {
    for (const url of urls) {
      try {
        const response = await fetch(url);
        if (!response.ok) continue;
        const data = await response.arrayBuffer();
        return await new Promise((resolve, reject) => this.ctx.decodeAudioData(data, resolve, reject));
      } catch (err) {
        console.warn('Ses dosyası okunamadı:', url, err.message);
      }
    }
    console.warn('Bu bölge için ses dosyası bulunamadı:', urls[0]);
    return null;
  }

  setEnabled(on) {
    this.enabled = on;
    if (!this.ctx || !this.master) return;
    this.master.gain.setTargetAtTime(on ? this.masterLevel : 0, this.ctx.currentTime, 0.15);
  }

  toggle() {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  // Oyuncunun model üzerindeki Z konumuna göre bölge seslerini birbirine karıştırır.
  update(playerZ) {
    if (!this.ctx || !this.zoneGains.length) return;
    const weights = zoneWeights(playerZ);
    weights.forEach((w, i) => {
      const gain = this.zoneGains[i];
      if (!gain) return;
      // Eşit güç geçişi: iki ses birbirine karışırken toplam yükseklik sabit kalır
      gain.gain.setTargetAtTime(Math.sqrt(w), this.ctx.currentTime, 0.3);
    });
  }

  get statusText() {
    if (!this.started) return 'Ses: başlamak için dokun';
    if (!this.enabled) return 'Ses: Kapalı';
    const count = this.loaded.filter(Boolean).length;
    if (!this.ctx) return 'Ses: desteklenmiyor';
    return count === 0 ? 'Ses: dosya yok' : 'Ses: Açık';
  }
}
