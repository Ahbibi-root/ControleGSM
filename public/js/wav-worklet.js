// AudioWorkletProcessor : capture le flux audio du téléphone en mono (Float32)
// et l'envoie par blocs au thread principal, qui le convertit en WAV 16 bits.

class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const size = Number(options?.processorOptions?.chunkSize) || 4096;
    this._chunkSize = Math.max(512, size);
    this._buffer = new Float32Array(this._chunkSize);
    this._offset = 0;
    this._stopped = false;

    this.port.onmessage = (event) => {
      const msg = event.data || {};
      if (msg.type === 'flush') {
        this._flush();
        this.port.postMessage({ type: 'flushed' });
      } else if (msg.type === 'stop') {
        this._flush();
        this._stopped = true;
      }
    };
  }

  _flush() {
    if (this._offset > 0) {
      const out = this._buffer.slice(0, this._offset);
      this.port.postMessage({ type: 'chunk', samples: out }, [out.buffer]);
      this._offset = 0;
    }
  }

  process(inputs) {
    if (this._stopped) return false;
    const input = inputs[0];
    const channel = input && input[0];
    if (channel && channel.length) {
      for (let i = 0; i < channel.length; i += 1) {
        this._buffer[this._offset] = channel[i];
        this._offset += 1;
        if (this._offset >= this._chunkSize) {
          const out = this._buffer;
          this._buffer = new Float32Array(this._chunkSize);
          this._offset = 0;
          this.port.postMessage({ type: 'chunk', samples: out }, [out.buffer]);
        }
      }
    }
    return true;
  }
}

registerProcessor('pcm-capture-processor', PcmCaptureProcessor);
