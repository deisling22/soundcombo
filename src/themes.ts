import type { ThemeId } from './audio/synth';

export interface Theme {
  id: ThemeId;
  name: string;
  detail: string;
  art: string;
}

const GROUND = 80;

const spoke = (angle: number, inner: number, outer: number) => {
  const a = (angle * Math.PI) / 180;
  return `M${(inner * Math.cos(a)).toFixed(1)} ${(inner * Math.sin(a)).toFixed(1)}L${(outer * Math.cos(a)).toFixed(1)} ${(outer * Math.sin(a)).toFixed(1)}`;
};

/** Five double spokes on a dark rim, with the brake caliper standing still behind them. */
const wheel = (x: number, r: number, caliper: string) => {
  const rim = r - 4;
  const spokes = Array.from({ length: 5 }, (_, i) => spoke(i * 72 - 9, 2, rim) + spoke(i * 72 + 9, 2, rim)).join('');
  const well = r + 2.3;
  return `<g transform="translate(${x} ${GROUND - r})">
    <path class="black" d="M${-well} ${r - 7}V0A${well} ${well} 0 0 1 ${well} 0V${r - 7}Z"/>
    <circle class="tyre" r="${r}"/><circle class="rim" r="${rim}"/><circle class="disc" r="${rim - 3}"/>
    <path d="M${-rim + 2.5} -4A${rim - 2} ${rim - 2} 0 0 0 ${-rim + 2.5} 4" stroke="${caliper}" stroke-width="4" fill="none"/>
    <g class="wheel"><circle r="${rim}" fill="none"/><path class="spokes" d="${spokes}"/><circle class="hub" r="2.4"/></g>
  </g>`;
};

const car = (colours: string, details: string, wheels: string) =>
  `<svg viewBox="0 0 240 84" aria-hidden="true" style="${colours}"><ellipse class="shadow" cx="120" cy="80.5" rx="112" ry="3"/>${details}${wheels}</svg>`;

const lambo = car(
  '--paint:#ff8c00;--shade:#cf5a00;--light:#ffc062',
  `<path class="paint" d="M11 70 7 58 12 51 8 43 13 36 52 32 92 26Q112 23.500 129 26L170 41Q197 44 214 53L230 61 234 67 231 73H208A19 19 0 1 0 172 72L79 73A20 20 0 1 0 41 72Z"/>
  <path class="shade" d="M9 60 12 51 40 49 81 58 104 65 168 62 171 72 79 73A20 20 0 0 0 41 66L41 72 11 70Z"/>
  <path class="light" d="M13 36 52 32 92 26Q112 23.500 129 26L126 28Q110 26 93 29L54 35 14 39ZM170 41Q197 44 214 53L230 61 211 54.500Q194 46 168 44Z"/>
  <path class="black" d="M50 34 88 28 97 31 62 38Z"/>
  <path class="glass" d="M92 40 106 29.500Q118 28 128 29L160 43 112 45Z"/><path class="glass" d="M131 28 137 30 167 43 163 43Z"/>
  <path class="shine" d="M112 31H121L112 43H103Z"/>
  <path class="black" d="M78 45 105 48 98 63 84 55Z"/>
  <path class="black" d="M79 70 171 68V73H79ZM11 64 40 67 41 73 14 73ZM209 68 232 67 235 71 231 74H209Z"/>
  <path class="line" d="M105 48 110 67M160 43 163 53 152 67M14 44 78 45M105 48 172 50M62 38 88 33M58 36.500 90 31"/>
  <path class="lamp" d="M212 57 220 59 227 63M220 59 217 63"/>
  <path class="tail" d="M9 45 17 47 12 51M17 47 27 47"/>`,
  wheel(60, 17.5, '#ffd000') + wheel(190, 16.5, '#ffd000'),
);

const eres6 = car(
  '--paint:#a3a19c;--shade:#73716d;--light:#d6d4cf',
  `<path class="paint" d="M12 72 7 66V47Q8 39 14 34L28 21.500 20 19Q60 14.500 100 15.300 126 16 141 22L173 36Q207 38 223 44 233 48 235 58L234 69Q233 73 227 73H215A20.500 20.500 0 1 0 175 72L77 73A20.500 20.500 0 1 0 37 73Z"/>
  <path class="shade" d="M7 54 38 52 78 60 176 59 235 60 234 69Q233 73 227 73H215A20.500 20.500 0 0 0 175 66L175 72 77 73A20.500 20.500 0 0 0 37 66V73L12 72 7 66Z"/>
  <path class="light" d="M173 36Q207 38 223 44L226 47Q205 41 170 39ZM14 40 80 42 172 43 80 44.500 13 43Z"/>
  <path class="black" d="M19 19 31 17.500 34 20 28 22.500Z"/>
  <path class="glass" d="M32 33 45 22.500Q76 19 103 19.500 125 20.500 137 25.500L160 36 100 35.500Z"/>
  <path class="glass" d="M142 24.500 146 25.500 170 36H164Z"/>
  <path class="pillar" d="M62 21.500 57 34M99 20 101 36"/>
  <path class="shine" d="M112 20.500 121 22 114 35H105ZM72 21H80L74 34H66Z"/>
  <path class="rail" d="M40 17Q75 13.500 118 16"/>
  <path class="line" d="M57 34Q58 46 72 56M101 36 102 68M158 37Q157 54 150 68M108 41H116M66 40H74"/>
  <path class="flare" d="M35 65A22 22 0 0 1 79 65M173 65A22 22 0 0 1 217 65"/>
  <path class="black" d="M77 69 175 68V73H77ZM7 65 36 67V73H13ZM216 68 234 67 233 71 227 74H216Z"/>
  <path class="black" d="M227 54 235 55 235 66 225 65ZM206 44 226 47.500 229 52 209 50Z"/>
  <path class="lamp" d="M208 47 227 50.500"/><path class="tail" d="M8 45 27 43.500M8 48 20 47"/>
  <ellipse class="pipe" cx="15" cy="71" rx="4" ry="2"/>`,
  wheel(57, 18, '#e01b24') + wheel(195, 18, '#e01b24'),
);

const posche = car(
  '--paint:#7ac31c;--shade:#4a8410;--light:#c3ec7c',
  `<path class="black" d="M24 46 27 27 31 27 30 45ZM36 43 34 27 38 27 41 42Z"/>
  <path class="black" d="M5 23 9 19Q30 20 52 24L51 28Q28 25 6 27Z"/><path class="black" d="M4 17 9 17 12 31 6 31Z"/>
  <path class="paint" d="M12 72 7 62Q6 51 15 47 38 42 62 33 88 22 116 22 138 22.500 151 31L168 43Q178 39.500 192 40.500 214 43 225 53 234 60 235 67L232 73H209A19.500 19.500 0 1 0 171 72L77 73A20.500 20.500 0 1 0 36 72Z"/>
  <path class="shade" d="M7 60Q24 55 40 55L78 62Q124 66 168 61L208 60 235 66 232 73H209A19.500 19.500 0 0 0 171 67V72L77 73A20.500 20.500 0 0 0 36 67V72H12Z"/>
  <path class="light" d="M168 43Q178 39.500 192 40.500 214 43 225 53 208 45 190 43.500 178 43 170 45ZM15 47Q38 42 62 33 70 36 78 43 52 43 15 50Z"/>
  <path class="glass" d="M72 37Q92 27 114 26.500L117 42 84 42Z"/><path class="glass" d="M118 26.500Q135 27 146 33L158 43 121 42Z"/>
  <path class="shine" d="M126 28H134L130 41H122Z"/>
  <path class="line" d="M119 43 121 68M84 43Q80 53 88 66M158 44Q160 56 152 67M92 48H101"/>
  <path class="black" d="M73 48 84 47 82 59 77 57Z"/>
  <path class="black" d="M176 40 189 39.500 190 42 178 43ZM40 45 58 40 59 42 42 47Z"/>
  <path class="flare" d="M34 66A22.500 22.500 0 0 1 79 66M169 66A21.500 21.500 0 0 1 211 66"/>
  <path class="black" d="M77 69 171 68V73H77ZM9 65 36 67V73H13ZM209 69 235 67 239 73 233 75H209Z"/>
  <ellipse class="eye" cx="216" cy="52.500" rx="5" ry="4.200" transform="rotate(35 216 52.500)"/><circle class="disc" cx="217" cy="53" r="1.800"/>
  <path class="tail" d="M8 53 27 51"/><ellipse class="pipe" cx="17" cy="71" rx="3.500" ry="2"/>`,
  wheel(57, 18, '#ffd000') + wheel(190, 17, '#ffd000'),
);

const volt = car(
  '--paint:#d9122b;--shade:#93071a;--light:#ff6b75',
  `<path class="paint" d="M13 71Q5 60 8 49L5 42 21 41Q58 35 88 28 112 22 135 28 160 37 175 43 211 46 228 58 237 65 232 73H205A20 20 0 1 0 167 72L77 73A20 20 0 1 0 39 72Z"/>
  <path class="shade" d="M7 56Q24 50 40 51 60 45 82 60 124 68 165 60 186 45 207 62L234 66 232 73H205A20 20 0 0 0 167 68V72L77 73A20 20 0 0 0 39 68V72L13 71Q8 64 7 56Z"/>
  <path class="light" d="M175 43Q211 46 228 58 208 50 172 46ZM21 41Q40 38 58 35 74 38 84 44 50 40 21 43Z"/>
  <path class="glass" d="M66 37Q94 27 114 26.500 134 28 164 42 118 45 66 37Z"/>
  <path class="shine" d="M108 28H118L108 41 97 40Z"/>
  <path class="line" d="M96 41Q92 54 98 67M152 43Q156 56 146 67M104 48H113"/>
  <path class="pillar" d="M127 27.500 122 43"/>
  <path class="black" d="M77 70 167 69V73H77ZM9 64 38 67 39 73 14 73ZM205 69 234 68 232 74H205Z"/>
  <path class="lamp" d="M205 52Q216 54 224 60"/><path class="tail" d="M8 47Q18 45 29 46"/>`,
  wheel(58, 17.5, '#f2f2f2') + wheel(186, 17, '#f2f2f2'),
);

const furz = `<svg viewBox="0 0 240 84" aria-hidden="true" style="--paint:#a5812f;--shade:#6d4a17;--light:#d9bd62">
  <ellipse class="shadow" cx="152" cy="80.500" rx="66" ry="3"/>
  <path class="gust" d="M82 34Q66 24 52 34T22 34M86 54Q70 45 56 54T12 54M84 72Q70 65 58 72T32 72"/>
  <path class="shade" d="M104 80Q84 80 84 64 84 51 97 48 95 30 112 26 118 8 138 10 154 0 170 12 190 10 194 28 212 32 210 50 224 54 220 68 217 80 202 80Z"/>
  <path class="paint" d="M106 74Q90 74 90 62 91 52 103 50 100 34 116 30 122 13 140 15 155 5 168 16 186 15 189 31 205 35 203 50 215 55 211 65 208 74 196 74 180 68 168 74 152 67 138 74 122 68 106 74Z"/>
  <path class="light" d="M121 29Q127 17 141 19 134 23 131 31 126 33 121 29ZM158 15Q166 12 172 20 165 18 158 15ZM106 51Q104 40 114 36 110 44 113 50Z"/>
  <path class="eye" d="M136 38Q143 32 149 39 148 48 141 48 135 46 136 38ZM166 39Q172 32 179 38 180 46 174 48 167 48 166 39Z"/>
  <circle class="pupil" cx="144" cy="42" r="2.600"/><circle class="pupil" cx="171" cy="42" r="2.600"/>
  <path class="brow" d="M132 32 146 30M182 32 168 30"/>
  <path class="mouth" d="M145 56Q158 50 171 56 172 67 158 67 144 67 145 56Z"/>
  <path class="drop" d="M70 40q6 5 0 9-6-4 0-9ZM60 66q5 4 0 7-5-3 0-7ZM42 42q4 4 0 6-4-2 0-6ZM222 38q5 5 0 8-5-3 0-8Z"/>
</svg>`;

export const THEMES: Theme[] = [
  { id: 'lambo', name: 'Lambo', detail: 'V12 mit sattem Gebrüll', art: lambo },
  { id: 'eres6', name: 'Eres6', detail: 'V8 mit tiefem Blubbern', art: eres6 },
  { id: 'posche', name: 'Posche Geteh3 Eres', detail: 'Sechszylinder, der hoch hinausdreht', art: posche },
  { id: 'volt', name: 'Volt Roadster', detail: 'Elektrisch, inspiriert vom Tesla Roadster', art: volt },
  { id: 'furz', name: 'Furz Turbo', detail: 'Je schneller, desto öfter und lauter', art: furz },
];
