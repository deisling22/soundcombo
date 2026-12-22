const SEEN_KEY = 'soundcombo.intro';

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
  setTimeout(close, 4300);
}

export const introSeen = () => localStorage.getItem(SEEN_KEY) === '1';
