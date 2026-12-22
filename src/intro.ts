const SEEN_KEY = 'soundcombo.intro';

const HAIR = {
  fringe: 'M43 84Q34 36 80 34 126 35 118 84 113 66 102 58 82 70 60 60 48 68 43 84Z',
  spiky: 'M43 82Q36 58 48 46L46 32 60 37 68 23 79 34 92 22 98 36 113 32 111 47Q123 60 117 82 112 68 104 61L92 66 82 58 70 66 58 60Q48 68 43 82Z',
};

const eye = (x: number) => `
  <ellipse cx="${x}" cy="84" rx="7" ry="8" fill="#fff"/>
  <circle cx="${x + 2}" cy="85" r="5" fill="#1c86f2"/><circle cx="${x + 2.6}" cy="85" r="2.3" fill="#06205a"/>
  <circle cx="${x + 4}" cy="82.6" r="1.4" fill="#fff"/>`;

const kid = (hair: string, shirt: string) => `
  <g class="kid">
    <path d="M46 200V158Q46 128 80 128 114 128 114 158V200Z" fill="${shirt}"/>
    <path d="M70 112h20v18q-10 9-20 0Z" fill="#f3bf9c"/>
    <circle cx="43" cy="88" r="7" fill="#f3bf9c"/><circle cx="117" cy="88" r="7" fill="#f3bf9c"/>
    <circle cx="80" cy="82" r="37" fill="#ffd9bf"/>
    <path d="${hair}" fill="#ffd95a"/>
    ${eye(70)}${eye(96)}
    <path d="M63 72q7-4 13 0M90 72q7-4 13 0" fill="none" stroke="#d9a62e" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M71 99q13 5 25 0-3 13-13 13-9 0-12-13Z" fill="#a83248"/><path d="M74 100.6q10 3 19 0l-1 3q-9 2-17 0Z" fill="#fff"/>
    <circle cx="58" cy="98" r="5" fill="#ffb9a3"/><circle cx="107" cy="98" r="5" fill="#ffb9a3"/>
    <g class="kid-arm">
      <path d="M104 146L144 115" stroke="#ffd9bf" stroke-width="13"/>
      <path d="M104 146L120 133.5" stroke="${shirt}" stroke-width="20"/>
      <circle cx="148" cy="112" r="11.5" fill="#ffd9bf"/>
      <path d="M150 105q7 1 6 5M151 111q6 1 5 5" stroke="#e3a681" stroke-width="1.8"/>
    </g>
  </g>`;

const KIDS = `
  <svg class="intro-kids" viewBox="0 0 320 200" role="img" aria-label="Zwei blonde Kinder geben sich einen Check">
    <g class="kid-left">${kid(HAIR.fringe, '#ffffff')}</g>
    <g transform="translate(320 0) scale(-1 1)"><g class="kid-left">${kid(HAIR.spiky, '#0a2a78')}</g></g>
    <path class="spark" d="M160 92V72M176 98l13-15M144 98l-13-15M160 132v16M178 124l14 9M142 124l-14 9" fill="none" stroke="#fff2a8" stroke-width="5" stroke-linecap="round"/>
  </svg>`;

export function playIntro(app: HTMLElement) {
  const intro = document.createElement('div');
  intro.className = 'intro';
  intro.innerHTML = `
    <div class="streaks" aria-hidden="true">${Array.from(
      { length: 14 },
      (_, i) => `<i style="top:${(i * 37) % 100}%;--w:${24 + ((i * 29) % 46)}vw;--d:${(i * 0.11) % 0.9}s"></i>`,
    ).join('')}</div>
    <svg class="intro-dial" viewBox="0 0 200 110" aria-hidden="true">
      <path pathLength="100" d="M12 100A88 88 0 0 1 188 100"/>
      <line x1="100" y1="100" x2="24" y2="100"/>
    </svg>
    <p class="intro-name" aria-label="SoundCombo"><span>Sound</span><span>Combo</span></p>
    <p class="intro-credit">created by <strong>David &amp; Leon Dice</strong></p>
    ${KIDS}
    <button class="intro-skip" type="button">Überspringen</button>`;
  document.body.append(intro);
  app.inert = true;

  let closing = false;
  const close = () => {
    if (closing) return;
    closing = true;
    localStorage.setItem(SEEN_KEY, '1');
    app.inert = false;
    intro.classList.add('leaving');
    setTimeout(() => intro.remove(), 600);
  };
  intro.addEventListener('click', close);
  setTimeout(close, 5800);
}

export const introSeen = () => localStorage.getItem(SEEN_KEY) === '1';
