// The line style of the illustrations in the Dingerbites store. None of it copies a publisher's art.
export const OUTLINE = '#6b4fb8';
export const PINK = '#ff9ebb';
export const YELLOW = '#ffd76e';
export const LILAC = '#c4adf0';
export const MINT = '#a6e6d3';
export const SKY = '#a9d4f5';

const STAR_PATH = 'M0-12 3.600-4 12-3 6 3 7.500 11.500 0 7.300-7.500 11.500-6 3-12-3-3.600-4Z';

// Each one is drawn around 0,0 and fits in a 32 x 32 square.
const MOTIFS = {
  star: <path d={STAR_PATH} transform="scale(1.250)" />,
  bolt: <path d="M4-16-10 3H-1L-4 16 10-4H1Z" />,
  flame: <path d="M0-16C4-6 12-3 12 5a12 11 0 0 1-24 0c0-6 5-9 6-15 3 2 4 4 4 7C1-7 1-11 0-16Z" />,
  drop: <path d="M0-16C6-6 11-1 11 5a11 10 0 0 1-22 0C-11-1-6-6 0-16Z" />,
  crystal: <path d="M0-16 11-6 0 16-11-6ZM-11-6H11" />,
  sword: <path d="M11-15 10-7-2 7-7 2 5-12ZM-11 0-0 11M-7 7-12 13" />,
  shield: <path d="M0-15 12-10V0C12 8 6 13 0 16-6 13-12 8-12 0V-10Z" />,
  ship: <path d="M0 4V-15Q12-9 11 4ZM-4 4V-9Q-11-4-11 4ZM-15 8H15L10 15H-10Z" />,
  anchor: <path d="M0-7V14M-12 3C-11 11-5 14 0 14S11 11 12 3M-6-2H6M0-7a4 4 0 1 1 .1 0Z" />,
  compass: <><circle r="14" /><path d="M6-8 3 3-6 8-3-3Z" fill="#ffffff" /></>,
  potion: <path d="M-5-15H5M-3-15V-6L-11 7C-14 12-11 15-7 15H7C11 15 14 12 11 7L3-6V-15M-8 3H8" />,
  moon: <path d="M4-14A14 14 0 1 0 14 6 11 11 0 0 1 4-14Z" />
};

/** A card with its corner at 0,0: 64 wide and 90 tall. */
export function CardShape({ motif, color, tint = '#f1ebfd' }) {
  return (
    <g stroke={OUTLINE} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
      <rect width="64" height="90" rx="8" fill="#ffffff" />
      <rect x="8" y="8" width="48" height="50" rx="4" fill={tint} strokeWidth="3" />
      <g transform="translate(32 33)" fill={color} strokeWidth="3">{MOTIFS[motif]}</g>
      <path d="M12 69H52M12 79H38" strokeWidth="3" stroke={LILAC} />
    </g>
  );
}

// What the store's cat wears. Its ears start at 334,100 and 406,100.
export const HATS = {
  crown: <path d="M345 110 339 80 356 93 370 72 384 93 401 80 395 110Q370 102 345 110Z" fill={YELLOW} />,
  cap: (
    <>
      <path d="M342 110Q342 78 370 78T398 110Q370 102 342 110Z" fill={PINK} />
      <path d="M342 110Q322 106 318 116 334 120 352 108" fill="#ffffff" />
    </>
  ),
  captain: (
    <>
      <path d="M330 106Q340 70 370 70T410 106Q370 84 330 106Z" fill={LILAC} />
      <path d={STAR_PATH} transform="translate(370 86) scale(.6)" fill={YELLOW} strokeWidth="5" />
    </>
  ),
  wizard: (
    <>
      <path d="M350 104 382 48 392 104Z" fill={LILAC} />
      <ellipse cx="370" cy="107" rx="38" ry="8" fill={LILAC} />
      <path d={STAR_PATH} transform="translate(375 84) scale(.5)" fill={YELLOW} strokeWidth="6" />
    </>
  )
};

export { STAR_PATH };
