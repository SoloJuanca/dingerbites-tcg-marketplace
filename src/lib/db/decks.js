import { query, isUuid } from './index';
import { getDeckGame } from '../decks/games';
import { parseDeck } from '../decks/parseDeck';
import { buildDeckView, pickCover } from '../decks/deckView';
import { pickOffers } from '../decks/pickOffers';

// Not legal in a deck although the name is the same.
const NOT_PLAYABLE_SETS = "World Championship Decks|Collector.s Edition|30th Anniversary Edition|Art Series|Oversize|Jumbo";

// From best to worst. Sealed products are never part of a deck.
const CONDITIONS = ['NM', 'LP', 'MP', 'HP', 'DM'];

// Price of a parcel used to compare sellers; the checkout quotes the real one.
export const ESTIMATED_SHIPPING_MXN = 89;

const CARD_COLUMNS = `c.id, c.name, c.slug, c.image_url, c.tcg_product_id, c.tcg_group_name,
  c.collector_number, c.deck_key, c.deck_number, s.published_on::text AS set_date,
  to_jsonb(c)->'attributes' AS attributes`; // read this way because 006 adds the column and may run later
const IS_PLAYABLE = `c.is_active AND COALESCE(c.tcg_group_name, '') !~* '${NOT_PLAYABLE_SETS}'`;

/** Finds the printings of each line that can be played as the card in the list. */
async function findPrintings(game, lines) {
  const { rows: byCode } = await query(
    `SELECT line.idx, ${CARD_COLUMNS}
     FROM UNNEST($2::int[], $3::text[], $4::text[]) AS line(idx, set_code, number)
     JOIN cards c ON c.tcg_category_id = $1 AND c.deck_number = deck_number_key(line.number)
     LEFT JOIN tcg_sets s ON s.group_id = c.tcg_group_id
     WHERE ${IS_PLAYABLE} AND (line.set_code = '' OR upper(s.abbreviation) = line.set_code)`,
    [
      game.categoryId,
      ...[
        lines.map((_line, idx) => idx),
        lines.map((line) => line.set || ''),
        // A number without a set only identifies a card in One Piece.
        lines.map((line) => (line.set || game.slug === 'one-piece' ? line.number : null))
      ]
    ]
  );
  const codeMatches = lines.map(() => []);
  for (const { idx, ...card } of byCode) codeMatches[idx].push(card);
  if (game.slug === 'one-piece' && lines.every((line) => line.number)) return codeMatches.map(exact);

  // The code gives the name when the list has none, or has it in another language.
  const { rows: byName } = await query(
    `SELECT line.idx, line.source, ${CARD_COLUMNS}, c.name LIKE '%//%' AS is_split
     FROM (
       SELECT idx, 'name' AS source, deck_card_key(name) AS deck_key FROM UNNEST($2::int[], $3::text[]) AS l(idx, name)
       UNION
       SELECT idx, 'code', deck_key FROM UNNEST($4::int[], $5::text[]) AS l(idx, deck_key)
     ) line
     JOIN cards c ON c.tcg_category_id = $1 AND c.deck_key = line.deck_key
     LEFT JOIN tcg_sets s ON s.group_id = c.tcg_group_id
     WHERE ${IS_PLAYABLE}`,
    [
      game.categoryId,
      lines.map((_line, idx) => idx),
      lines.map((line) => line.name),
      byCode.map((card) => card.idx),
      byCode.map((card) => card.deck_key)
    ]
  );
  const nameMatches = lines.map(() => ({ name: [], code: [] }));
  for (const { idx, source, ...card } of byName) nameMatches[idx][source].push(card);

  return lines.map((line, idx) => {
    const { name, code } = nameMatches[idx];
    const codeIds = new Set(codeMatches[idx].map((card) => card.id));
    for (const card of [...name, ...code]) card.is_code = codeIds.has(card.id);
    if (game.slug === 'one-piece') {
      return line.number ? exact(codeMatches[idx]) : byNameOnly(name, 'collector_number');
    }
    const named = name.length > 0 ? sameSplit(name, line.name) : code;
    if (game.slug !== 'pokemon' || line.section === 'trainer' || line.section === 'energy' || isBasicEnergy(line)) {
      return exact(named);
    }
    // Two Pokémon can share the name and be different cards, so the number has to match too.
    if (!line.number) return byNameOnly(named, 'deck_number');
    if (name.length === 0) return exact(codeMatches[idx]);
    const number = line.number.toUpperCase().replace(/^0+(?=.)/, '');
    const numbered = name.filter((card) => card.deck_number === number);
    const sameSet = numbered.filter((card) => codeMatches[idx].some((match) => match.id === card.id));
    return exact(sameSet.length > 0 ? sameSet : numbered);
  });
}

const exact = (cards) => ({ cards, isGuess: false });
/** Without a number, several different cards may have that name: the buyer has to check it. */
const byNameOnly = (cards, field) => ({ cards, isGuess: new Set(cards.map((card) => card[field])).size > 1 });
const isBasicEnergy = (line) => /^(basic )?(grass|fire|water|lightning|psychic|fighting|darkness|metal|fairy) energy$/i.test(line.name);

/** "Bind" and "Bind // Liberate" are different cards with the same front side. */
function sameSplit(cards, name) {
  const same = cards.filter((card) => card.is_split === name.includes('//'));
  return same.length > 0 ? same : cards;
}

async function findOffers(cardIds) {
  const { rows } = await query(
    `SELECT o.id, o.card_id, o.vendor_id, o.condition, o.language, o.printing, o.price,
            (o.stock_quantity - o.reserved_quantity) AS available, v.display_name AS vendor_name
     FROM sellable_offers o JOIN vendors v ON v.id = o.vendor_id
     WHERE o.card_id = ANY($1::uuid[]) AND o.stock_quantity > o.reserved_quantity AND o.condition = ANY($2)`,
    [cardIds, CONDITIONS]
  );
  return rows;
}

/**
 * Says which offers of the marketplace cover a deck list.
 * @param {{ game: string, list: string, minCondition?: string, saveOnShipping?: boolean }} request
 */
export async function quoteDeck({ game: slug, list, minCondition = 'LP', saveOnShipping = true }) {
  const game = getDeckGame(slug);
  const { cards: lines, unread } = parseDeck(list, slug);
  const printings = lines.length > 0 ? await findPrintings(game, lines) : [];

  const cardsById = new Map(printings.flatMap(({ cards }) => cards.map((card) => [card.id, card])));
  const offersByCard = Map.groupBy(await findOffers([...cardsById.keys()]), (offer) => offer.card_id);
  const accepted = new Set(CONDITIONS.slice(0, CONDITIONS.indexOf(minCondition) + 1));

  const candidates = lines.map((line, i) => {
    const ids = [...new Set(printings[i].cards.map((card) => card.id))];
    return ids.flatMap((id) => offersByCard.get(id) || []);
  });
  const plan = pickOffers(
    lines.map((line, i) => ({
      quantity: line.quantity,
      offers: candidates[i].filter((offer) => accepted.has(offer.condition))
    })),
    saveOnShipping ? ESTIMATED_SHIPPING_MXN : 0
  );

  return {
    view: buildDeckView(slug, lines, printings),
    lines: lines.map((line, i) => {
      const picks = plan.picks[i].map(({ offer, quantity }) => toPick(offer, quantity, cardsById.get(offer.card_id)));
      const found = picks.reduce((sum, pick) => sum + pick.quantity, 0);
      const card = pickCover(line, printings[i].cards);
      return {
        name: line.name || card?.name || line.number,
        quantity: line.quantity,
        section: line.section,
        slug: card?.slug || null,
        found,
        picks,
        isGuess: printings[i].isGuess,
        missingReason: found === line.quantity ? null : missingReason(card, candidates[i], accepted)
      };
    }),
    unread,
    estimatedShipping: ESTIMATED_SHIPPING_MXN
  };
}

function missingReason(card, offers, accepted) {
  if (!card) return 'unknown_card';
  return offers.some((offer) => !accepted.has(offer.condition)) ? 'worse_condition' : 'no_stock';
}

/** Same shape as a cart item, so the page can add it as it is. */
function toPick(offer, quantity, card) {
  return {
    id: offer.id,
    offer_id: offer.id,
    card_id: card.id,
    tcg_product_id: card.tcg_product_id,
    slug: card.slug,
    name: card.name,
    image: card.image_url,
    set_name: card.tcg_group_name,
    price: offer.price,
    vendor_id: offer.vendor_id,
    vendor_name: offer.vendor_name,
    condition: offer.condition,
    language: offer.language,
    printing: offer.printing,
    stock_quantity: offer.available,
    quantity
  };
}

/** The deck with the picture and type of each card, to draw it. */
export async function getDeckView(slug, list) {
  const { cards } = parseDeck(list, slug);
  return buildDeckView(slug, cards, cards.length > 0 ? await findPrintings(getDeckGame(slug), cards) : []);
}

/** Adds to each deck the picture of the card that leads it. */
async function withCovers(decks) {
  const covers = new Map();
  for (const [slug, gameDecks] of Map.groupBy(decks, (deck) => deck.game)) {
    const leads = gameDecks.map((deck) => getLeadLine(parseDeck(deck.list, slug).cards));
    if (leads.some((lead) => !lead)) continue; // saved lists always have cards
    const printings = await findPrintings(getDeckGame(slug), leads);
    gameDecks.forEach((deck, i) => covers.set(deck.slug, pickCover(leads[i], printings[i].cards)?.image_url || null));
  }
  return decks.map(({ list, ...deck }) => ({ ...deck, cover: covers.get(deck.slug) || null }));
}

const getLeadLine = (lines) =>
  lines.find((line) => ['legend', 'leader', 'commander'].includes(line.zone)) || lines[0];

// Lists offered by the site and by its partners.

const FIELDS = [
  'game', 'name', 'description', 'source_url', 'list', 'is_published',
  'format', 'player_name', 'event_name', 'event_place', 'event_on', 'event_players', 'event_placing'
];
// As text: a DATE would become a moment in the time zone of the server.
const COLUMNS = '*, event_on::text AS event_on';

/** Decks of the site and of active partners. An admin may have hidden a partner's deck. */
const PUBLIC_DECKS = `FROM decks d LEFT JOIN partners p ON p.id = d.partner_id
  WHERE d.is_published AND d.hidden_at IS NULL AND (d.partner_id IS NULL OR p.is_active)`;
const AUTHOR = 'p.slug AS partner_slug, p.display_name AS partner_name';

export async function listPublishedDecks(game = null, partnerId = null) {
  const { rows } = await query(
    `SELECT d.slug, d.game, d.name, d.description, d.source_url, d.list, d.format, d.player_name, d.event_name, d.event_place,
            d.event_on::text AS event_on, d.event_players, d.event_placing, ${AUTHOR}
     ${PUBLIC_DECKS} AND ($1::text IS NULL OR d.game = $1) AND ($2::uuid IS NULL OR d.partner_id = $2)
     ORDER BY COALESCE(d.event_on, d.created_at::date) DESC, d.created_at DESC LIMIT 200`,
    [game, partnerId]
  );
  return withCovers(rows);
}

export async function getPublishedDeck(slug) {
  const { rows } = await query(
    `SELECT d.*, d.event_on::text AS event_on, ${AUTHOR} ${PUBLIC_DECKS} AND d.slug = $1`,
    [slug]
  );
  return rows[0] || null;
}

/** Every deck of one owner: a partner, or the site when there is no partner. */
export async function listAllDecks(partnerId = null) {
  const { rows } = await query(
    `SELECT ${COLUMNS} FROM decks WHERE partner_id IS NOT DISTINCT FROM $1 ORDER BY created_at DESC LIMIT 500`,
    [partnerId]
  );
  return rows;
}

const slugBase = ({ name, game }) =>
  name.normalize('NFD').toLowerCase().replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || game;

export async function createDeck(data, userId, partnerId = null) {
  const { rows } = await query(
    `INSERT INTO decks (slug, created_by, partner_id, ${FIELDS.join(', ')})
     VALUES ($1 || '-' || substr(gen_random_uuid()::text, 1, 6), $2, $3, ${FIELDS.map((_field, i) => `$${i + 4}`).join(', ')}) RETURNING ${COLUMNS}`,
    [slugBase(data), userId, partnerId, ...FIELDS.map((field) => data[field])]
  );
  return rows[0];
}

/**
 * Saves decks of tournaments. The address ends with the key of the deck, so bringing it again
 * neither repeats it nor undoes what an admin changed. Returns how many are new.
 */
export async function importDecks(decks, userId) {
  const { rows: known } = await query(
    'SELECT right(slug, 12) AS key FROM decks WHERE right(slug, 12) = ANY($1)',
    [decks.map((deck) => deck.key)]
  );
  const knownKeys = new Set(known.map((row) => row.key));
  let added = 0;
  for (const deck of decks.filter(({ key }) => !knownKeys.has(key))) {
    const { rowCount } = await query(
      `INSERT INTO decks (slug, created_by, ${FIELDS.join(', ')})
       VALUES ($1, $2, ${FIELDS.map((_field, i) => `$${i + 3}`).join(', ')}) ON CONFLICT (slug) DO NOTHING`,
      [`${slugBase(deck)}-${deck.key}`, userId, ...FIELDS.map((field) => deck[field])]
    );
    added += rowCount;
  }
  return added;
}

/** Only changes a deck of that owner. The address (slug) never changes, so shared links keep working. */
export async function updateDeck(id, data, partnerId = null) {
  if (!isUuid(id)) return null;
  const { rows } = await query(
    `UPDATE decks SET ${FIELDS.map((field, i) => `${field} = $${i + 3}`).join(', ')}, updated_at = NOW()
     WHERE id = $1 AND partner_id IS NOT DISTINCT FROM $2 RETURNING ${COLUMNS}`,
    [id, partnerId, ...FIELDS.map((field) => data[field])]
  );
  return rows[0] || null;
}

export async function deleteDeck(id, partnerId = null) {
  if (!isUuid(id)) return false;
  const { rowCount } = await query('DELETE FROM decks WHERE id = $1 AND partner_id IS NOT DISTINCT FROM $2', [id, partnerId]);
  return rowCount > 0;
}
