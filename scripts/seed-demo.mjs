// Fills a LOCAL database with made-up sellers, offers, orders and decks, to see the whole site.
// It refuses any database that is not on this computer with "demo" in its name.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import pg from 'pg';
import sharp from 'sharp';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(root, '.env.local'), quiet: true });

const target = new URL(process.env.DATABASE_URL || 'postgres://missing/none');
if (!['localhost', '127.0.0.1'].includes(target.hostname) || !target.pathname.includes('demo')) {
  throw new Error('The demo data only goes to a local database with "demo" in its name');
}

const RATE = 18;
const GAMES = {
  magic: { id: 1, name: 'Magic: The Gathering', colors: ['#7c2d12', '#f59e0b'] },
  pokemon: { id: 3, name: 'Pokemon', colors: ['#1e3a8a', '#38bdf8'] },
  'one-piece': { id: 68, name: 'One Piece Card Game', colors: ['#7f1d1d', '#fb7185'] },
  riftbound: { id: 89, name: 'Riftbound: League of Legends Trading Card Game', colors: ['#134e4a', '#2dd4bf'] }
};

// game, set id, set, abbreviation, released
const SETS = [
  ['riftbound', 9001, 'Origins', 'OGN', '2025-10-31'],
  ['riftbound', 9002, 'Spiritforged', 'SFD', '2026-02-13'],
  ['pokemon', 9003, 'SV03: Obsidian Flames', 'OBF', '2023-08-11'],
  ['pokemon', 9004, 'SV01: Scarlet & Violet Base Set', 'SVI', '2023-03-31'],
  ['pokemon', 9005, 'SV02: Paldea Evolved', 'PAL', '2023-06-09'],
  ['one-piece', 9006, 'Romance Dawn', 'OP01', '2022-12-02'],
  ['one-piece', 9007, 'Paramount War', 'OP02', '2023-03-10'],
  ['magic', 9008, 'Double Masters 2022', '2X2', '2022-07-08'],
  ['magic', 9009, 'Commander Masters', 'CMM', '2023-08-04']
];

// set, name, number, rarity, USD, picture, color, printing
const CARDS = [
  [9001, "Kai'Sa, Daughter of the Void", '247/298', 'Rare', 6.4, 'star', '#a855f7'],
  [9001, 'Jinx, Loose Cannon', '251/298', 'Rare', 3.9, 'bolt', '#ec4899'],
  [9001, 'Jinx, Demolitionist', '030/298', 'Epic', 8.2, 'flame', '#f43f5e'],
  [9001, 'Ahri, Nine-Tailed Fox', '255/298', 'Rare', 5.1, 'moon', '#f472b6'],
  [9001, 'Yasuo, Unforgiven', '259/298', 'Rare', 4.6, 'wave', '#38bdf8'],
  [9001, 'Viktor, Herald of the Arcane', '265/298', 'Rare', 4.2, 'gem', '#f59e0b'],
  [9001, 'Teemo, Swift Scout', '263/298', 'Rare', 3.3, 'leaf', '#22c55e'],
  [9001, 'Get Excited!', '008/298', 'Common', 0.3, 'flame', '#ef4444'],
  [9001, 'Flame Chompers', '006/298', 'Common', 0.25, 'flame', '#f97316'],
  [9001, 'Void Seeker', '024/298', 'Common', 0.4, 'star', '#8b5cf6'],
  [9001, 'Fury Rune', '007/298', 'Common', 0.15, 'gem', '#ef4444'],
  [9001, 'Chaos Rune', '166/298', 'Common', 0.15, 'gem', '#a855f7'],
  [9001, 'Origins Booster Box', null, null, 139, 'box', '#14b8a6'],
  [9002, 'Spiritforged Booster Pack', null, null, 6.5, 'pack', '#0ea5e9'],

  [9003, 'Charizard ex - 125/197', '125/197', 'Double Rare', 7.8, 'flame', '#f97316', 'Holofoil'],
  [9003, 'Charmander - 026/197', '026/197', 'Common', 0.35, 'flame', '#fb923c'],
  [9003, 'Charmeleon - 027/197', '027/197', 'Uncommon', 0.4, 'flame', '#ef4444'],
  [9003, 'Pidgeot ex - 164/197', '164/197', 'Double Rare', 3.1, 'wing', '#eab308', 'Holofoil'],
  [9003, 'Pidgey - 162/197', '162/197', 'Common', 0.2, 'wing', '#d6a35c'],
  [9004, 'Gardevoir ex - 086/198', '086/198', 'Double Rare', 4.9, 'star', '#e879f9', 'Holofoil'],
  [9004, 'Rare Candy', '191/198', 'Uncommon', 0.5, 'gem', '#22d3ee'],
  [9004, 'Ultra Ball', '196/198', 'Uncommon', 0.45, 'orb', '#facc15'],
  [9004, 'Nest Ball', '181/198', 'Uncommon', 0.4, 'orb', '#4ade80'],
  [9005, 'Iono - 185/193', '185/193', 'Uncommon', 1.9, 'bolt', '#22d3ee'],
  [9005, "Boss's Orders (Ghetsis)", '172/193', 'Uncommon', 0.6, 'moon', '#64748b'],
  [9004, 'Basic Fire Energy', '002', 'Common', 0.1, 'flame', '#dc2626'],
  [9003, 'Obsidian Flames Booster Box', null, null, 168, 'box', '#ea580c'],
  [9005, 'Paldea Evolved Elite Trainer Box', null, null, 62, 'box', '#7c3aed'],

  [9006, 'Roronoa Zoro (001)', 'OP01-001', 'Leader', 4.8, 'blade', '#22c55e'],
  [9006, 'Nami', 'OP01-016', 'Rare', 5.6, 'bolt', '#fb923c'],
  [9006, 'Monkey.D.Luffy (024)', 'OP01-024', 'Super Rare', 3.4, 'sun', '#ef4444', 'Foil'],
  [9006, 'Roronoa Zoro (025)', 'OP01-025', 'Super Rare', 9.3, 'blade', '#16a34a', 'Foil'],
  [9006, 'Sanji', 'OP01-013', 'Rare', 1.1, 'flame', '#3b82f6'],
  [9006, 'Nico Robin', 'OP01-017', 'Rare', 1.4, 'leaf', '#a855f7'],
  [9006, 'Otama', 'OP01-006', 'Uncommon', 0.9, 'sun', '#f472b6'],
  [9006, 'Radical Beam!!', 'OP01-029', 'Uncommon', 0.8, 'bolt', '#06b6d4'],
  [9006, 'Shanks', 'OP01-120', 'Secret Rare', 24, 'blade', '#dc2626', 'Foil'],
  [9007, 'Edward.Newgate (001)', 'OP02-001', 'Leader', 2.7, 'wave', '#94a3b8'],
  [9007, 'Paramount War Booster Box', null, null, 185, 'box', '#1d4ed8'],

  [9008, 'Lightning Bolt', '117', 'Uncommon', 1.6, 'bolt', '#ef4444'],
  [9008, 'Monastery Swiftspear', '118', 'Uncommon', 0.5, 'blade', '#f97316'],
  [9008, 'Counterspell', '42', 'Uncommon', 1.3, 'wave', '#3b82f6'],
  [9008, 'Thoughtseize', '93', 'Rare', 11.5, 'moon', '#6b21a8'],
  [9008, 'Mana Drain', '57', 'Mythic', 38, 'wave', '#1d4ed8'],
  [9009, 'Sol Ring', '703', 'Uncommon', 1.7, 'sun', '#f59e0b'],
  [9009, 'Cyclonic Rift', '84', 'Rare', 29, 'wave', '#0ea5e9'],
  [9009, 'Llanowar Elves', '302', 'Common', 0.3, 'leaf', '#22c55e'],
  [9009, 'Swords to Plowshares', '58', 'Uncommon', 1.5, 'blade', '#fde68a'],
  [9009, 'Mountain', '447', 'Common', 0.1, 'peak', '#dc2626'],
  [9009, 'Commander Masters Draft Booster Box', null, null, 255, 'box', '#b45309']
];

// Drawn for this demo: none of it is the publisher's art.
const PICTURES = {
  flame: '<path d="M200 90c20 60 90 90 90 170a90 90 0 0 1-180 0c0-40 25-60 35-95 20 20 30 35 32 55 25-35 30-80 23-130z" fill="C"/><path d="M200 210c10 30 42 45 42 82a42 42 0 0 1-84 0c0-32 32-45 42-82z" fill="#fff" opacity=".75"/>',
  bolt: '<path d="M230 80 120 240h65l-25 120 120-170h-68z" fill="C"/><path d="M230 80 120 240h65z" fill="#fff" opacity=".35"/>',
  wave: '<path d="M70 250c40-130 190-170 240-60-50-30-95-10-95 30 0 35 50 45 115 25-30 90-220 110-260 5z" fill="C"/><path d="M60 320q35-28 70 0t70 0 70 0 70 0" fill="none" stroke="#fff" stroke-width="10" opacity=".6"/>',
  leaf: '<path d="M300 100C140 100 90 190 110 320c130 10 200-70 190-220z" fill="C"/><path d="M110 340C150 260 200 200 265 140" fill="none" stroke="#fff" stroke-width="9" opacity=".65"/>',
  moon: '<path d="M240 90a130 130 0 1 0 75 200A110 110 0 0 1 240 90z" fill="C"/><circle cx="285" cy="160" r="9" fill="#fff"/><circle cx="315" cy="215" r="6" fill="#fff"/>',
  star: '<path d="m200 75 32 100 100 45-100 40-32 110-32-110-100-40 100-45z" fill="C"/><circle cx="200" cy="220" r="26" fill="#fff" opacity=".8"/>',
  gem: '<path d="m200 85 95 80-95 195-95-195z" fill="C"/><path d="m200 85 95 80H105z" fill="#fff" opacity=".4"/><path d="m200 360-35-195h70z" fill="#fff" opacity=".2"/>',
  orb: '<circle cx="200" cy="220" r="115" fill="C"/><circle cx="160" cy="175" r="34" fill="#fff" opacity=".5"/><ellipse cx="200" cy="220" rx="150" ry="36" fill="none" stroke="#fff" stroke-width="9" opacity=".6"/>',
  wing: '<path d="M90 320c0-130 80-210 225-225-15 45-40 65-75 75 30 0 45 0 60-5-20 50-55 65-95 65 25 8 40 8 55 5-35 60-100 45-170 85z" fill="C"/>',
  blade: '<path d="m300 90-20 75-135 150-25-22L255 140z" fill="C"/><path d="m300 90-45 50 20 22z" fill="#fff" opacity=".5"/><path d="m105 270 75 72M128 312l-38 42" stroke="#fff" stroke-width="16" stroke-linecap="round" opacity=".85"/>',
  sun: '<circle cx="200" cy="220" r="72" fill="C"/><g stroke="C" stroke-width="16" stroke-linecap="round"><path d="M200 90v30M200 320v30M70 220h30M300 220h30M108 128l22 22M270 290l22 22M292 128l-22 22M130 290l-22 22"/></g><circle cx="178" cy="196" r="20" fill="#fff" opacity=".5"/>',
  peak: '<path d="M55 340 170 130l55 90 35-45 90 165z" fill="C"/><path d="m170 130 35 58-28 20-20-16-22 22z" fill="#fff" opacity=".85"/>',
  box: '<path d="m200 110 120 50v140l-120 55-120-55V160z" fill="C"/><path d="m200 110 120 50-120 52-120-52z" fill="#fff" opacity=".4"/><path d="M200 212v143l120-55V160z" opacity=".22"/>',
  pack: '<path d="M125 90h150v270H125z" fill="C"/><path d="M125 90h150v28H125zM125 332h150v28H125z" fill="#fff" opacity=".45"/><path d="m200 165 18 42 42 18-42 18-18 42-18-42-42-18 42-18z" fill="#fff" opacity=".85"/>'
};
const escapeXml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');

async function drawCard(card, file) {
  const { name, picture, color, game, set } = card;
  const [dark, light] = GAMES[game].colors;
  const words = name.replace(/ - \d.*$/, '').split(' ');
  const lines = [''];
  for (const word of words) {
    if (`${lines.at(-1)} ${word}`.trim().length > 17) lines.push(word);
    else lines[lines.length - 1] = `${lines.at(-1)} ${word}`.trim();
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 560" width="400" height="560">
    <defs><linearGradient id="f" x2="1" y2="1"><stop stop-color="${light}"/><stop offset="1" stop-color="${dark}"/></linearGradient>
    <radialGradient id="a" cy=".45"><stop stop-color="${color}" stop-opacity=".55"/><stop offset="1" stop-color="#0b1020"/></radialGradient></defs>
    <rect width="400" height="560" rx="24" fill="url(#f)"/><rect x="18" y="18" width="364" height="524" rx="14" fill="#0b1020"/>
    <rect x="30" y="30" width="340" height="380" rx="8" fill="url(#a)"/>
    ${PICTURES[picture].replaceAll('"C"', `"${color}"`)}
    <g font-family="DejaVu Sans, sans-serif" text-anchor="middle" fill="#fff">
    ${lines.slice(0, 3).map((line, i) => `<text x="200" y="${(lines.length > 2 ? 440 : 452) + i * 30}" font-size="25" font-weight="700">${escapeXml(line)}</text>`).join('')}
    <text x="200" y="526" font-size="16" opacity=".7">${escapeXml(set)} · demo</text></g></svg>`;
  await sharp(Buffer.from(svg)).webp({ quality: 82 }).toFile(file);
}

const DECKS = [
  ['riftbound', 'Jinx agresiva', 'Presiona desde el primer turno. Ejemplo corto para probar el carrito.',
    'Legend:\n1 Jinx, Loose Cannon\n\nMainDeck:\n3 Jinx, Demolitionist\n3 Get Excited!\n3 Flame Chompers\n3 Void Seeker\n\nRunes:\n7 Fury Rune\n5 Chaos Rune'],
  ['pokemon', 'Charizard ex', 'Evoluciona rápido con Rare Candy y pega fuerte.',
    'Pokémon: 11\n4 Charmander OBF 26\n1 Charmeleon OBF 27\n3 Charizard ex OBF 125\n2 Pidgey OBF 162\n1 Pidgeot ex OBF 164\n\nTrainer: 15\n4 Rare Candy SVI 191\n4 Ultra Ball SVI 196\n4 Nest Ball SVI 181\n3 Iono PAL 185\n\nEnergy: 6\n6 Basic Fire Energy SVE 2'],
  ['one-piece', 'Zoro rojo', 'Ataques baratos y constantes.',
    '1xOP01-001\n4xOP01-016\n4xOP01-025\n4xOP01-013\n4xOP01-006\n2xOP01-029'],
  ['magic', 'Burn rojo', 'Hechizos directos y criaturas rápidas.',
    'Deck\n4 Lightning Bolt\n4 Monastery Swiftspear\n16 Mountain']
];

const SELLERS = [
  // display name, slug, first, last, city, state, zip, status, verified Stripe, price factor
  ['Cartas del Norte', 'cartas-del-norte', 'Regina', 'Cantú', 'Monterrey', 'Nuevo León', '64000', 'active', true, 0.94],
  ['La Cueva del Mazo', 'la-cueva-del-mazo', 'Iván', 'Robles', 'Ciudad de México', 'CDMX', '06700', 'active', true, 1.02],
  ['Tlacuache TCG', 'tlacuache-tcg', 'Sofía', 'Ibarra', 'Guadalajara', 'Jalisco', '44100', 'active', true, 0.98],
  ['Nido de Dragones', 'nido-de-dragones', 'Héctor', 'Luna', 'Puebla', 'Puebla', '72000', 'in_review', true],
  ['Mazo Maya', 'mazo-maya', 'Ximena', 'Pech', 'Mérida', 'Yucatán', '97000', 'in_review', true],
  ['Top Deck Bajío', 'top-deck-bajio', 'Andrés', 'Rangel', 'León', 'Guanajuato', '37000', 'rejected', false],
  ['Cartas Exprés', 'cartas-expres', 'Óscar', 'Mena', 'Toluca', 'Estado de México', '50000', 'suspended', true],
  ['Carta Brava', 'carta-brava', 'Lucía', 'Torres', 'Querétaro', 'Querétaro', '76000', 'pending_kyc', false]
];

const slugify = (text) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const pesos = (amount) => Math.max(5, Math.round(amount));

async function main() {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const one = async (sql, params) => (await pool.query(sql, params)).rows[0];
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!password) throw new Error('Set SEED_ADMIN_PASSWORD');
  const hash = await bcrypt.hash(password, 10);

  const platform = await one('SELECT id, user_id FROM vendors WHERE is_platform');
  if (!platform) throw new Error('Run "npm run db:seed" first');
  await pool.query(`TRUNCATE cards, tcg_sets, decks, orders, coupons, general_reviews, rate_limits CASCADE`);
  await pool.query('DELETE FROM users WHERE id <> $1', [platform.user_id]);

  const addUser = (email, first, last, role, daysAgo) => one(
    `INSERT INTO users (email, password_hash, first_name, last_name, phone, role, is_verified, terms_accepted_at, created_at)
     VALUES ($1, $2, $3, $4, '5500000000', $5, true, NOW(), NOW() - make_interval(days => $6)) RETURNING id`,
    [email, hash, first, last, role, daysAgo]
  );

  const version = new Date(Date.now() - 4 * 3600e3);
  await pool.query('UPDATE catalog_sync SET version = $1, finished_at = $1', [version]);
  await pool.query('UPDATE tcg_games SET sets_version = $1', [version]);
  await pool.query(`INSERT INTO exchange_rates (base, quote, day, rate) VALUES ('USD', 'MXN', CURRENT_DATE, $1)
    ON CONFLICT (base, quote, day) DO UPDATE SET rate = EXCLUDED.rate`, [RATE]);
  for (const [game, id, name, abbreviation, released] of SETS) {
    await pool.query(
      `INSERT INTO tcg_sets (group_id, category_id, name, abbreviation, published_on, source_modified_on, products_modified_on, products_synced_at, prices_version)
       VALUES ($1, $2, $3, $4, $5, 'demo', 'demo', $6, $6)`, [id, GAMES[game].id, name, abbreviation, released, version]);
  }

  const folder = path.join(root, 'public', 'demo');
  fs.rmSync(folder, { recursive: true, force: true });
  fs.mkdirSync(folder, { recursive: true });
  const cards = [];
  for (const [index, [setId, name, number, rarity, usd, picture, color, printing = 'Normal']] of CARDS.entries()) {
    const [game, , set] = SETS.find(([, id]) => id === setId);
    const card = { name, usd, picture, color, printing, game, set, sealed: !number, slug: `${slugify(name)}-${900001 + index}` };
    await drawCard(card, path.join(folder, `${card.slug}.webp`));
    // Mixes the games in "newest first".
    const hours = (index * 17) % CARDS.length;
    card.id = (await one(
      `INSERT INTO cards (tcg_product_id, tcg_category_id, tcg_group_id, tcg_category_name, tcg_group_name, name, slug, image_url, market_price_usd, collector_number, rarity, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW() - make_interval(hours => $12)) RETURNING id`,
      [900001 + index, GAMES[game].id, setId, GAMES[game].name, set, name, card.slug, `/demo/${card.slug}.webp`, usd, number, rarity, hours]
    )).id;
    for (const [label, factor] of card.sealed || printing !== 'Normal' ? [[printing, 1]] : [['Normal', 1], [game === 'pokemon' ? 'Reverse Holofoil' : 'Foil', 1.8]]) {
      const market = usd * factor;
      await pool.query(`INSERT INTO card_prices (card_id, printing, low_usd, mid_usd, high_usd, market_usd, source_updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [card.id, label, market * 0.8, market * 1.1, market * 2, market, version]);
    }
    cards.push(card);
  }

  const addOffer = (card, vendorId, factor, condition, stock, printing = card.printing) => one(
    `INSERT INTO offers (card_id, vendor_id, condition, language, finish, printing, price, stock_quantity)
     VALUES ($1, $2, $3, 'EN', $4, $5, $6, $7) RETURNING id, price, condition, finish`,
    [card.id, vendorId, card.sealed ? 'SEALED' : condition, /reverse/i.test(printing) ? 'reverse_holo' : /foil/i.test(printing) ? 'foil' : 'normal', printing, pesos(card.usd * RATE * factor), stock]
  );

  const sold = [];
  for (const [i, card] of cards.entries()) {
    if (i % 3 !== 1) sold.push({ card, vendorId: platform.id, offer: await addOffer(card, platform.id, 1.08, 'NM', 4 + (i * 5) % 9) });
  }
  const sellers = {};
  for (const [s, [name, slug, first, last, city, state, zip, status, hasStripe, factor]] of SELLERS.entries()) {
    const user = await addUser(`${slug}@example.com`, first, last, 'vendor', 20 - s * 2);
    const isFilled = status !== 'pending_kyc';
    const vendor = await one(
      `INSERT INTO vendors (user_id, display_name, slug, status, charges_enabled, payouts_enabled, details_submitted, stripe_account_id, rfc, fiscal_name, ship_from, contact_phone, about, links, inventory_photos, submitted_at, review_note)
       VALUES ($1, $2, $3, $4, $5, $5, $5, $6, $7, $8, $9, '5500000000', $10, $11, $12, $13, $14) RETURNING id`,
      [user.id, name, slug, status, hasStripe, hasStripe ? `acct_demo_${slug}` : null,
        isFilled ? `DEMO90010${s + 1}AA${s + 1}` : null, isFilled ? `${first} ${last}` : null,
        isFilled ? { name: `${first} ${last}`, street: 'Calle de Ejemplo', number: '123', city, state, postal_code: zip, phone: '5500000000' } : null,
        `Vendemos singles y producto sellado en ${city} desde 2021. Empacamos con funda y toploader.`,
        isFilled ? [`https://example.com/${slug}`] : [],
        isFilled ? cards.slice(s * 3, s * 3 + 3).map((card) => `/demo/${card.slug}.webp`) : [],
        isFilled ? new Date(Date.now() - (s + 1) * 86400e3) : null,
        { rejected: 'Las fotos no muestran tu inventario. Sube fotos con una nota que diga tu tienda y la fecha.', suspended: 'Tres pedidos sin enviar en una semana.' }[status] || null]
    );
    sellers[slug] = { ...vendor, userId: user.id };
    const log = { active: ['submit', 'approve'], in_review: ['submit'], rejected: ['submit', 'reject'], suspended: ['submit', 'approve', 'suspend'], pending_kyc: [] }[status];
    for (const [step, action] of log.entries()) {
      await pool.query(`INSERT INTO vendor_reviews (vendor_id, actor_user_id, action, created_at) VALUES ($1, $2, $3, NOW() - make_interval(days => $4))`,
        [vendor.id, action === 'submit' ? user.id : platform.user_id, action, log.length - step]);
    }
    if (status !== 'active') continue;
    for (const [i, card] of cards.entries()) {
      // The first seller has every card of the demo decks, so the lists can be completed.
      if (s > 0 && (i + s) % 2) continue;
      const condition = s === 1 && i % 4 === 0 ? 'LP' : 'NM';
      const offer = await addOffer(card, vendor.id, factor * (condition === 'LP' ? 0.82 : 1), condition, /Rune|Energy|Mountain/.test(card.name) ? 40 : 2 + (i * 7 + s) % 7);
      sold.push({ card, vendorId: vendor.id, offer });
    }
  }

  const buyers = [];
  for (const [first, last, city, state] of [['Mariana', 'Ortiz', 'Monterrey', 'Nuevo León'], ['Diego', 'Salas', 'Ciudad de México', 'CDMX'], ['Paola', 'Nieto', 'Guadalajara', 'Jalisco'], ['Emilio', 'Vega', 'Puebla', 'Puebla']]) {
    buyers.push({ ...(await addUser(`${slugify(first)}@example.com`, first, last, 'user', 3 + buyers.length * 6)), first, last, city, state });
  }

  for (let n = 0; n < 24; n += 1) {
    const buyer = buyers[n % buyers.length];
    const picks = [sold[(n * 11) % sold.length], sold[(n * 11 + 37) % sold.length]].filter((pick, i, all) => i === 0 || pick.vendorId !== all[0].vendorId);
    const at = new Date(Date.now() - (n * 27 + 2) * 3600e3);
    const state = n === 0 ? 'authorized' : 'captured';
    const subtotal = picks.reduce((sum, pick) => sum + Number(pick.offer.price) * (1 + (n % 3)), 0);
    const order = await one(
      `INSERT INTO orders (order_number, user_id, status, subtotal, shipping_total, total, customer_email, customer_name, shipping_address, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
      [`DEMO-${1024 - n}`, buyer.id, n === 0 ? 'authorized' : 'completed', subtotal, picks.length * 89, subtotal + picks.length * 89, `${slugify(buyer.first)}@example.com`, `${buyer.first} ${buyer.last}`,
        { name: `${buyer.first} ${buyer.last}`, street: 'Calle de Ejemplo', number: '45', city: buyer.city, state: buyer.state, postal_code: '64000', phone: '5500000000' }, at]);
    for (const { card, vendorId, offer } of picks) {
      const quantity = 1 + (n % 3);
      const amount = Number(offer.price) * quantity;
      const isPlatform = vendorId === platform.id;
      const slice = await one(
        `INSERT INTO order_slices (order_id, vendor_id, is_platform, subtotal, shipping_amount, application_fee, total, status, ship_by_at, shipped_at, captured_at, created_at)
         VALUES ($1, $2, $3, $4, 89, $5, $6, $7, $8, $9, $9, $10) RETURNING id`,
        [order.id, vendorId, isPlatform, amount, isPlatform ? 0 : amount * 0.1, amount + 89, state, new Date(at.getTime() + 7 * 86400e3), state === 'captured' ? at : null, at]);
      await pool.query(
        `INSERT INTO order_items (order_id, slice_id, offer_id, card_id, card_name, condition, language, finish, quantity, unit_price, line_total)
         VALUES ($1, $2, $3, $4, $5, $6, 'EN', $7, $8, $9, $10)`,
        [order.id, slice.id, offer.id, card.id, card.name, offer.condition, offer.finish, quantity, offer.price, amount]);
    }
  }

  for (const [game, name, description, list] of DECKS) {
    await pool.query(`INSERT INTO decks (slug, game, name, description, list, is_published, created_by) VALUES ($1, $2, $3, $4, $5, true, $6)`,
      [`${slugify(name)}-demo`, game, name, description, list, platform.user_id]);
  }
  await pool.query(
    `INSERT INTO card_questions (card_id, user_id, question, answer, status, answered_by, answered_at)
     VALUES ($1, $2, '¿La carta se envía con toploader?', 'Sí, todas las cartas van con funda y toploader.', 'answered', $3, NOW())`,
    [cards.find((card) => card.name.startsWith('Charizard')).id, buyers[0].id, platform.user_id]);
  await pool.query(`INSERT INTO coupons (code, discount_type, discount_value, expires_at, created_by) VALUES ('DEMO10', 'percentage', 10, NOW() + INTERVAL '30 days', $1)`, [platform.user_id]);

  await pool.end();
  console.log(`Demo ready: ${cards.length} cards, ${SELLERS.length} sellers, ${sold.length} offers, 24 orders, ${DECKS.length} decks.`);
  console.log('Accounts (password: SEED_ADMIN_PASSWORD): mariana@example.com, cartas-del-norte@example.com, carta-brava@example.com');
}

await main();
