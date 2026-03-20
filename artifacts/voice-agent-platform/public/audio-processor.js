class AudioProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = [];
    this.CHUNK_SIZE = 4096;
  }

  process(inputs) {
    const input = inputs[0][0];
    if (!input) return true;

    for (let i = 0; i < input.length; i++) {
      this.buffer.push(input[i]);
    }

    while (this.buffer.length >= this.CHUNK_SIZE) {
      const chunk = new Float32Array(this.buffer.splice(0, this.CHUNK_SIZE));

      let sum = 0;
      for (let i = 0; i < chunk.length; i++) {
        sum += chunk[i] * chunk[i];
      }
      const rms = Math.sqrt(sum / chunk.length);

      this.port.postMessage({ pcmData: chunk, rms });
    }

    return true;
  }
}

registerProcessor('audio-processor', AudioProcessor);
