// A soft, slowly swelling wash of filtered noise, started only on user input.
export function river() {
  const audio = new AudioContext();
  const buffer = audio.createBuffer(1, audio.sampleRate * 6, audio.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = 2 * Math.random() - 1;
  const noise = audio.createBufferSource();
  noise.buffer = buffer;
  noise.loop = true;
  const filter = audio.createBiquadFilter();
  filter.frequency.value = 440;
  const wave = audio.createOscillator();
  wave.frequency.value = .14;
  const amplitude = audio.createGain();
  amplitude.gain.value = 165;
  wave.connect(amplitude).connect(filter.frequency);
  const volume = audio.createGain();
  volume.gain.value = 0;
  volume.gain.setTargetAtTime(.17, audio.currentTime, .35);
  noise.connect(filter).connect(volume).connect(audio.destination);
  wave.start();
  noise.start();
  return () => {
    volume.gain.setTargetAtTime(0, audio.currentTime, .04);
    setTimeout(() => audio.close(), 250);
  };
}
