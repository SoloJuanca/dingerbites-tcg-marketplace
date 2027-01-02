import { CardShape, HATS, LILAC, MINT, OUTLINE, PINK, SKY, STAR_PATH, YELLOW } from './shapes';

const HEART = 'M0 10C-16-1-10-12-4-10-1-9 0-6 0-6S1-9 4-10C10-12 16-1 0 10Z';
const FAN = ['translate(168 74) rotate(-14)', 'translate(246 58) rotate(14)', 'translate(200 44) scale(1.250)'];
const CARD_COLORS = { pink: [PINK, '#fff0f5'], yellow: [YELLOW, '#fff8e1'], lilac: [LILAC, '#f1ebfd'], mint: [MINT, '#eafaf5'], sky: [SKY, '#eaf5fe'] };

/** The store's illustration, with cards: a deck box, three cards and the cat. Decorative. */
export default function CardScene({ cards, hat, className }) {
  return (
    <svg className={className} viewBox="0 0 480 230" aria-hidden="true" focusable="false">
      <path
        d="M0 230Q8 132 80 144q40-44 95-10 60-40 125 0 50-36 95 8 50-20 85 18v70H0Z"
        fill="#ffffff"
        opacity="0.6"
      />

      <g stroke="#e0a02f" strokeWidth="2" strokeLinejoin="round" fill={YELLOW}>
        <path d={STAR_PATH} transform="translate(62 62) rotate(-12)" />
        <path d={STAR_PATH} transform="translate(330 34) rotate(14) scale(.8)" />
      </g>
      <g stroke="#e0709a" strokeWidth="2" strokeLinejoin="round" fill={PINK}>
        <path d={HEART} transform="translate(134 44) rotate(-12)" />
        <path d={HEART} transform="translate(440 62) rotate(14)" />
      </g>

      {/* Caja para mazo */}
      <g stroke={OUTLINE} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
        <rect x="64" y="104" width="56" height="60" rx="6" fill="#ffffff" transform="rotate(-6 92 134)" />
        <rect x="74" y="108" width="56" height="60" rx="6" fill={YELLOW} transform="rotate(5 102 138)" />
        <rect x="58" y="138" width="82" height="70" rx="8" fill="#d9c8f7" />
        <path d="M58 146q0-8 8-8h66q8 0 8 8v16H58Z" fill={PINK} />
        <circle cx="99" cy="164" r="9" fill={YELLOW} />
      </g>

      {cards.map(({ motif, color }, index) => (
        <g key={motif} transform={FAN[index]}>
          <CardShape motif={motif} color={CARD_COLORS[color][0]} tint={CARD_COLORS[color][1]} />
        </g>
      ))}

      {/* El gato de la tienda */}
      <g stroke={OUTLINE} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M350 208v-22q0-18 20-18t20 18v22Z" fill="#ffffff" />
        <path d="M334 100l20 13q16-5 32 0l20-13 3 38q0 34-39 34t-39-34Z" fill="#ffffff" />
        <path d="M361 150q5 6 9 0 4 6 9 0" fill="none" strokeWidth="4" />
        {HATS[hat]}
      </g>
      <g fill={OUTLINE}>
        <ellipse cx="353" cy="140" rx="3.500" ry="5" />
        <ellipse cx="387" cy="140" rx="3.500" ry="5" />
      </g>
      <g fill={PINK}>
        <circle cx="345" cy="152" r="5" />
        <circle cx="395" cy="152" r="5" />
      </g>

      <path d="M0 230Q36 184 85 202q45-26 95-2 60-26 115 2 50-26 100 0 45-22 85 8v20H0Z" fill="#ffffff" />
    </svg>
  );
}

/** One card alone, for the links to each game. Decorative. */
export function CardIcon({ motif, color, className }) {
  const [main, tint] = CARD_COLORS[color];
  return (
    <svg className={className} viewBox="-3 -3 70 96" aria-hidden="true" focusable="false">
      <CardShape motif={motif} color={main} tint={tint} />
    </svg>
  );
}
