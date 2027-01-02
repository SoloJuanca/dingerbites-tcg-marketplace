import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { query, getPool } from '../db/index.js';
import * as users from '../db/users.js';
import * as partners from '../db/partners.js';
import * as decks from '../db/decks.js';
import { generateToken } from '../auth.js';
import { normalizeDeck } from '../decks/validateDeck.js';
import { getExcerpt, parsePostText } from '../partners/postText.js';
import { normalizePost, normalizeProfile } from '../partners/validatePartner.js';
import { parseVideo } from '../partners/video.js';
import { ValidationError } from '../vendorApplication.js';
import * as adminRoute from '../../app/api/admin/partners/route.js';
import * as invitationRoute from '../../app/api/partner/invitation/route.js';
import * as panelRoute from '../../app/api/partner/route.js';
import * as postRoute from '../../app/api/partner/posts/[id]/route.js';
import * as deckRoute from '../../app/api/partner/decks/[id]/route.js';

process.env.JWT_SECRET ||= 'a-secret-that-only-exists-in-the-tests-0123456789';
delete process.env.BREVO_API_KEY;

let admin, existing, outsider, ana, beto;
const newUser = (email, role) => users.createUser({ email, password_hash: 'x', first_name: 'Ana', last_name: 'Ruiz', role });
const call = (handler, { user, body, params = {}, search = '' } = {}) => handler(
  new Request(`http://localhost/api${search}`, {
    method: body ? 'POST' : 'GET',
    headers: user ? { authorization: `Bearer ${generateToken(user)}` } : {},
    ...(body && { body: JSON.stringify(body) })
  }),
  { params: Promise.resolve(params) }
);
const invite = async (email, display_name) => {
  const response = await call(adminRoute.POST, { user: admin, body: { email, display_name } });
  assert.equal(response.status, 201);
  return new URL((await response.json()).link).searchParams.get('token');
};
const post = (data) => ({ kind: 'blog', title: 'Mi primer torneo', body: 'Hola', is_published: true, ...data });

before(async () => {
  await query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  execFileSync('node', ['scripts/migrate.mjs'], { env: process.env, stdio: 'pipe' });
  admin = await newUser('admin@example.com', 'admin');
  existing = await newUser('ana@example.com');
  outsider = await newUser('otro@example.com');
});

after(() => getPool().end());

test('only an admin can invite', async () => {
  const body = { email: 'x@example.com', display_name: 'X' };
  assert.equal((await call(adminRoute.POST, { body })).status, 401);
  assert.equal((await call(adminRoute.POST, { user: outsider, body })).status, 401);
  assert.equal((await partners.listOpenInvitations()).length, 0);
});

test('an existing account accepts only when its owner is signed in', async () => {
  const old = await invite('ANA@example.com', 'Ana Juega');
  const token = await invite('ana@example.com', 'Ana Juega');
  assert.equal((await partners.listOpenInvitations()).length, 1);
  assert.equal((await call(invitationRoute.GET, { search: `?token=${old}` })).status, 404, 'the replaced link is dead');

  const { rows } = await query('SELECT * FROM partner_invitations');
  assert.equal(JSON.stringify(rows).includes(token), false, 'the token is not stored');

  assert.equal((await call(invitationRoute.POST, { body: { token } })).status, 401);
  assert.equal((await call(invitationRoute.POST, { user: outsider, body: { token } })).status, 403);
  assert.equal(await partners.getPartnerByUserId(outsider.id), null);
  assert.equal((await call(invitationRoute.POST, { user: existing, body: { token } })).status, 201);
  assert.equal((await call(invitationRoute.POST, { user: existing, body: { token } })).status, 404, 'works once');

  ana = await partners.getPartnerByUserId(existing.id);
  assert.equal(ana.slug, 'ana-juega');
  const user = await users.getUserById(existing.id);
  assert.deepEqual([user.is_partner, user.role], [true, 'user']);
  await assert.rejects(partners.createInvitation({ email: 'ana@example.com', displayName: 'A', adminUserId: admin.id }), ValidationError);
});

test('a new account is created with the invited email', async () => {
  const token = await invite('beto@example.com', 'Ana Juega');
  const account = { token, email: 'intruso@example.com', firstName: 'Beto', lastName: 'Luna', password: 'una-clave-larga', termsAccepted: true };
  assert.equal((await call(invitationRoute.POST, { body: { ...account, password: 'corta' } })).status, 400);
  assert.equal((await call(invitationRoute.POST, { body: account })).status, 201);
  const user = await users.getUserByEmail('beto@example.com');
  assert.deepEqual([user.role, user.is_partner], ['user', true]);
  assert.equal(await users.getUserByEmail('intruso@example.com'), null);
  beto = await partners.getPartnerByUserId(user.id);
  assert.match(beto.slug, /^ana-juega-[0-9a-f]{6}$/);
});

test('expired and cancelled invitations do not work', async () => {
  const token = await invite('carla@example.com', 'Carla');
  const [invitation] = await partners.listOpenInvitations();
  await query("UPDATE partner_invitations SET expires_at = NOW() - INTERVAL '1 minute' WHERE id = $1", [invitation.id]);
  assert.equal(await partners.acceptInvitation(token, { user: outsider }), null);
  assert.equal(await partners.cancelInvitation(invitation.id), true);
  assert.equal(await partners.getInvitationByToken(token), null);
});

test('a partner publishes, and cannot touch what others have', async () => {
  const draft = await partners.createPost(ana.id, normalizePost(post({ is_published: false }), ana));
  assert.equal(draft.published_at, null);
  assert.equal((await partners.listPublicPosts()).length, 0);

  const live = await partners.updatePost(draft.id, ana.id, normalizePost(post(), ana, draft));
  assert.ok(live.published_at);
  assert.equal(live.slug, draft.slug);
  assert.equal((await partners.getPublicPost(ana.slug, live.slug)).partner_name, 'Ana Juega');
  assert.equal(await partners.getPublicPost(beto.slug, live.slug), null);

  const betoUser = await users.getUserByEmail('beto@example.com');
  const params = { id: live.id };
  assert.equal((await call(postRoute.PUT, { user: betoUser, params, body: post({ title: 'Robado' }) })).status, 404);
  assert.equal((await call(postRoute.DELETE, { user: betoUser, params })).status, 404);
  assert.equal((await call(panelRoute.GET, { user: outsider })).status, 403);

  const { deck } = normalizeDeck({ game: 'magic', name: 'Burn', list: '4 Lightning Bolt', is_published: true });
  const own = await decks.createDeck(deck, existing.id, ana.id);
  const ofSite = await decks.createDeck(deck, admin.id);
  for (const id of [own.id, ofSite.id]) {
    assert.equal((await call(deckRoute.PUT, { user: betoUser, params: { id }, body: deck })).status, 404);
    assert.equal((await call(deckRoute.DELETE, { user: betoUser, params: { id } })).status, 404);
  }
  assert.deepEqual((await decks.listAllDecks()).map(({ id }) => id), [ofSite.id]);
  assert.deepEqual((await decks.listPublishedDecks(null, ana.id)).map((item) => item.partner_slug), ['ana-juega']);
  assert.equal((await decks.listPublishedDecks('magic')).length, 2);
});

test('an admin hides one thing or the whole partner, and the partner cannot undo it', async () => {
  const [{ id, slug }] = await partners.listPublicPosts();
  const [deck] = await decks.listPublishedDecks(null, ana.id);
  const { id: deckId } = await decks.getPublishedDeck(deck.slug);
  await partners.setContentHidden('post', id, true);
  await partners.setContentHidden('deck', deckId, true);
  await partners.updatePost(id, ana.id, normalizePost(post(), ana));
  assert.equal(await partners.getPublicPost(ana.slug, slug), null);
  assert.equal(await decks.getPublishedDeck(deck.slug), null);
  assert.equal((await partners.listPublishedContent()).length, 2, 'the admin still sees them');
  await partners.setContentHidden('post', id, false);
  await partners.setContentHidden('deck', deckId, false);
  assert.ok(await partners.getPublicPost(ana.slug, slug));

  await partners.setPartnerActive(ana.id, false);
  assert.equal(await partners.getActivePartnerBySlug(ana.slug), null);
  assert.equal(await partners.getPublicPost(ana.slug, slug), null);
  assert.equal(await decks.getPublishedDeck(deck.slug), null);
  assert.equal((await call(panelRoute.GET, { user: existing })).status, 403);
  await partners.setPartnerActive(ana.id, true);
  assert.equal((await call(panelRoute.GET, { user: existing })).status, 200);
});

test('profile: networks, games and images are checked', () => {
  const profile = normalizeProfile({
    display_name: ' Ana  Juega ', games: ['magic', 'magic'], is_active: false, slug: 'otro',
    links: { instagram: '@ana.juega', tiktok: 'https://www.tiktok.com/@ana', website: 'ana.mx', otra: 'https://x.mx', x: '' }
  }, ana);
  assert.deepEqual(profile.links, {
    instagram: 'https://www.instagram.com/ana.juega', tiktok: 'https://www.tiktok.com/@ana', website: 'https://ana.mx/'
  });
  assert.deepEqual([profile.display_name, profile.games], ['Ana Juega', ['magic']]);
  assert.equal('is_active' in profile || 'slug' in profile, false);
  const own = `https://storage.googleapis.com/bucket/partners/${ana.id}/1-a.webp`;
  assert.equal(normalizeProfile({ display_name: 'A', avatar_url: own }, ana).avatar_url, own);
  const bad = [
    { links: { instagram: 'https://evil.com/instagram.com' } }, { links: { website: 'javascript:alert(1)' } },
    { links: { youtube: 'https://youtube.com.evil.mx/@a' } }, { games: ['ajedrez'] }, { avatar_url: 'https://evil.com/a.png' },
    { cover_url: own.replace(ana.id, beto.id) }, { display_name: '  ' }
  ];
  for (const input of bad) assert.throws(() => normalizeProfile({ display_name: 'A', ...input }, ana), ValidationError, JSON.stringify(input));
});

test('videos of YouTube, TikTok and Instagram are recognized', () => {
  const cases = {
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3': ['https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ', false],
    'https://youtu.be/dQw4w9WgXcQ?si=x': ['https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ', false],
    'https://youtube.com/shorts/dQw4w9WgXcQ': ['https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ', true],
    'https://www.tiktok.com/@ana.tcg/video/7301234567890123456?lang=es': ['https://www.tiktok.com/player/v1/7301234567890123456', true],
    'https://www.instagram.com/reel/Cx_y-12AbCd/?igsh=1': ['https://www.instagram.com/reel/Cx_y-12AbCd/embed', true]
  };
  for (const [url, expected] of Object.entries(cases)) {
    const video = parseVideo(url);
    assert.deepEqual([video?.embedUrl, video?.isVertical], expected, url);
  }
  for (const url of ['https://vm.tiktok.com/ZM1/', 'https://www.youtube.com/@ana', 'https://evil.com/watch?v=dQw4w9WgXcQ', 'javascript:alert(1)', '']) {
    assert.equal(parseVideo(url), null, url);
  }
  assert.throws(() => normalizePost({ kind: 'video', title: 'V', video_url: 'https://evil.com/v' }, ana), ValidationError);
});

test('the text of a post becomes data, never HTML or unsafe links', () => {
  const image = `https://storage.googleapis.com/b/partners/${ana.id}/1-a.webp`;
  const blocks = parsePostText(`## Ronda 1\nGané con **Jinx** (https://a.mx/b).\n- uno\n- [dos](https://b.mx)\n\n![mesa](${image})\n![x](https://evil.com/a.png)\n[no](javascript:alert(1)) <b>hola</b>`);
  assert.deepEqual(blocks.map(({ type }) => type), ['heading', 'paragraph', 'list', 'image', 'paragraph']);
  assert.deepEqual(blocks[1].lines[0].map(({ type, href }) => href || type), ['text', 'bold', 'text', 'https://a.mx/b', 'text']);
  assert.equal(blocks[2].lines[1][0].href, 'https://b.mx');
  const hrefs = JSON.stringify(blocks).match(/"href":"[^"]+"/g).join();
  assert.equal(hrefs.includes('javascript'), false);
  assert.equal(getExcerpt('## Hola\n**Uno** dos tres', 12), 'Hola Uno…');
});
