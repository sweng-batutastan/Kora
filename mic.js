// Ses işleme. Ayrı bir iş parçacığında çalışır, ekran takılsa bile ses kesilmez.
// Mikrofon: sesi 16.000 Hz'e indirir, 40 ms'lik parçalar hâlinde verir.
class KoraMic extends AudioWorkletProcessor {
  constructor() { super(); this.step = sampleRate / 16000; this.sum = 0; this.n = 0; this.next = this.step; this.at = 0; this.out = new Int16Array(640); this.k = 0; this.power = 0; }
  process([input]) {
    const a = input[0];
    if (!a) return true;
    for (let i = 0; i < a.length; i++) {
      this.sum += a[i]; this.n++; this.at++;
      if (this.at < this.next) continue;
      const v = Math.max(-1, Math.min(1, this.sum / this.n)); // aradaki örneklerin ortalaması
      this.next += this.step; this.sum = this.n = 0;
      this.power += v * v; this.out[this.k++] = v * 32767;
      if (this.k === 640) {
        this.port.postMessage({ pcm: this.out.buffer, level: Math.sqrt(this.power / 640) }, [this.out.buffer]);
        this.out = new Int16Array(640); this.k = this.power = 0; this.next -= this.at; this.at = 0;
      }
    }
    return true;
  }
}
// Hoparlör: 24.000 Hz gelen parçaları aralıksız çalar. Söz kesilince kalanını kısarak susar
class KoraSpeaker extends AudioWorkletProcessor {
  constructor() {
    super(); this.list = []; this.pos = 0; this.step = 24000 / sampleRate; this.prev = 0; this.gain = 0; this.held = 0; this.stop = false; this.on = false; this.power = 0; this.count = 0;
    this.port.onmessage = ({ data }) => { if (data === "clear") this.stop = true; else { if (this.stop) { this.list = []; this.pos = 0; this.stop = false; } this.list.push(new Int16Array(data)); this.held += data.byteLength / 2; } };
  }
  process(_, [output]) {
    const out = output[0];
    if (!this.on && (this.held > 2400 || (this.held && ++this.idle > 40))) this.on = true; // 0,1 sn biriksin ki başta takılmasın
    for (let i = 0; i < out.length; i++) {
      const list = this.list;
      this.gain += ((this.on && !this.stop ? 1 : 0) - this.gain) * 0.01;
      let v = 0;
      if (this.on && list.length) {
        const k = Math.floor(this.pos), a = list[0][k], b = k + 1 < list[0].length ? list[0][k + 1] : list[1] ? list[1][0] : a;
        v = ((a + (b - a) * (this.pos - k)) / 32768) * this.gain;
        this.pos += this.step;
        while (list.length && this.pos >= list[0].length) { this.pos -= list[0].length; this.held -= list[0].length; list.shift(); }
      }
      if (this.stop && this.gain < 0.02) { this.list = []; this.pos = this.held = 0; this.stop = false; this.on = false; this.port.postMessage({ end: true }); }
      else if (this.on && !this.list.length) { this.on = false; this.pos = this.held = this.idle = 0; this.port.postMessage({ end: true }); }
      out[i] = v; this.power += v * v;
    }
    for (let c = 1; c < output.length; c++) output[c].set(out);
    this.count += out.length;
    if (this.count >= 1024) { this.port.postMessage({ level: Math.sqrt(this.power / this.count) }); this.power = this.count = 0; }
    return true;
  }
}
KoraSpeaker.prototype.idle = 0;
registerProcessor("kora-mic", KoraMic);
registerProcessor("kora-speaker", KoraSpeaker);
