/** Small sounds and vibrations, only for people who asked for them (FR-ENG-008). */
interface Wanted {
  sound: boolean;
  haptics: boolean;
}

const TAP_MS = 10;
/** Two short beats, for something that was reached. */
const REACHED_MS = [18, 60, 28];
const VOLUME = 0.06;
const FADE_SECONDS = 0.18;
/** In hertz. The three together are a C major chord. */
const TAP_NOTE = 523.25;
const REACHED_NOTES = [523.25, 659.25, 783.99];
const NOTE_APART_SECONDS = 0.09;
/** What people press to do something. Links in a text stay silent. */
const PRESSED = '.s-btn, .s-switch, .s-checkbox, .s-nav__item';

let wanted: Wanted = { sound: false, haptics: false };
let audio: AudioContext | undefined;

export const canVibrate = (): boolean => typeof navigator !== 'undefined' && 'vibrate' in navigator;

function play(notes: readonly number[]): void {
  // Made with the first sound. Browsers keep it silent until somebody has pressed something.
  audio ??= new AudioContext();
  const { currentTime, destination } = audio;
  if (audio.state === 'suspended') audio.resume().catch(() => undefined);
  for (const [at, note] of notes.entries()) {
    const start = currentTime + at * NOTE_APART_SECONDS;
    const volume = audio.createGain();
    volume.gain.setValueAtTime(VOLUME, start);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + FADE_SECONDS);
    volume.connect(destination);
    const tone = audio.createOscillator();
    tone.type = 'sine';
    tone.frequency.value = note;
    tone.connect(volume);
    tone.start(start);
    tone.stop(start + FADE_SECONDS);
  }
}

function give(vibration: number | number[], notes: readonly number[]): void {
  if (wanted.haptics && canVibrate()) navigator.vibrate(vibration);
  if (wanted.sound) play(notes);
}

export const feelReached = (): void => {
  give(REACHED_MS, REACHED_NOTES);
};

/** Follows what this person chose, for the whole page. The answer stops it. */
export function giveFeedback(choice: Wanted): () => void {
  wanted = choice;
  if (!choice.sound && !choice.haptics) return () => undefined;
  const onClick = ({ target }: MouseEvent) => {
    const pressed = target instanceof Element ? target.closest(PRESSED) : null;
    if (!pressed || pressed.getAttribute('aria-disabled') === 'true') return;
    give(TAP_MS, [TAP_NOTE]);
  };
  document.addEventListener('click', onClick);
  return () => {
    document.removeEventListener('click', onClick);
    wanted = { sound: false, haptics: false };
  };
}
