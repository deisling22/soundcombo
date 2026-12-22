import type { ThemeId } from './audio/synth';

const wheels = (rear: number, front: number, r = 8) =>
  [rear, front]
    .map(
      (x) => `<g class="wheel" style="transform-origin:${x}px 34px">
        <circle class="tyre" cx="${x}" cy="34" r="${r}"/>
        <path class="spokes" d="M${x} ${34 - r + 3}V${34 + r - 3}M${x - r + 3} 34H${x + r - 3}"/>
      </g>`,
    )
    .join('');

const car = (body: string, glass: string, rear: number, front: number, r?: number) =>
  `<svg viewBox="0 0 120 44" aria-hidden="true"><path class="body" d="${body}"/><path class="glass" d="${glass}"/>${wheels(rear, front, r)}</svg>`;

export interface Theme {
  id: ThemeId;
  name: string;
  detail: string;
  art: string;
}

export const THEMES: Theme[] = [
  {
    id: 'toro',
    name: 'Toro V8',
    detail: 'Aggressiv, inspiriert vom Lamborghini Urus',
    art: car(
      'M4 34V20L9 16 24 6Q28 4 36 4H58Q66 4 74 9L84 15 108 19Q115 21 116 27V34Z',
      'M22 15 32 8H51V15ZM55 8H60Q66 8 71 11L77 15H55Z',
      26, 94, 9,
    ),
  },
  {
    id: 'avant',
    name: 'Avant V8',
    detail: 'Tiefes Grollen, inspiriert vom Audi RS6',
    art: car(
      'M3 34V21L9 9Q10 7 14 7H58Q65 7 72 12L82 18 107 21Q115 23 117 29V34Z',
      'M12 18 16 11H34V18ZM38 11H56V18H38ZM60 11Q64 11 69 14L75 18H60Z',
      25, 94,
    ),
  },
  {
    id: 'volt',
    name: 'Volt Roadster',
    detail: 'Elektrisches Surren, inspiriert vom Tesla Roadster',
    art: car(
      'M3 34Q2 25 8 22L30 16Q42 9 54 9 66 9 78 17L104 22Q115 25 117 31V34Z',
      'M36 17Q45 12 55 12 64 13 73 19L44 19Z',
      25, 95,
    ),
  },
  {
    id: 'furz',
    name: 'Furz Turbo',
    detail: 'Je schneller, desto öfter und lauter',
    art: `<svg viewBox="0 0 120 44" aria-hidden="true">
      <g class="puff"><circle class="body" cx="78" cy="24" r="14"/><circle class="body" cx="95" cy="29" r="11"/><circle class="body" cx="62" cy="29" r="11"/><circle class="body" cx="88" cy="16" r="10"/><path class="body" d="M62 40H95V28H62Z"/>
      <circle class="face" cx="73" cy="24" r="2.2"/><circle class="face" cx="87" cy="24" r="2.2"/><path class="grin" d="M73 30Q80 37 87 30"/></g>
      <path class="gust" d="M42 18Q34 12 27 18T12 18M44 28Q36 22 29 28T8 28M42 37Q35 32 29 37T18 37"/>
    </svg>`,
  },
];
