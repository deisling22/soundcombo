import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow-condensed/latin-700-italic.css';
import '@fontsource/barlow-condensed/latin-800-italic.css';
import './style.css';
import { registerSW } from 'virtual:pwa-register';
import type { ThemeId } from './audio/synth';
import { Player } from './audio/player';
import { Drivetrain, MODES, STEP_TAU, type ModeId } from './drive';
import { introSeen, playIntro } from './intro';
import { requestMotion, SpeedFusion, StepTracker } from './motion';
import { SCENES } from './scene';
import { SpeedTracker } from './speed';
import { THEMES } from './themes';

type Source = 'off' | 'gps' | 'demo' | 'preview';

const PREVIEW_SECONDS = 3.2;
const CREDIT = 'created by David &amp; Leon Dice';

const stored = (key: string, allowed: string[], fallback: string) => {
  const value = localStorage.getItem(`soundcombo.${key}`);
  return value && allowed.includes(value) ? value : fallback;
};

let mode = stored('mode', Object.keys(MODES), 'walk') as ModeId;
let theme = stored('theme', THEMES.map((t) => t.id), 'lambo') as ThemeId;
let source: Source = 'off';
let watchId: number | null = null;
let wakeLock: WakeLockSentinel | null = null;
/** Null while the recording for the preview is still loading. */
let previewStart: number | null = null;
let demoSpeed = 0;
let accuracy = 0;
let hasFix = false;
let flipping = false;
let sessionId = 0;

const player = new Player((needsTap) => {
  const button = app.querySelector<HTMLButtonElement>('.audio-recover');
  if (button) button.hidden = !needsTap;
});
const tracker = new SpeedTracker();
const steps = new StepTracker();
/** The learned step length is kept, so the next run starts out accurate. */
const fusion = new SpeedFusion(steps, Number(localStorage.getItem('soundcombo.step')) || 1);
const drivetrain = new Drivetrain();

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
  <div class="card">
    <header>
      <button class="logo" type="button" aria-label="SoundCombo, Intro noch einmal abspielen"><span>Sound</span><span>Combo</span></button>
      <button class="flip" type="button">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11a8 8 0 0 1 14-4l2 2M20 4v5h-5M20 13a8 8 0 0 1-14 4l-2-2M4 20v-5h5"/></svg>
        <span></span>
      </button>
    </header>
    <main>
      <section class="cockpit" aria-label="Tacho">
        <div class="scene" aria-hidden="true"></div>
        <h1></h1>
        <div class="gauge">
          <svg viewBox="0 0 300 236" aria-hidden="true">
            <defs><linearGradient id="arc" x1="0" x2="1"><stop stop-color="#0a4fd0"/><stop offset="1" stop-color="#0a2a78"/></linearGradient></defs>
            <path class="track" d=""/><path class="value" pathLength="100" d=""/>
            <g class="ticks"></g>
          </svg>
          <p class="speed"><output>0,0</output><span>km/h</span></p>
        </div>
        <button class="start" type="button"></button>
        <p class="status" role="status"></p>
        <button class="audio-recover" type="button" hidden>Ton aktivieren</button>
        <label class="demo" hidden>Tempo<input type="range" min="0" step="0.1" value="0"></label>
        <button class="try" type="button"></button>
      </section>
      <section class="sounds" aria-labelledby="sounds-title">
        <h2 id="sounds-title">Wähle deinen Sound</h2>
        <div class="tiles">${THEMES.map(
          (t) => `<button class="tile" type="button" data-theme="${t.id}">${t.art}<strong>${t.name}</strong><small>${t.detail}</small></button>`,
        ).join('')}</div>
        <p class="hint">Bluetooth: Kopfhörer oder Box in den Handy-Einstellungen koppeln, der Sound läuft dann automatisch darüber. Lass das Display an und achte auf den Verkehr.</p>
      </section>
    </main>
    <footer>${CREDIT}<small>Lambo-Sound: <a href="https://commons.wikimedia.org/wiki/File:Lamborghini_Aventador_SV_-_engine_and_exhaust_sound_(YouTube_rhVwG9PpGgQ).opus" target="_blank" rel="noopener">Aufnahme von Chester Ng</a>, bearbeitet, <a href="https://creativecommons.org/licenses/by/3.0/deed.de" target="_blank" rel="noopener">CC BY 3.0</a></small></footer>
  </div>`;

const $ = <T extends Element>(selector: string) => app.querySelector<T>(selector)!;
const card = $<HTMLDivElement>('.card');
const flipButton = $<HTMLButtonElement>('.flip');
const startButton = $<HTMLButtonElement>('.start');
const tryButton = $<HTMLButtonElement>('.try');
const demo = $<HTMLLabelElement>('.demo');
const slider = $<HTMLInputElement>('.demo input');
const status = $<HTMLParagraphElement>('.status');
const audioRecover = $<HTMLButtonElement>('.audio-recover');
const speedOutput = $<HTMLOutputElement>('.speed output');
const arc = $<SVGPathElement>('.value');
const tiles = [...app.querySelectorAll<HTMLButtonElement>('.tile')];

const SWEEP = 240;
const polar = (fraction: number, radius: number) => {
  const angle = ((-90 - SWEEP / 2 + SWEEP * fraction) * Math.PI) / 180;
  return [150 + radius * Math.cos(angle), 150 + radius * Math.sin(angle)].map((v) => v.toFixed(1));
};
const arcPath = `M${polar(0, 124).join(' ')}A124 124 0 1 1 ${polar(1, 124).join(' ')}`;
$('.track').setAttribute('d', arcPath);
arc.setAttribute('d', arcPath);

const lane = document.createElement('div');
lane.setAttribute('aria-hidden', 'true');

const setText = (element: Element, text: string) => {
  if (element.textContent !== text) element.textContent = text;
};

function renderMode() {
  const { label, max, ticks } = MODES[mode];
  const other = MODES[mode === 'walk' ? 'bike' : 'walk'].label;
  card.dataset.mode = mode;
  $('.scene').innerHTML = SCENES[mode];
  setText($('h1'), label);
  setText($('.flip span'), other);
  flipButton.setAttribute('aria-label', `Zu ${other} wechseln`);
  slider.max = String(max);
  demoSpeed = Math.min(demoSpeed, max);
  slider.value = String(demoSpeed);
  $('.ticks').innerHTML = ticks
    .map((tick) => {
      const [x, y] = polar(tick / max, 98);
      return `<text x="${x}" y="${y}">${tick}</text>`;
    })
    .join('');
}

function renderTheme() {
  for (const tile of tiles) tile.setAttribute('aria-pressed', String(tile.dataset.theme === theme));

  const index = THEMES.findIndex((t) => t.id === theme);
  const right = index % 2 === 1;
  lane.className = right ? 'lane right' : 'lane';
  lane.innerHTML = `<div class="lane-view">
    <i class="wind" style="top:16px"></i><i class="wind" style="top:34px;animation-delay:-.6s"></i><i class="wind" style="top:52px;animation-delay:-1.1s"></i>
    <div class="road"></div><div class="ride">${THEMES[index].art}</div></div>`;
  // The lane spans both columns, directly below the row of the chosen tile.
  const lastInRow = right ? index : Math.min(index + 1, tiles.length - 1);
  lane.classList.toggle('wide', !right && lastInRow === index);
  tiles[lastInRow].after(lane);
}

/** Moves figures and lane with the speed; changing the rate avoids visible jumps. */
function renderMotion(x: number) {
  const rate = 0.55 + 2.2 * x;
  for (const animation of card.getAnimations({ subtree: true })) {
    if (!(animation instanceof CSSAnimation) || !animation.animationName.startsWith('go-')) continue;
    if (Math.abs(animation.playbackRate - rate) > 0.03) animation.updatePlaybackRate(rate);
  }
}

function renderSource() {
  const driving = source === 'gps';
  setText(startButton, driving ? 'Stopp' : "Los geht's");
  startButton.classList.toggle('stop', driving);
  setText(tryButton, source === 'demo' ? 'Testfahrt beenden' : 'Testfahrt ohne GPS');
  demo.hidden = source !== 'demo';
  app.dataset.source = source;
}

function renderStatus() {
  if (source === 'preview') return setText(status, 'Hörprobe');
  if (source === 'demo') return setText(status, 'Zieh den Regler und gib Gas.');
  if (source !== 'gps') return;
  const now = performance.now();
  const stepping = mode === 'walk' && steps.available(now);
  if (!hasFix) {
    return setText(status, stepping ? 'Schrittsensor bereit, lauf einfach los. GPS wird noch gesucht.' : 'Suche GPS-Signal. Am besten klappt es draußen.');
  }
  if (tracker.isStale(now)) {
    return setText(status, stepping ? 'GPS-Signal verloren. Ich messe mit dem Schrittsensor weiter.' : 'GPS-Signal verloren. Ich suche weiter.');
  }
  setText(status, `GPS${stepping ? ' und Schrittsensor' : ''} aktiv, auf ${Math.round(accuracy)} m genau`);
}

async function keepScreenOn() {
  if (source !== 'gps' || document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
  try {
    const lock = await navigator.wakeLock.request('screen');
    if (source === 'gps') wakeLock = lock;
    else await lock.release();
  } catch {
    // Denied e.g. in battery saver; the hint already asks to keep the display on.
  }
}

function onMotion({ accelerationIncludingGravity: a }: DeviceMotionEvent) {
  if (a?.x == null || a.y == null || a.z == null) return;
  steps.add(a.x, a.y, a.z, performance.now());
}

async function startMotion(id: number) {
  const allowed = await requestMotion();
  if (id !== sessionId || source !== 'gps') return;
  player.recover();
  if (allowed) window.addEventListener('devicemotion', onMotion);
}

function stop(message = 'Erlaube Standort und Bewegungssensor und starte durch.') {
  ++sessionId;
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
  window.removeEventListener('devicemotion', onMotion);
  steps.reset();
  void wakeLock?.release();
  wakeLock = null;
  source = 'off';
  player.stop();
  drivetrain.reset();
  tracker.reset();
  renderSource();
  setText(status, message);
}

const SOUND_ERROR = 'Der Ton konnte nicht gestartet werden. Prüf deine Internetverbindung, lade die Seite neu und versuch es noch einmal.';

async function begin(next: Exclude<Source, 'off'>) {
  if (source !== 'off') stop();
  const id = ++sessionId;
  source = next;
  previewStart = null;
  renderSource();
  renderStatus();
  const wanted = theme;
  try {
    await player.start(wanted);
    if (id === sessionId && source === 'preview' && theme === wanted) previewStart ??= performance.now();
  } catch (error) {
    console.error('Ton konnte nicht gestartet werden.', error);
    if (id === sessionId) stop(SOUND_ERROR);
  }
}

function startGps() {
  if (!('geolocation' in navigator) || !window.isSecureContext) {
    stop('Dieser Browser gibt den Standort nicht frei. Öffne die Seite über https in Safari oder Chrome.');
    return;
  }
  hasFix = false;
  void begin('gps');
  void startMotion(sessionId);
  void keepScreenOn();
  watchId = navigator.geolocation.watchPosition(
    ({ coords, timestamp }) => {
      hasFix = true;
      accuracy = coords.accuracy;
      tracker.add(
        {
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracy: coords.accuracy,
          speed: coords.speed,
          timestamp,
        },
        performance.now(),
      );
      if (mode === 'walk') {
        const now = performance.now();
        fusion.calibrate(tracker.current(now), accuracy, now);
        localStorage.setItem('soundcombo.step', fusion.scale.toFixed(3));
      }
    },
    (error) => {
      if (error.code === error.PERMISSION_DENIED) {
        stop('Der Standort ist blockiert. Erlaube ihn in den Browser-Einstellungen für diese Seite und starte neu.');
      }
    },
    { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
  );
}

function targetSpeed(now: number): number {
  if (source === 'gps') return fusion.current(mode, tracker.current(now), now);
  if (source === 'demo') return demoSpeed;
  if (source === 'preview') {
    if (previewStart === null) return 0;
    const t = (now - previewStart) / 1000 / PREVIEW_SECONDS;
    if (t >= 1) {
      stop();
      return 0;
    }
    return t < 0.65 ? MODES[mode].max * (0.15 + 1.2 * t) : 0;
  }
  return 0;
}

let lastTick = performance.now();
let shownSpeed = '';
let ticks = 0;
setInterval(() => {
  const now = performance.now();
  const dt = Math.min(1, (now - lastTick) / 1000);
  lastTick = now;
  const target = targetSpeed(now);
  const stepping = source === 'gps' && mode === 'walk' && steps.available(now);
  const state = drivetrain.step(target, dt, MODES[mode].max, stepping ? STEP_TAU : undefined);
  if (source !== 'off') player.setInput(state);

  const text = state.speed.toFixed(1).replace('.', ',');
  if (text !== shownSpeed) {
    shownSpeed = text;
    speedOutput.textContent = text;
    arc.style.strokeDashoffset = String(100 - state.x * 100);
  }
  const shake = source === 'off' ? 0 : state.rev * 0.6 + Math.max(0, state.load) * 0.8;
  card.style.setProperty('--shake', shake.toFixed(2));
  if (++ticks % 4 === 0) renderMotion(state.x);
  renderStatus();
}, 40);

startButton.addEventListener('click', () => (source === 'gps' ? stop() : startGps()));
audioRecover.addEventListener('click', () => player.recover());

tryButton.addEventListener('click', () => {
  if (source === 'demo') return stop();
  demoSpeed = 0;
  slider.value = '0';
  void begin('demo');
});

slider.addEventListener('input', () => (demoSpeed = Number(slider.value)));

for (const tile of tiles) {
  tile.addEventListener('click', () => {
    theme = tile.dataset.theme as ThemeId;
    localStorage.setItem('soundcombo.theme', theme);
    renderTheme();
    if (source === 'gps' || source === 'demo') {
      player.setTheme(theme).catch(() => stop(SOUND_ERROR));
      return;
    }
    void begin('preview');
  });
}

flipButton.addEventListener('click', async () => {
  if (flipping) return;
  flipping = true;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const turn = (from: number, to: number, easing: string) =>
    card.animate(
      [
        { transform: `rotateY(${from}deg) scale(${from ? 0.9 : 1})` },
        { transform: `rotateY(${to}deg) scale(${to ? 0.9 : 1})` },
      ],
      { duration: still ? 0 : 340, easing, fill: 'forwards' },
    );
  // The content swaps while the card is edge-on, so it reads as its other side.
  const out = turn(0, 90, 'cubic-bezier(.5,0,.9,.5)');
  await out.finished;
  mode = mode === 'walk' ? 'bike' : 'walk';
  localStorage.setItem('soundcombo.mode', mode);
  renderMode();
  const back = turn(-90, 0, 'cubic-bezier(.1,.6,.3,1)');
  await back.finished;
  out.cancel();
  back.cancel();
  flipping = false;
});

$('.logo').addEventListener('click', () => playIntro(app));

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  player.recover();
  void keepScreenOn();
});

renderMode();
renderTheme();
stop();
if (!introSeen()) playIntro(app);
registerSW({ immediate: true });
