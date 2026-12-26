import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { checkNick } from '../server/moderation.ts';
import type { HostSnapshot } from '../shared/types.ts';
import { Client, CODE, host, http, login, player, startServer, until, wait, type Srv } from './helpers.ts';

let srv: Srv, cookie = '';
before(async () => { srv = await startServer(); cookie = await login(srv); });
after(async () => { await srv.close(); });
const L = (x: string, y = x) => ({ cs: x, en: y });
const Q = (o: any = {}) => ({ type: 'choice', text: L('Kolik je 1 + 1?', 'What is 1 + 1?'), data: { options: ['1', '2', '3', '4'].map((x) => L(x)), correct: 1 }, explanation: L('1 + 1 = 2'), difficulty: 'easy', timeLimit: 20, ...o });
const quiz = (o: any = {}) => ({ title: L('Zkušební kvíz', 'Test quiz'), description: L(''), topicId: 1, published: false, featured: false, questions: [Q()], ...o });

test('every administrator route refuses visitors', async () => {
  for (const [m, p] of [['GET', 'me'], ['GET', 'library'], ['GET', 'quizzes/1'], ['POST', 'quizzes'], ['PUT', 'quizzes/1'], ['PATCH', 'quizzes/1'], ['DELETE', 'quizzes/1'], ['POST', 'topics'], ['PUT', 'topics/1'], ['DELETE', 'topics/1'], ['PUT', 'modes/dino'], ['GET', 'stats']])
    for (const c of ['', 'homi_admin=', 'homi_admin=guess', "homi_admin=' OR 1=1 --"]) assert.equal((await http(srv, m, `/api/admin/${p}`, m === 'GET' ? undefined : {}, c)).status, 401, `${m} ${p}`);
});
test('session cookie is protected; the session and the code are stored only as hashes; logout ends the session', async () => {
  const r = await http(srv, 'POST', '/api/admin/login', { code: CODE }), c = r.headers.get('set-cookie')!; assert.match(c, /HttpOnly/); assert.match(c, /SameSite=Strict/);
  const dump = JSON.stringify([(await srv.db.query(`SELECT * FROM admin_sessions`)).rows, (await srv.db.query(`SELECT * FROM settings`)).rows]); assert.ok(!dump.includes(c.split(';')[0].split('=')[1])); assert.ok(!dump.includes(CODE));
  const k = c.split(';')[0]; assert.equal((await http(srv, 'GET', '/api/admin/me', undefined, k)).status, 200); await http(srv, 'POST', '/api/admin/logout', {}, k); assert.equal((await http(srv, 'GET', '/api/admin/me', undefined, k)).status, 401);
});
test('requests from another website are refused', async () => {
  assert.equal((await http(srv, 'DELETE', '/api/admin/quizzes/1', undefined, cookie, { origin: 'https://evil.example' })).status, 403); assert.equal((await http(srv, 'GET', '/api/admin/quizzes/1', undefined, cookie)).status, 200);
  const r = await fetch(srv.base + '/api/admin/quizzes', { method: 'POST', headers: { cookie, 'content-type': 'text/plain' }, body: JSON.stringify(quiz()) }); assert.equal(r.status, 415);
});
test('create, edit, publish, host, unpublish and delete a quiz', async () => {
  const c = await http(srv, 'POST', '/api/admin/quizzes', quiz({ questions: [Q(), Q({ type: 'truefalse', data: { truth: false }, text: L('2 < 1') }), Q({ type: 'number', data: { answer: -2.5 }, text: L('−5 : 2 = ?') })] }), cookie); assert.equal(c.status, 201); const id = c.body.id;
  const pub = async () => (await http(srv, 'GET', '/api/library')).body.quizzes.find((z: any) => z.id === id); assert.equal(await pub(), undefined, 'drafts stay hidden'); await assert.rejects(host(srv, 'dino', { quizId: id }), /no_quiz/);
  const full = (await http(srv, 'GET', `/api/admin/quizzes/${id}`, undefined, cookie)).body; assert.equal(full.questions.length, 3); const first = full.questions[0].id;
  full.questions[0].text = L('Kolik je 1 + 2?', 'What is 1 + 2?'); full.questions[0].data.correct = 2; full.questions[0].difficulty = 'hard'; full.questions.splice(1, 1); assert.equal((await http(srv, 'PUT', `/api/admin/quizzes/${id}`, full, cookie)).status, 200);
  const again = (await http(srv, 'GET', `/api/admin/quizzes/${id}`, undefined, cookie)).body; assert.equal(again.questions.length, 2); assert.equal(again.questions[0].id, first); assert.equal(again.questions[0].data.correct, 2); assert.equal(again.questions[1].data.answer, -2.5); assert.equal(again.difficulty, 'mixed');
  await http(srv, 'PATCH', `/api/admin/quizzes/${id}`, { published: true }, cookie); assert.equal((await pub()).questionCount, 2); const h = await host(srv, 'dino', { quizId: id }); assert.equal(h.state.rounds, 2); h.close();
  await http(srv, 'PATCH', `/api/admin/quizzes/${id}`, { published: false }, cookie); assert.equal(await pub(), undefined); assert.equal((await http(srv, 'DELETE', `/api/admin/quizzes/${id}`, undefined, cookie)).status, 200); assert.equal((await http(srv, 'GET', `/api/admin/quizzes/${id}`, undefined, cookie)).status, 404);
});
test('saving one quiz cannot change or steal questions of another', async () => {
  const other = (await http(srv, 'GET', '/api/admin/quizzes/2', undefined, cookie)).body; const c = await http(srv, 'POST', '/api/admin/quizzes', quiz({ questions: [Q({ id: other.questions[0].id })] }), cookie); assert.equal(c.status, 201);
  assert.deepEqual((await http(srv, 'GET', '/api/admin/quizzes/2', undefined, cookie)).body.questions[0], other.questions[0]); await http(srv, 'DELETE', `/api/admin/quizzes/${c.body.id}`, undefined, cookie);
});
test('incomplete or wrong quiz data is refused with a reason', async () => {
  const bad: [any, string][] = [[quiz({ title: { cs: 'Jen česky' } }), 'both_languages'], [quiz({ questions: [Q({ text: { cs: 'a', en: '' } })] }), 'both_languages'], [quiz({ questions: [Q({ data: { options: [L('1')], correct: 0 } })] }), 'four_options'], [quiz({ questions: [Q({ data: { options: ['1', '1', '2', '3'].map((x) => L(x)), correct: 0 } })] }), 'same_options'],
    [quiz({ questions: [Q({ type: 'number', data: { answer: '5' } })] }), 'no_correct'], [quiz({ questions: [Q({ type: 'truefalse', data: {} })] }), 'no_correct'], [quiz({ questions: [Q({ timeLimit: 1 })] }), 'bad_number'], [quiz({ topicId: 999999 }), 'no_topic'], [quiz({ published: true, questions: [] }), 'publish_empty'], [{}, 'both_languages'], [[], 'both_languages']];
  for (const [b, e] of bad) { const r = await http(srv, 'POST', '/api/admin/quizzes', b, cookie); assert.equal(r.status, 400); assert.equal(r.body.error, e); }
  for (const p of ['quizzes/abc', 'quizzes/0', 'quizzes/99999999999999', "quizzes/1'--"]) assert.equal((await http(srv, 'GET', `/api/admin/${encodeURI(p)}`, undefined, cookie)).status, 404, p);
  const r = await fetch(srv.base + '/api/admin/quizzes', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: '{broken' }); assert.equal(r.status, 400); assert.doesNotMatch(await r.text(), /at |node_modules/);
});
test('topics: create, edit, protected while used, delete', async () => {
  const c = await http(srv, 'POST', '/api/admin/topics', { name: L('Logika', 'Logic'), grade: 6, subjectId: 1 }, cookie); assert.equal(c.status, 201); assert.equal((await http(srv, 'PUT', `/api/admin/topics/${c.body.id}`, { name: L('Hlavolamy', 'Puzzles'), grade: 7, subjectId: 1 }, cookie)).status, 200);
  assert.equal((await http(srv, 'DELETE', '/api/admin/topics/1', undefined, cookie)).body.error, 'topic_used'); assert.equal((await http(srv, 'DELETE', `/api/admin/topics/${c.body.id}`, undefined, cookie)).status, 200);
});
test('a game mode can be switched off, but never the last one', async () => {
  const set = (m: string, enabled: unknown) => http(srv, 'PUT', `/api/admin/modes/${m}`, { enabled }, cookie);
  assert.deepEqual((await http(srv, 'GET', '/api/modes')).body.map((m: any) => m.id).sort(), ['blackout', 'cyber', 'dino', 'fight', 'homiquiz', 'lava', 'loop', 'robot', 'starforge', 'sums', 'teacher', 'treasure', 'wild']);
  assert.equal((await set('dino', 'no')).status, 400); assert.equal((await set('nothing', false)).status, 404);
  await set('dino', false); await assert.rejects(host(srv, 'dino'), /mode_off/);
  for (const m of ['sums', 'fight', 'robot', 'loop', 'blackout', 'teacher', 'homiquiz', 'starforge', 'cyber', 'treasure', 'lava']) await set(m, false); assert.equal((await set('wild', false)).body.error, 'last_mode'); for (const m of ['sums', 'fight', 'robot', 'loop', 'blackout', 'teacher', 'homiquiz', 'starforge', 'dino', 'cyber', 'treasure', 'lava']) await set(m, true);
  assert.equal((await http(srv, 'PUT', '/api/admin/modes/dino', { enabled: false })).status, 401, 'only the administrator');
});
test('public pages expose no answers, drafts or secrets', async () => {
  const r = await http(srv, 'GET', '/api/library'); assert.doesNotMatch(r.text, /"correct"|"answer"|"truth"|explanation|hash/); assert.equal(r.headers.get('x-powered-by'), null); assert.match(r.headers.get('content-security-policy')!, /default-src 'self'/); assert.equal((await http(srv, 'GET', '/api/nothing')).status, 404);
});

const OK = ['Eva', 'Anna', 'Ana', 'Štěpán', 'Žofie', 'Hráč 11', 'Super Petr', 'Matěj_07', 'Tomáš', 'Kačka', 'Řehoř', 'Bassist', 'Analog', 'Classic', 'Sussex', 'Pikachu', 'Kokos', 'Pickle', 'Šípek', 'Medvěd', 'Sergej', 'Dickens', 'Voleyball', 'Assassin', 'Hostýn', 'Montenegro', 'Scunny', 'Nigel', 'Jára', 'Kateřina', 'Piškot', 'Picasso', 'Hello 123', 'Ema 55', 'Bot 55', 'Tom 5'];
const BAD = ['Tom 88', '1488', 'SS man', '$$', 'kurva', 'KuRvA', 'k u r v a', 'k.u.r.v.a', 'kuuurva', 'kurv4', 'píča', 'P1ča', 'čurák', 'curaak', 'debil', 'D3b1l', 'zmrd', 'hovno', 'mrdka', 'fuck', 'F.U.C.K', 'fuuuck', 'sh1t', '$hit', 'b!tch', 'ass', 'a.s.s', 'n1gger', 'Hitler', 'nazi boy', 'sex', 'porno', 'кurva', 'fυck', 'ＦＵＣＫ', 'idiot', 'kokot99', 'retard', 'kys'];
const FAKE = ['admin', 'Adm1n', 'Administrator', 'Učitel', 'UČITELKA', 'teacher', 'HOMIverse', 'Moderátor', 'Pan učitel', 'System'];
test('nicknames: ordinary ones pass, vulgar, hidden and impersonating ones do not', () => {
  assert.deepEqual(OK.filter((n) => !checkNick(n).ok), []); assert.deepEqual(BAD.filter((n) => checkNick(n).ok), []); assert.deepEqual(FAKE.filter((n) => checkNick(n).ok), []);
  for (const n of ['', '   ', 'x'.repeat(17), '<b>x</b>', 'a@b.cz', 'www.web.cz', '777123456', '...', '​​', null, 5, {}]) assert.equal(checkNick(n as any).ok, false, String(n));
});
test('teacher removes, bans and renames; copying a nickname is refused', async () => {
  const h = await host(srv, 'wild'), a = await player(srv, h.pin, 'Alice'), b = await player(srv, h.pin, 'Bob'); await assert.rejects(player(srv, h.pin, 'ALICE'), /nick_taken/); await assert.rejects(player(srv, h.pin, 'Al ice'), /nick_taken/); await assert.rejects(player(srv, h.pin, 'kurva'), /nick_blocked/);
  const id = a.state.me.id; assert.equal((await h.call('host:rename', { id, nick: 'debil' })).ok, false); assert.equal((await h.call('host:rename', { id, nick: 'Alička' })).ok, true); await until(() => a.state.me.nick === 'Alička');
  assert.equal((await h.call('host:remove', { id, ban: true })).ok, true); await until(() => a.kicked === 'banned'); const c = new Client(srv.base); assert.deepEqual(await c.call('player:join', { pin: h.pin, nick: 'Znovu', avatar: {}, oldToken: a.token }), { ok: false, error: 'banned' }); assert.equal((await c.call('player:resume', { pin: h.pin, token: a.token })).ok, false); assert.equal((await a.call('player:chat', { msg: 0 })).ok, false); for (const x of [h, a, b, c]) x.close();
});
test('students cannot use teacher controls, strangers cannot use any', async () => {
  const h = await host(srv, 'dino'), a = await player(srv, h.pin, 'Alice'), x = new Client(srv.base);
  for (const e of ['next', 'pause', 'continue', 'end', 'remove', 'rename', 'team', 'chat', 'lock', 'close']) for (const c of [a, x]) assert.deepEqual(await c.call(`host:${e}`, { id: a.state.me.id, pin: h.pin, hostToken: h.token }), { ok: false, error: 'not_host' });
  for (const e of ['ready', 'avatar', 'chat', 'answer']) assert.deepEqual(await x.call(`player:${e}`, { pin: h.pin }), { ok: false, error: 'not_joined' }); for (const c of [h, a, x]) c.close();
});
test('chat accepts only prepared messages, limits spam and can be switched off', async () => {
  const h = await host(srv, 'dino'), a = await player(srv, h.pin, 'Alice'), b = await player(srv, h.pin, 'Bob'); assert.equal((await a.call('player:chat', { msg: 3 })).ok, true); await until(() => b.chats.length === 1 && h.state && b.chats[0].msg === 3);
  assert.deepEqual(await a.call('player:chat', { msg: 1 }), { ok: false, error: 'slow_down' }); for (const m of ['text', -1, 8, 1.5, null, { x: 1 }]) assert.equal((await b.call('player:chat', { msg: m })).ok, false); await h.call('host:chat', { on: false }); assert.deepEqual(await b.call('player:chat', { msg: 0 }), { ok: false, error: 'chat_off' }); for (const c of [h, a, b]) c.close();
});
test('broken and hostile messages do not hurt the server', async () => {
  const h = await host(srv, 'cyber'), x = new Client(srv.base); for (const v of [null, undefined, 5, 'x', [], { pin: {} }, { pin: '__proto__' }, { pin: h.pin, nick: { a: 1 }, avatar: 'x' }]) for (const e of ['player:join', 'player:resume', 'host:resume', 'player:check']) { const r = await x.call(e, v); assert.equal(r.ok, e === 'player:check' && (v as any)?.pin === h.pin); await wait(40); }
  for (const v of [null, {}, { mode: 'x', quizId: 1 }, { mode: 'dino', quizId: 'a' }, { mode: 'dino', quizId: 10 ** 12 }]) assert.equal((await x.call('host:create', v)).ok, false);
  const j = await x.call('player:join', { pin: h.pin, nick: 'Avatar', avatar: { char: '<script>', color: 99, hat: 'x', __proto__: { a: 1 } } }); assert.equal(j.ok, true); await until(() => x.state); assert.equal(x.state.me.avatar.char, 'fox');
  const big = new Client(srv.base); await until(() => big.s.connected); big.s.emit('player:join', { nick: 'x'.repeat(100000) }); await until(() => !big.s.connected); assert.equal((await http(srv, 'GET', '/api/health')).status, 200); for (const c of [h, x, big]) c.close();
});
test('flooding one connection is slowed down, others keep working', async () => {
  const h = await host(srv, 'cyber'), a = await player(srv, h.pin, 'Alice'), b = await player(srv, h.pin, 'Bob'); let n = 0; for (let i = 0; i < 500; i++) a.s.emit('player:ready', {}, () => n++); await wait(600); assert.ok(n < 70, String(n)); assert.equal((await b.call('player:chat', { msg: 0 })).ok, true); for (const c of [h, a, b]) c.close();
});
test('guessing PINs is limited', async () => {
  let limited = false; for (let k = 0; k < 4 && !limited; k++) { const c = new Client<HostSnapshot>(srv.base); for (let i = 0; i < 35; i++) { const r: any = await c.call('player:check', { pin: String(1000 + i) }); if (r.error === 'slow_down') { limited = true; break; } } c.close(); } assert.ok(limited);
});
test('guessing the administrator code is limited, even in parallel', async () => {
  const r = await Promise.all(Array.from({ length: 20 }, (_, i) => http(srv, 'POST', '/api/admin/login', { code: `guess-${i}` }))); assert.equal(r.filter((x) => x.status === 401).length, 8); assert.equal(r.filter((x) => x.status === 429).length, 12); assert.equal((await http(srv, 'POST', '/api/admin/login', { code: CODE })).status, 429);
});
