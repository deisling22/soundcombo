import type { ModeId } from './drive';

const leg = (side: 'near' | 'far', x: number, y: number, thigh: number, shin: number) => `
  <g class="limb ${side} thigh" style="transform-origin:${x}px ${y}px">
    <path d="M${x} ${y}v${thigh}"/>
    <g class="shin" style="transform-origin:${x}px ${y + thigh}px"><path d="M${x} ${y + thigh}v${shin}h11"/></g>
  </g>`;

const arm = (side: 'near' | 'far') => `
  <g class="limb ${side} arm" style="transform-origin:100px 72px"><path d="M100 72v38l24 22"/></g>`;

const wheel = (x: number) => `
  <g class="bike-wheel" style="transform-origin:${x}px 170px">
    <circle cx="${x}" cy="170" r="54"/>
    <path class="thin" d="M${x} 116v108M${x - 54} 170h108M${x - 38} 132l76 76M${x + 38} 132l-76 76"/>
  </g>`;

/** Side-view figures, facing right. The limb keyframes live in style.css. */
export const SCENES: Record<ModeId, string> = {
  walk: `<svg class="walker" viewBox="0 0 200 262">
    ${arm('far')}${leg('far', 98, 142, 52, 50)}
    <path class="torso" d="M101 72L98 138"/>
    ${leg('near', 98, 142, 52, 50)}
    <circle class="head" cx="106" cy="28" r="21"/>
    ${arm('near')}
  </svg>`,
  bike: `<svg class="cyclist" viewBox="0 -24 320 252">
    ${leg('far', 120, 84, 60, 58)}
    <g class="bike">${wheel(68)}${wheel(252)}
      <path d="M68 170H150L118 92M68 170L122 104H216L150 170M210 82L252 170M210 82h16"/>
      <path d="M104 90h30"/>
      <g class="crank" style="transform-origin:150px 170px"><circle class="thin" cx="150" cy="170" r="12"/><path d="M130 170h40"/></g>
    </g>
    <path class="torso" d="M122 80L172 34"/>
    <circle class="head" cx="200" cy="2" r="19"/>
    <path class="limb near" d="M174 36L190 72L222 82"/>
    ${leg('near', 120, 84, 60, 58)}
  </svg>`,
};
