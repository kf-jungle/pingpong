// 동의한 참가자 대신 로컬 WebRTC 두 피어로 음성 통화를 재현한다.
// 마이크 입력과 시그널링 서버는 사용하지 않는다.
async function connect() {
  const ctx = new AudioContext({ sampleRate: 48000 });
  const from = new RTCPeerConnection();
  const to = new RTCPeerConnection();
  const target = new Audio();
  target.autoplay = true;
  from.onicecandidate = (e) => {
    if (e.candidate) void to.addIceCandidate(e.candidate);
  };
  to.onicecandidate = (e) => {
    if (e.candidate) void from.addIceCandidate(e.candidate);
  };
  to.ontrack = (e) => {
    target.srcObject = e.streams[0];
  };
  const destination = ctx.createMediaStreamDestination();
  const pilot = ctx.createOscillator();
  const gain = ctx.createGain();
  pilot.frequency.value = 500;
  gain.gain.value = 0.06;
  pilot.connect(gain).connect(destination);
  pilot.start();
  from.addTrack(destination.stream.getAudioTracks()[0], destination.stream);
  await from.setLocalDescription(await from.createOffer());
  await to.setRemoteDescription(from.localDescription);
  await to.setLocalDescription(await to.createAnswer());
  await from.setRemoteDescription(to.localDescription);
  await ctx.resume();
  window.test = { from, to, target, ctx, gain, destination };
  window.speak = async (encoded) => {
    const raw = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
    const pcm = new Int16Array(raw.buffer);
    const sample = ctx.createBuffer(1, pcm.length, 16000);
    const data = sample.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) data[i] = pcm[i] / 32768;
    const node = ctx.createBufferSource();
    node.buffer = sample;
    node.connect(destination);
    gain.gain.value = 0;
    const ended = new Promise((done) => {
      node.onended = () => done(Date.now());
    });
    node.start(ctx.currentTime + 0.28);
    return ended;
  };
  return true;
}

function tone(hz, samples) {
  let re = 0,
    im = 0;
  for (let i = 0; i < samples.length; i++) {
    const angle = (2 * Math.PI * hz * i) / 16000;
    re += samples[i] * Math.cos(angle);
    im += samples[i] * Math.sin(angle);
  }
  return (Math.hypot(re, im) * 2) / (32768 * samples.length);
}

module.exports = { connect, tone };
