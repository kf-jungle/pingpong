// 수신 창에 마이크나 시스템 루프백을 요청하는 경로를 두지 않는다.
export class Capture {
  constructor(send, fail, devices = navigator.mediaDevices) {
    this.send = send;
    this.fail = fail;
    this.devices = devices;
    this.deviceChanged = () => this.abort("DEVICE");
    this.closed = false;
  }
  abort(code) {
    if (!this.closed) this.fail(code);
  }
  async open(mediaId) {
    this.devices.addEventListener("devicechange", this.deviceChanged);
    try {
      const stream = await this.devices.getUserMedia({
        video: false,
        audio: {
          mandatory: { chromeMediaSource: "tab", chromeMediaSourceId: mediaId },
        },
      });
      if (this.closed) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      this.stream = stream;
      const [track] = stream.getAudioTracks();
      if (stream.getTracks().length !== 1 || track?.readyState !== "live")
        return this.abort("CAPTURE");
      track.onended = () => this.abort("CAPTURE");
      track.onmute = () => this.abort("CAPTURE");
      const context = new AudioContext({
        sampleRate: 16000,
        sinkId: { type: "none" },
      });
      this.context = context;
      await context.audioWorklet.addModule("./worklet.js");
      if (this.closed) return;
      this.node = new AudioWorkletNode(context, "receiver-input", {
        numberOfOutputs: 0,
        channelCount: 1,
        channelCountMode: "explicit",
      });
      this.node.onprocessorerror = () => this.abort("CAPTURE");
      this.node.port.onmessage = ({ data: { frame, endFrame } }) => {
        if (this.closed) return;
        // 패널의 이벤트 처리가 밀려도 캡처 시각을 새로 찍어 오래된 지시를 숨기지 않는다.
        const lag = Math.max(0, context.currentTime * 1000 - endFrame / 16);
        if (!Number.isFinite(lag) || lag >= 2000) return this.abort("STALLED");
        this.send(frame, performance.now() - lag);
      };
      this.input = context.createMediaStreamSource(stream);
      this.input.connect(this.node);
      await context.resume();
      if (context.state !== "running" || context.sampleRate !== 16000)
        this.abort("CAPTURE");
    } catch {
      this.abort("CAPTURE");
    }
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    this.devices.removeEventListener("devicechange", this.deviceChanged);
    this.stream?.getTracks().forEach((track) => track.stop());
    this.input?.disconnect();
    this.node?.port.close();
    if (this.context && this.context.state !== "closed")
      void this.context.close();
  }
}

export function localVoice(voices, target) {
  const matches = voices.filter(
    (voice) => voice.localService && voice.lang.split(/[-_]/)[0] === target,
  );
  return matches.find((voice) => voice.default) ?? matches[0];
}

export class Reader {
  constructor(
    voice,
    started,
    fail,
    synthesis = window.speechSynthesis,
    skipped,
  ) {
    this.synthesis = synthesis;
    this.voice = voice;
    this.started = started;
    this.fail = fail;
    this.skipped = skipped;
    this.queue = [];
    this.closed = false;
  }
  enqueue(item) {
    if (this.closed) return;
    if (this.queue.length >= 2) {
      if (!this.skipped) return this.fail("STALLED");
      this.skipped(this.queue.shift());
    }
    this.queue.push(item);
    this.next();
  }
  next() {
    if (this.closed || this.current || !this.queue.length) return;
    // 합성기가 아직 받지 않은 항목만 포기할 수 있다. 재생 장치나 합성기
    // 자체의 오류는 계속 세션 전체를 닫는다.
    while (
      this.queue.length &&
      performance.now() - this.queue[0].ended >= 2000
    ) {
      if (!this.skipped) return this.fail("STALLED");
      this.skipped(this.queue.shift());
    }
    if (this.closed || !this.queue.length) return;
    const item = this.queue.shift();
    const voice = this.synthesis
      .getVoices()
      .find(
        (v) =>
          v.localService &&
          v.voiceURI === this.voice.voiceURI &&
          v.lang === this.voice.lang,
      );
    if (!voice) return this.fail("VOICE");
    const speech = new SpeechSynthesisUtterance(item.text);
    let began = false;
    this.current = speech;
    speech.voice = voice;
    speech.lang = voice.lang;
    speech.rate = 1.12;
    const failed = () => {
      if (!this.closed && this.current === speech) this.fail("AUDIO");
    };
    this.timer = setTimeout(
      failed,
      Math.min(1800, Math.max(1, item.ended + 2000 - performance.now())),
    );
    speech.onstart = () => {
      if (this.closed || this.current !== speech || began) return;
      if (performance.now() - item.ended > 2000) return this.fail("STALLED");
      began = true;
      clearTimeout(this.timer);
      this.timer = setTimeout(failed, 20000);
      this.started(item, Math.round(performance.now() - item.ended));
    };
    speech.onerror = failed;
    speech.onend = () => {
      if (this.closed || this.current !== speech) return;
      // Chromium이 출력 없이 종료만 알린 경우 성공으로 집계하거나 다음 음성을 넘기지 않는다.
      if (!began) return failed();
      clearTimeout(this.timer);
      this.current = null;
      this.next();
    };
    try {
      this.synthesis.speak(speech);
    } catch {
      failed();
    }
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    this.queue.length = 0;
    this.current = null;
    clearTimeout(this.timer);
    this.synthesis.cancel();
  }
}
