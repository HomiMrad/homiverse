/** Plays every mode in real Chrome: one host window and several phones. Saves screenshots to test-output/. */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';
import { ENGINE_MODES, MODES } from '../shared/modes.ts';
import { PARTS } from '../shared/crew.ts';
import { CODE, right, startServer, until, wrong } from './helpers.ts';

const OUT = 'test-output'; mkdirSync(OUT, { recursive: true });
const srv = await startServer(1), axe = readFileSync('node_modules/axe-core/axe.min.js', 'utf8');
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const problems: string[] = [], done: string[] = [];
const ok = (name: string) => { done.push(name); console.log('ok  ', name); };
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true };
async function open(path: string, o: any = {}, lang = 'cs') {
  const ctx = await browser.newContext(o); await ctx.addInitScript((l) => { if (!localStorage.getItem('homi.lang')) localStorage.setItem('homi.lang', l); }, lang);
  const p = await ctx.newPage(); p.on('pageerror', (e) => problems.push(`script error on ${p.url()}: ${e.message}`)); p.on('console', (m) => { if (m.type() === 'error' && !/status of 4\d\d/.test(m.text())) problems.push(`console ${p.url()}: ${m.text()}`); });
  await p.goto(srv.base + path); return p;
}
async function look(p: Page, name: string, full = false) {
  await p.waitForTimeout(650);
  const wide = await p.evaluate(() => { const w = document.documentElement.clientWidth; return document.documentElement.scrollWidth > w + 1 ? [...document.querySelectorAll('main *, header *, footer *')].filter((e) => e.getBoundingClientRect().right > w + 2).slice(0, 3).map((e) => e.className || e.tagName).join(' | ') : ''; }); if (wide) problems.push(`${name}: page is wider than the screen (${wide})`);
  const a: any = await p.evaluate(axe + `;axe.run(document,{runOnly:['wcag2a','wcag2aa'],resultTypes:['violations']})`); for (const v of a.violations) problems.push(`${name}: accessibility ${v.id} ×${v.nodes.length}: ${v.nodes[0].target} ${v.nodes[0].any[0]?.message ?? ''}`);
  await p.screenshot({ path: `${OUT}/${name}.png`, fullPage: full });
}
const only = process.argv[2];

if (!only || only === 'pages') {
  for (const lang of ['cs', 'en']) for (const [size, o] of [['desktop', { viewport: { width: 1440, height: 900 } }], ['phone', PHONE], ['tablet', { viewport: { width: 820, height: 1180 } }]] as const) {
    if (lang === 'en' && size === 'tablet') continue;
    for (const [name, path] of [['home', '/'], ['play', '/play'], ['library', '/quizzes?grade=6'], ['setup', '/host?quiz=30&mode=treasure'], ['choose', '/host'], ['join', '/join'], ['settings', '/settings'], ['privacy', '/privacy'], ['terms', '/terms'], ['admin-login', '/admin'], ['404', '/nic']]) {
      const p = await open(path, o, lang); await p.waitForLoadState('networkidle'); await look(p, `page-${name}-${lang}-${size}`, true);
      // the language picker names every language in its own language, so it is left out of this check
      const body = await p.evaluate(() => { const c = document.body.cloneNode(true) as HTMLElement; c.querySelectorAll('.lang, select').forEach((x) => x.remove()); return c.innerText; });
      if (lang === 'en' && /[ěščřžýůďťň]/i.test(body)) problems.push(`${name}: Czech text in the English version: ${body.match(/\S*[ěščřžýůďťň]\S*/i)}`); await p.context().close();
    }
  }
  ok('all pages in Czech and English on desktop, tablet and phone');
  const p = await open('/', { viewport: { width: 1280, height: 800 } }); await p.getByRole('button', { name: '−1', exact: true }).click(); await p.getByText('Vedle.').waitFor(); await p.getByRole('button', { name: '2', exact: true }).click(); await p.getByText('Přesně tam!').waitFor(); ok('number line on the home page');
  await p.locator('.top-tools select.lang-select').selectOption('en'); await p.getByRole('heading', { name: 'Maths the whole class plays' }).waitFor(); await p.reload(); await p.getByRole('heading', { name: 'Maths the whole class plays' }).waitFor(); assert.equal(await p.evaluate(() => document.documentElement.lang), 'en'); ok('language switch, remembered after reload');
  await p.goto(srv.base + '/quizzes'); await p.getByRole('button', { name: 'Grade 6' }).click(); await p.getByLabel('Subject', { exact: true }).selectOption({ label: 'Mathematics' }); await p.getByLabel('Difficulty', { exact: true }).selectOption('hard'); await p.getByText('Quizzes found: 10').waitFor(); await p.getByLabel('Topic', { exact: true }).selectOption({ label: 'The number line' }); await p.getByText('Quizzes found: 1', { exact: true }).waitFor(); ok('library filters'); await p.context().close();
}

const names = ['Liška Ema', 'Kuba', 'Štěpán 7', 'Zuzka'];
for (const m of MODES) {
  if ((only && only !== m.id) || ENGINE_MODES.includes(m.id)) continue;
  const h = await open(`/host?quiz=${m.id === 'dino' ? 35 : 30}&mode=${m.id}`, { viewport: { width: 1440, height: 810 } });
  // the host drives every step here, so the screenshots below catch each screen; the automatic timing is tested on its own further down
  await h.getByRole('switch', { name: 'Po výsledku pokračovat automaticky' }).click();
  // every mode can be played both ways: Pack Hunt is switched to teams here, Rocket Race and Egg Rush start in teams
  const teams = m.team || m.id === 'wild', sw = h.getByRole('switch', { name: 'Hrát ve dvou týmech' });
  assert.equal(await sw.isChecked(), m.team, `${m.id} starts ${m.team ? 'in teams' : 'solo'}`); if (teams !== m.team) await sw.click();
  await h.getByRole('button', { name: 'Vytvořit místnost' }).click(); await h.waitForURL('**/host/room'); const pin = (await h.locator('.pin').getAttribute('aria-label'))!.replace(/ /g, '');
  // the QR code on the screen really contains the join address
  await h.locator('img.qr').waitFor(); const { default: jsQR } = await import('jsqr'); const px = await h.evaluate(async () => { const i = document.querySelector('img.qr') as HTMLImageElement; await i.decode(); const c = document.createElement('canvas'); c.width = c.height = 400; const g = c.getContext('2d')!; g.drawImage(i, 0, 0, 400, 400); return [...g.getImageData(0, 0, 400, 400).data]; }); const url = (jsQR as any)(new Uint8ClampedArray(px), 400, 400).data as string; assert.ok(url.endsWith(`/join/${pin}`), url);
  const phones: Page[] = [];
  for (const [i, n] of names.entries()) {
    const p = await open(i % 2 ? '/join' : new URL(url).pathname, i === 3 ? { ...PHONE, viewport: { width: 360, height: 640 } } : PHONE, i === 1 ? 'en' : 'cs'), en = i === 1;
    if (i % 2) { await p.locator('#pin').fill(pin); await p.getByRole('button', { name: en ? 'Continue' : 'Pokračovat' }).click(); }
    if (i === 0 && m.id === 'starforge') { await p.locator('#nick').fill('debil'); await p.getByRole('button', { name: 'Vstoupit do hry' }).click(); await p.getByText('není vhodná').waitFor(); await p.getByRole('button', { name: 'Lední medvěd' }).click(); await p.getByRole('tab', { name: 'Prostředí' }).click(); await p.getByRole('button', { name: 'Pravěk' }).click(); await p.getByRole('tab', { name: 'Na hlavu' }).click(); await p.getByRole('button', { name: 'Koruna' }).click(); await look(p, 'join-avatar'); ok('bad nickname refused; polar bear with a crown in a prehistoric land'); }
    await p.locator('#nick').fill(n); await p.getByRole('button', { name: en ? 'Enter the game' : 'Vstoupit do hry' }).click(); await p.waitForURL('**/game'); await p.locator('.me-card').waitFor(); phones.push(p);
  }
  await h.locator('.crowd li').nth(3).waitFor(); await phones[0].getByRole('button', { name: 'Hodně štěstí!' }).click(); await h.getByText('Hodně štěstí!').waitFor(); await phones[1].locator('.chat-log').getByText('Good luck!').waitFor(); await look(h, `${m.id}-1-lobby`); await look(phones[0], `${m.id}-1-lobby-phone`, true);
  await h.getByRole('button', { name: 'Spustit hru' }).click(); for (const p of phones) await p.locator('.ptut').waitFor(); await look(phones[1], `${m.id}-2-tutorial-phone-en`); await look(phones[0], `${m.id}-2-tutorial-phone`);
  await phones[1].getByRole('button', { name: 'Got it' }).click(); await phones[1].getByText('Waiting for the host').waitFor(); await phones[0].getByRole('button', { name: 'Rozumím' }).click(); await h.getByText('Připraveno: 2 z 4').waitFor(); await look(h, `${m.id}-2-tutorial`);
  assert.equal(await h.locator('.tut-host li').count(), teams ? 3 : 2, 'two rules, plus the team rule in teams');
  await h.getByRole('button', { name: 'Začít hrát' }).click();
  const room = srv.rooms.map.get(pin)!, rounds = room.rounds, shot = new Set<string>();
  for (let r = 1; r <= rounds; r++) {
    for (const p of [h, ...phones]) await p.locator('.q-text').first().waitFor({ timeout: 20000 }); const q = room.question!;
    if (!shot.has(q.type)) { shot.add(q.type); await look(h, `${m.id}-3-question-${q.type}`); await look(phones[3], `${m.id}-3-question-${q.type}-phone`); }
    if (r === 2) { await h.getByRole('button', { name: 'Pozastavit' }).click(); await phones[0].getByText('Hra je pozastavená').waitFor(); await h.getByRole('button', { name: 'Pokračovat' }).click(); await phones[0].getByText('Hra je pozastavená').waitFor({ state: 'detached' }); }
    if (r === 3) { await phones[2].reload(); await phones[2].locator('.q-text').waitFor(); await h.reload(); await h.locator('.q-text').waitFor(); }
    for (const [i, p] of phones.entries()) {
      const a = (i === 2 && r % 2) || (i === 3 && r % 3 === 0) ? wrong(srv, pin) : right(srv, pin);
      if (q.type === 'choice') await p.locator('.opt').nth(a).click(); else if (q.type === 'truefalse') await p.locator('.opt').nth(a ? 0 : 1).click();
      else { if (a < 0) await p.locator('.keypad .fn').first().click(); for (const c of String(Math.abs(a))) await p.locator('.keypad > div').first().getByText(c === '.' ? (i === 1 ? '.' : ',') : c, { exact: true }).click(); await p.locator('.keypad .primary').click(); }
      if (i === 0) { await p.locator('.wait .my-status').waitFor(); if (r === 1 || r === 6) await look(p, `${m.id}-4-sent-${r}-phone`); }
    }
    for (const p of phones) await p.locator('.rv').waitFor(); if (r === 1) { await look(h, `${m.id}-5-reveal`); await look(phones[0], `${m.id}-5-right-phone`); await look(phones[2], `${m.id}-5-wrong-phone`); }
    if (r === rounds - 1) { await look(h, `${m.id}-6-board`); await look(phones[3], `${m.id}-6-reveal-small-phone`); }
    // the game is on the big screen and on every phone
    assert.equal(await h.locator('.mode-board').count(), 1, `${m.id}: board on the big screen`);
    if (teams) assert.equal(await h.locator('.mode-board .team-score').count(), 1, `${m.id}: team score on the big screen`);
    await h.getByRole('button', { name: 'Dál' }).click();
    if (r < rounds) for (const p of phones) await p.locator('.q-text').first().waitFor({ timeout: 20000 });
    if (r === 4) { await h.getByRole('tab', { name: 'Přehled' }).click(); await look(h, `${m.id}-9-stats`, true); await h.getByRole('tab', { name: 'Pořadí' }).click(); }
  }
  await h.locator('.podium').waitFor(); for (const p of phones) await p.locator('.presults').waitFor(); await h.waitForTimeout(900); await look(h, `${m.id}-10-results`, true); await look(phones[0], `${m.id}-10-results-phone`, true); await look(phones[1], `${m.id}-10-results-phone-en`, true); assert.doesNotMatch(await phones[1].locator('body').innerText(), /Výsledky|Vítěz|bodů|místo|vajec|políč|stopy/);
  await h.getByRole('button', { name: 'Hostovat další hru' }).click(); await h.waitForURL('**/host'); await phones[0].getByText('Hostitel zavřel místnost').waitFor(); ok(`${m.id}: whole game with ${rounds} questions, pause, reload of host and player`); for (const p of [h, ...phones]) await p.context().close();
}

// 3.0: Homi Robot, Smyčka and Blackout, with real taps on four phones, plus the teacher's buttons
for (const mode of ['robot', 'loop', 'blackout', 'teacher'] as const) {
  if (only && only !== mode && only !== 'crew') continue;
  const h = await open(`/host?quiz=${mode === 'loop' ? 160 : 30}&mode=${mode}`, { viewport: { width: 1440, height: 810 } });
  await h.getByLabel(mode === 'teacher' ? 'Síla Admina' : 'Obtížnost hry').selectOption('easy'); await look(h, `${mode}-0-setup`, true);
  await h.getByRole('button', { name: 'Vytvořit místnost' }).click(); await h.waitForURL('**/host/room'); const pin = (await h.locator('.pin').getAttribute('aria-label'))!.replace(/ /g, ''), room = srv.rooms.map.get(pin)!;
  const phones: Page[] = [];
  for (const [i, n] of ['Ada', 'Bořek', 'Cecílie', 'Dan'].entries()) { const p = await open(`/join/${pin}`, i === 3 ? { ...PHONE, viewport: { width: 360, height: 640 } } : PHONE, ['cs', 'en', 'uk', 'cs'][i]); await p.locator('#nick').fill(n); await p.locator('form button.primary, form .btn.primary').first().click(); await p.waitForURL('**/game'); phones.push(p); }
  await h.locator('.crowd li').nth(3).waitFor(); await look(h, `${mode}-1-lobby`); await h.getByRole('button', { name: 'Spustit hru' }).click(); await phones[0].locator('.ptut').waitFor(); await look(phones[0], `${mode}-2-tutorial-phone`); await look(phones[2], `${mode}-2-tutorial-phone-uk`); await look(h, `${mode}-2-tutorial`);
  await h.getByRole('button', { name: 'Začít hrát' }).click();
  if (mode === 'teacher') {
    await h.locator('.boss-pad').waitFor({ timeout: 12000 }); const f = room.fight! as any; f.stageT = 8000; await until(() => f.stage === 'run'); f.laserCd = 0; await h.locator('.bp-laser:not([disabled])').waitFor(); await h.keyboard.press('1'); await until(() => f.lasers.length > 0); await look(h, 'teacher-3-run');
    f.stage = 'rest'; f.stageT = 1e6; await until(() => f.stage === 'fight'); f.boss.hp = f.boss.max = 1e5; if (f.stage !== 'fight') f.stage = 'fight'; f.boss.next = 0; f.boss.minions = 0; await h.waitForTimeout(300); await h.locator('.bp-stomp:not([disabled])').click(); await until(() => f.boss.act === 'slam'); await h.locator('.bp-minions:not([disabled])').click(); await until(() => f.minions.length > 0); await look(h, 'teacher-4-arena'); await look(phones[0], 'teacher-4-arena-phone');
    await h.getByRole('button', { name: 'Ukončit' }).first().click(); await h.locator('dialog .btn.danger, dialog .btn.primary').first().click(); await h.locator('.fight-host-res').waitFor(); ok('teacher: his buttons and keys start the attacks'); for (const p of [h, ...phones]) await p.context().close(); continue;
  }
  await phones[0].locator('.crew-play').waitFor({ timeout: 12000 }); await h.locator('.crew-host svg').first().waitFor(); const g = room.crew as any, P = (i: number) => g.cp.get(room.players[i].id)!;
  /** taps an answer on a phone the way a pupil would */
  const tap = async (i: number, good: boolean) => { const x = P(i), q = x.problem?.q; if (!q) return; const p = phones[i], before = x.stats.right + x.stats.wrong, a = q.type === 'choice' ? (q.data.correct! + (good ? 0 : 1)) % 4 : q.type === 'truefalse' ? q.data.truth === good : q.data.answer! + (good ? 0 : 1);
    if (q.type === 'choice') await p.locator('.cq .opt').nth(a as number).click(); else if (q.type === 'truefalse') await p.locator('.cq .opt').nth(a ? 0 : 1).click(); else { if ((a as number) < 0) await p.locator('.keypad .fn').first().click(); for (const c of String(Math.abs(a as number))) await p.locator('.keypad > div').first().getByText(c === '.' ? (i === 0 || i === 3 ? ',' : '.') : c, { exact: true }).click(); await p.locator('.keypad .primary').click(); }
    await until(() => x.stats.right + x.stats.wrong > before); if (P(i).stats.right + P(i).stats.wrong !== before + 1) problems.push(`${mode}: one tap counted twice`); };
  await look(h, `${mode}-3-start`); await look(phones[0], `${mode}-3-question-phone`); await look(phones[3], `${mode}-3-question-small-phone`); await look(phones[2], `${mode}-3-question-phone-uk`);
  await tap(0, false); await phones[0].locator('.cq.nok').waitFor(); await look(phones[0], `${mode}-4-wrong-phone`); await phones[0].locator('.cq.nok .btn:not([disabled])').click(); await tap(1, true); await phones[1].locator('.cq.ok').waitFor(); await phones[1].locator('.cq.ok').waitFor({ state: 'detached' });
  await h.getByRole('button', { name: 'Pozastavit' }).click(); await phones[0].getByText('Hra je pozastavená').waitFor(); const c0 = g.clock; await h.waitForTimeout(700); assert.equal(g.clock, c0, 'a pause stops the game'); await h.getByRole('button', { name: 'Pokračovat' }).click(); await phones[2].reload(); await phones[2].locator('.crew-play').waitFor(); await h.reload(); await h.locator('.crew-host').waitFor();
  if (mode === 'robot') {
    const who = (part: string) => room.players.findIndex((p) => g.parts.get(p.id) === part), btn = (i: number) => phones[i].locator('.c-act:not([disabled])'), act = (i: number) => ({ waitFor: () => btn(i).waitFor(), click: async () => { await btn(i).waitFor(); await btn(i).dispatchEvent('pointerdown'); } });
    g.gap = 1e9; g.charge = { left: 100, right: 100, shield: 100, legs: 100 }; g.touch(); await act(who('left')).waitFor(); await look(h, 'robot-5-charged'); await look(phones[who('left')], 'robot-5-charged-phone'); await act(who('left')).click(); await act(who('right')).click(); await until(() => g.monster < 100); await h.waitForTimeout(150); await h.screenshot({ path: `${OUT}/robot-6-punch.png` });
    g.gap = 0; await until(() => g.attack); g.attack = { kind: 'fire', left: 6000, guarded: false }; g.touch('fire'); await h.locator('.k-fire').waitFor(); await h.screenshot({ path: `${OUT}/robot-7-fire.png` }); await act(who('shield')).click(); await until(() => g.attack?.guarded); g.attack.left = 300; await until(() => g.stun > 0); await look(h, 'robot-8-stunned');
    g.gap = 1e9; g.attack = { kind: 'stomp', left: 2600, guarded: false }; g.touch('stomp'); await h.waitForTimeout(700); await h.screenshot({ path: `${OUT}/robot-8-stomp.png` }); await until(() => g.robot < 100);
    g.monster = 68; g.charge = { left: 100, right: 100, shield: 0, legs: 0 }; g.touch(); await act(who('left')).click(); await act(who('right')).click(); await until(() => g.stage === 'swap'); await look(h, 'robot-9-swap'); await look(phones[0], 'robot-9-swap-phone'); assert.deepEqual([...new Set(g.parts.values())].length, PARTS.length); await until(() => g.stage === 'fight', 9000);
    g.monster = 3; g.charge = { left: 100, right: 100, shield: 0, legs: 0 }; g.touch(); await act(who('left')).click(); await act(who('right')).click();
  } else if (mode === 'loop') {
    g.left = 26000; await h.waitForTimeout(1300); await look(h, 'loop-5-day'); g.left = 300; await until(() => g.stage === 'rewind'); await h.waitForTimeout(2500); await look(h, 'loop-6-rewind'); await look(phones[0], 'loop-6-rewind-phone'); await until(() => g.stage === 'day', 12000); await phones[0].locator('.cq .q-text').waitFor();
    for (const c of g.cards) if (c.by !== room.players[1].id) c.done = true; for (const x of g.cp.values()) if (x.p !== room.players[1]) x.problem = null; g.touch(); await tap(1, true); for (const c of g.cards) c.done = c.by !== room.players[1].id; await phones[1].locator('.cq .q-text').waitFor(); await phones[1].locator('.cq.ok').waitFor({ state: 'detached' }); if (!g.winner) await tap(1, true);
  } else {
    g.units = 9; g.left = 200; await until(() => g.stage === 'vote'); g.left = 1e6; for (const p of phones) await p.locator('.c-vote').waitFor(); await look(phones[0], 'blackout-5-vote-phone'); await look(phones[3], 'blackout-5-vote-small-phone', true);
    for (const [i, p] of phones.entries()) for (let k = 0; k < 3; k++) await p.locator('.c-chips button:last-child').nth(i === 0 ? 0 : (i + k) % 4).click(); await until(() => g.votes.size === 4); await look(h, 'blackout-6-vote'); g.left = Math.min(g.left, 400); await until(() => g.stage === 'storm'); g.left = 9000; await h.waitForTimeout(250); await h.screenshot({ path: `${OUT}/blackout-7-storm.png` }); await look(phones[0], 'blackout-7-storm-phone'); g.left = 100; await until(() => g.stage === 'power'); assert.equal(g.night, 2);
    g.lights = [3, 2, 1, 0]; g.touch(); await look(h, 'blackout-8-dark'); g.night = 5; g.stage = 'storm'; g.left = 100;
  }
  await until(() => g.winner === 'class', 9000); await phones[0].locator('.c-over').waitFor(); await h.waitForTimeout(500); await h.screenshot({ path: `${OUT}/${mode}-10-won.png` });
  await h.locator('.crew-hres').waitFor({ timeout: 12000 }); for (const p of phones) await p.locator('.crew-res').waitFor(); await look(h, `${mode}-11-results`, true); await look(phones[0], `${mode}-11-results-phone`, true); assert.ok(await phones[0].locator('.coins-earned').isVisible()); assert.doesNotMatch(await phones[1].locator('main').innerText(), /[ěščřžů]/);
  ok(`${mode}: whole game on four phones, a mistake, pause, reload and the results`); for (const p of [h, ...phones]) await p.context().close();
}

// Secret Physicist in real Chrome: the new setup, roles, the ship, a task, sabotage, a knockout, a meeting and the end.
if (!only || only === 'sums') {
  const { TASKS } = await import('../shared/sums.ts');
  const h = await open('/host', { viewport: { width: 1440, height: 900 } });
  await h.getByRole('button', { name: /Záporná čísla/ }).click(); await h.getByRole('button', { name: 'Násobení záporných čísel' }).click();
  await h.getByRole('radio', { name: 'Těžká' }).click(); await look(h, 'sums-0-setup', true);
  await h.getByRole('button', { name: 'Vytvořit místnost' }).click(); await h.waitForURL('**/host/room');
  const pin = (await h.locator('.pin').getAttribute('aria-label'))!.replace(/ /g, ''), room = srv.rooms.map.get(pin)!;
  assert.equal(room.quiz.title.cs, 'Násobení záporných čísel'); assert.equal(room.quiz.difficulty, 'hard');
  const phones: Page[] = [];
  for (const [i, n] of ['Ada', 'Bořek', 'Cecílie', 'Dan'].entries()) {
    const p = await open(`/join/${pin}`, i === 3 ? { ...PHONE, viewport: { width: 360, height: 640 } } : PHONE, i === 1 ? 'en' : 'cs');
    await p.locator('#nick').fill(n); await p.getByRole('button', { name: i === 1 ? 'Enter the game' : 'Vstoupit do hry' }).click(); await p.waitForURL('**/game'); phones.push(p);
    if (i === 1) { assert.equal(await h.getByRole('button', { name: 'Spustit hru' }).isDisabled(), true, 'two players are not enough'); }
  }
  await look(h, 'sums-1-lobby');
  await h.getByRole('button', { name: 'Spustit hru' }).click(); await phones[0].locator('.ptut').waitFor(); await look(phones[0], 'sums-2-tutorial-phone');
  await h.getByRole('button', { name: 'Začít hrát' }).click();
  for (const p of phones) await p.locator('.role-card').waitFor(); await look(phones[0], 'sums-3-role-phone'); await look(phones[1], 'sums-3-role-phone-en'); await look(h, 'sums-3-roles');
  assert.equal(await h.locator('.role-card').count(), 0, 'the big screen never shows a role');
  for (const p of phones) await p.locator('.sums-canvas').waitFor({ timeout: 10000 }); await h.locator('.sums-map').waitFor();
  const g = room.sums!, sp = (i: number) => g.sp.get(room.players[i].id)!;
  const mi = room.players.findIndex((p) => g.sp.get(p.id)!.role === 'math'), pi = room.players.findIndex((p) => g.sp.get(p.id)!.role === 'phys');
  await phones[mi].waitForTimeout(900); await look(phones[mi], 'sums-4-ship-phone'); await look(phones[3], 'sums-4-ship-small-phone'); await look(h, 'sums-4-ship');
  // the arrow keys drive, and the server follows
  const x0 = sp(mi).x; await phones[mi].keyboard.down('ArrowRight'); await phones[mi].waitForTimeout(700); await phones[mi].keyboard.up('ArrowRight'); await phones[mi].waitForTimeout(400);
  if (!(sp(mi).x > x0 + 1)) problems.push(`sums: driving right moved the server position only from ${x0} to ${sp(mi).x}`);
  // a whole task: three problems at a console
  const t = sp(mi).tasks[0]; Object.assign(sp(mi), { x: TASKS[t.id].x + 0.3, y: TASKS[t.id].y + 0.5, fix: true });
  await phones[mi].locator('.act.use:not([disabled])').waitFor(); await phones[mi].locator('.act.use').click(); await phones[mi].locator('.task-panel').waitFor(); await look(phones[mi], 'sums-5-task-phone');
  for (let k = 0; k < 3; k++) {
    const q = sp(mi).problem!.q, key = sp(mi).problem!.key;
    if (q.type === 'choice') await phones[mi].locator('.task-panel .opt').nth(q.data.correct!).click();
    else { const a = q.data.answer!; if (a < 0) await phones[mi].locator('.keypad .fn').first().click(); for (const c of String(Math.abs(a))) await phones[mi].locator('.keypad > div').first().getByText(c === '.' ? ',' : c, { exact: true }).click(); await phones[mi].locator('.keypad .primary').click(); }
    await phones[mi].waitForFunction(() => !document.querySelector('.task-panel .fb'), null, { timeout: 5000 }).catch(() => {});
    if (sp(mi).problem && sp(mi).problem!.key === key) problems.push('sums: a right answer did not move the task on');
  }
  await phones[mi].locator('.task-panel').waitFor({ state: 'detached' }); if (g.done !== 1) problems.push(`sums: task bar shows ${g.done} tasks done, expected 1`);
  await h.waitForTimeout(700); assert.match(await h.locator('.sh-top .bar b').innerText(), /[1-9]\d* %/);
  // the physicist: lights out, then a knockout
  const vi = room.players.findIndex((p, i) => i !== mi && g.sp.get(p.id)!.role === 'math');
  Object.assign(sp(pi), { x: 20, y: 21.5, kill: 0, fix: true }); Object.assign(sp(vi), { x: 21, y: 21.5, fix: true });
  await phones[pi].locator('.act.kill:not([disabled])').waitFor(); await look(phones[pi], 'sums-6-physicist-phone');
  await phones[pi].locator('.act.sab').click(); await phones[pi].getByRole('button', { name: phones[pi] === phones[1] ? 'Turn off the lights' : 'Zhasnout světla' }).click();
  await phones[mi].locator('.banner.warn').waitFor(); await look(phones[mi], 'sums-7-lights-phone'); await look(h, 'sums-7-lights');
  await phones[pi].locator('.act.kill').click(); await phones[vi].locator('.banner.ghost').waitFor(); await look(phones[vi], 'sums-8-ghost-phone');
  // the finder reports, everybody talks and votes
  Object.assign(sp(mi), { x: 22.2, y: 21.5, fix: true }); await phones[mi].locator('.act.report:not([disabled])').waitFor(); await phones[mi].locator('.act.report').click();
  for (const p of phones) await p.locator('.meeting').waitFor(); await h.locator('.meeting.host').waitFor(); await look(phones[mi], 'sums-9-meeting-phone'); await look(h, 'sums-9-meeting');
  g.meeting!.left = g.meeting!.startedLeft - 16_000; await phones[mi].waitForTimeout(400);
  await phones[mi].getByRole('button', { name: phones[mi] === phones[1] ? 'I suspect…' : 'Podezírám…' }).click(); await phones[mi].locator('.phrases .who button').nth(0).click();
  await h.locator('.m-chat-big li').first().waitFor();
  const physNick = room.players[pi].nick;
  for (const [i, p] of phones.entries()) { if (i === vi) continue; await p.locator('.crew li', { hasText: physNick }).locator('button').click(); await p.locator('.vote-row .btn.danger').click(); }
  await phones[mi].locator('.eject').waitFor({ timeout: 8000 }); await look(phones[mi], 'sums-10-eject-phone'); await look(h, 'sums-10-eject');
  await h.locator('.sums-host-res').waitFor({ timeout: 15000 }); for (const p of phones) await p.locator('.sums-res').waitFor();
  await h.waitForTimeout(1300); // the podium rises in over 1.2 s
  await look(h, 'sums-11-results', true); await look(phones[mi], 'sums-11-results-phone', true); await look(phones[1], 'sums-11-results-phone-en', true);
  assert.match(await phones[mi].locator('.sums-res .win').innerText(), /Matematici vyhráli|Mathematicians win/);
  assert.ok(await phones[mi].locator('.coins-earned').isVisible(), 'coins after a game');
  ok('Secret Physicist: setup, roles, driving, a whole task, lights out, a knockout, a meeting with chat and votes, the end and coins');
  for (const p of [h, ...phones]) await p.context().close();
}

if (!only || only === 'fight') {
  const { WALL_X, REVIVE_NEED } = await import('../shared/fight.ts');
  const h = await open('/host', { viewport: { width: 1440, height: 900 } });
  await h.getByRole('button', { name: /Záporná čísla/ }).click();
  await h.locator('.mode-card.w-fight').click(); await h.getByLabel('Síla Admina').selectOption('medium'); await look(h, 'fight-0-setup', true);
  await h.getByRole('button', { name: 'Vytvořit místnost' }).click(); await h.waitForURL('**/host/room');
  const pin = (await h.locator('.pin').getAttribute('aria-label'))!.replace(/ /g, ''), room = srv.rooms.map.get(pin)!;
  assert.equal(room.mode, 'fight'); assert.equal(room.settings.fight?.boss, 'medium');
  const phones: Page[] = [];
  for (const [i, n] of ['Ada', 'Bořek', 'Cecílie', 'Dan'].entries()) {
    const o = i === 2 ? { ...PHONE, viewport: { width: 844, height: 390 } } : i === 3 ? { ...PHONE, viewport: { width: 360, height: 640 } } : PHONE;
    const p = await open(`/join/${pin}`, o, i === 1 ? 'en' : 'cs');
    await p.locator('#nick').fill(n); await p.getByRole('button', { name: i === 1 ? 'Enter the game' : 'Vstoupit do hry' }).click(); await p.waitForURL('**/game'); phones.push(p);
    if (i === 1) assert.equal(await h.getByRole('button', { name: 'Spustit hru' }).isDisabled(), true, 'two players are not enough');
  }
  await look(h, 'fight-1-lobby');
  // the tutorial: the rules in pictures and a place to try the one button
  await h.getByRole('button', { name: 'Spustit hru' }).click(); await phones[0].locator('.fight-tut').waitFor(); await look(phones[0], 'fight-2-tutorial-phone', true); await look(phones[3], 'fight-2-tutorial-phone-small', true); await look(h, 'fight-2-tutorial');
  await phones[0].locator('.fight-tut .try').dispatchEvent('pointerdown'); await phones[0].locator('.fight-tut .try.tried').waitFor(); await phones[0].waitForTimeout(250); await look(phones[0], 'fight-2-tutorial-tried');
  await phones[0].getByRole('button', { name: 'Rozumím, jdu do toho' }).click(); await phones[0].locator('.wait').waitFor();
  await h.getByRole('button', { name: 'Začít hrát' }).click();
  for (const p of phones) await p.locator('.fight-intro').waitFor(); await look(phones[0], 'fight-3-intro-phone'); await look(h, 'fight-3-intro');
  for (const p of phones) await p.locator('.fight-canvas').waitFor({ timeout: 10000 });
  const f = room.fight!, S = (i: number) => f.fp.get(room.players[i].id)!;
  await phones[0].locator('.fight-card.intro').waitFor(); await look(phones[0], 'fight-3-intro-card'); await look(h, 'fight-3-intro-card');
  (f as any).stageT = 7900; await phones[0].locator('.fight.st-run').waitFor({ timeout: 5000 });
  (f as any).laserCd = 1e9;
  // every phone presses the space bar a moment before each obstacle, judged from where the server sees its hero
  const jumped = phones.map(() => new Set<number>()); let jumping = true;
  void (async () => {
    while (jumping) {
      for (let i = 0; i < phones.length; i++) {
        const s = S(i); if (!s || s.down || f.stage !== 'run') continue;
        for (const [ox] of f.course.obstacles) { const d = ox - s.x; if (d > 0.5 && d < 1.9 && !jumped[i].has(ox)) { jumped[i].add(ox); void phones[i].keyboard.press('Space').catch(() => {}); } }
      }
      await new Promise((r) => setTimeout(r, 20));
    }
  })();
  // the hero runs by itself
  const x0 = S(0).x; await phones[0].waitForTimeout(1500);
  if (!(S(0).x > x0 + 4)) problems.push(`fight: the hero did not run on its own, ${x0} → ${S(0).x}`);
  await phones[0].waitForTimeout(6000);
  // the big screen plays the Admin's recorded voice and the battle music
  const heard = await h.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name).filter((n) => n.includes('/audio/')));
  if (!heard.some((n) => n.includes('/audio/boss/cs/'))) problems.push(`fight: the big screen did not load the Admin's voice (${heard.join(', ')})`);
  if (!heard.some((n) => n.endsWith('/audio/music/fight.mp3'))) problems.push(`fight: the big screen did not load the battle music (${heard.join(', ')})`);
  await look(phones[0], 'fight-4-run-phone'); await look(phones[1], 'fight-4-run-phone-en'); await look(phones[2], 'fight-4-run-phone-landscape'); await look(h, 'fight-4-run');
  const hurt = [0, 1, 2, 3].filter((i) => S(i).hearts < 5 || S(i).down).map((i) => `${room.players[i].nick} ${S(i).hearts}`);
  if (hurt.length) problems.push(`fight: jumping a moment before each obstacle still cost hearts: ${hurt.join(', ')}`);
  for (let i = 0; i < 4; i++) S(i).hearts = 5;
  // a tap anywhere jumps: the server sees the hero in the air
  const air0 = S(0).air; await phones[0].locator('.fight-canvas').dispatchEvent('pointerdown'); await phones[0].waitForTimeout(250);
  if (!(S(0).air > air0)) problems.push('fight: a tap on the screen did not make the hero jump');
  // a floor laser ahead of everybody: the JUMP! cue shows up, then a knockout and three answers back
  (f as any).laserCd = 1e9; f.lasers.push({ id: 900, x0: S(0).x + 3, x1: S(0).x + 12, warn: 1600, live: 400, t: 0, seen: new Set() });
  await phones[0].locator('.jump-cue').waitFor({ timeout: 3000 }); await phones[0].screenshot({ path: `${OUT}/fight-4b-cue-phone.png` }); await phones[2].screenshot({ path: `${OUT}/fight-4b-cue-landscape.png` });
  await phones[0].waitForTimeout(1200);
  S(0).hearts = 1; S(0).inv = 0; (f as any).hurt(S(0));
  await phones[0].locator('.fight-panel.k-revive').waitFor({ timeout: 4000 }); await look(phones[0], 'fight-5-down-phone'); await look(h, 'fight-5-down');
  for (let i = 0; i < REVIVE_NEED; i++) {
    await phones[0].locator('.fight-panel .fb').waitFor({ state: 'detached' });
    const pr = S(0).problem!; if (!pr) break; pr.lock = 0; const q = pr.q;
    if (q.type === 'choice') await phones[0].locator('.fight-panel .opt').nth(q.data.correct!).click();
    else { const a = q.data.answer!; if (a < 0) await phones[0].locator('.keypad .fn').first().click(); for (const c of String(Math.abs(a))) await phones[0].locator('.keypad > div').first().getByText(c === '.' ? ',' : c, { exact: true }).click(); await phones[0].locator('.keypad .primary').click(); }
    if (i === 1) await look(phones[0], 'fight-6-got-phone');
  }
  await phones[0].locator('.fight-panel').waitFor({ state: 'detached', timeout: 5000 });
  if (S(0).down) problems.push(`fight: ${REVIVE_NEED} right answers did not bring the player back`);
  // waiting at a closed gate
  const g0 = f.course.sections[0]; S(1).x = g0.gateX - 1.2; S(1).fix = true; await phones[1].locator('.fight-wait').waitFor({ timeout: 3000 }); await look(phones[1], 'fight-6b-gate-wait-en');
  // through the three gates into the arena
  jumping = false;
  for (let i = 0; i < 3; i++) { (f as any).sectionT = 1e9; await h.waitForTimeout(300); }
  await phones[0].locator('.fight-card.rest').waitFor({ timeout: 4000 }); await look(phones[0], 'fight-7-rest-phone'); await look(h, 'fight-7-rest');
  (f as any).stageT = 11800; await h.locator('.fight-host.st-fight').waitFor({ timeout: 4000 });
  (f.boss as any).next = 1e9; (f.boss as any).minions = 1e9; await h.waitForTimeout(1200);
  if (!(f.boss.hp < f.boss.max)) problems.push('fight: nobody damaged the Admin');
  await look(phones[0], 'fight-8-arena-phone'); await look(phones[2], 'fight-8-arena-phone-landscape'); await look(h, 'fight-8-arena');
  // the Admin's attacks: the floor laser (the big screen calls the jump), a shock wave and small admins
  f.lasers.push({ id: 950, x0: 0.5, x1: WALL_X, warn: 2000, live: 400, t: 0, seen: new Set() });
  await h.locator('.jump-cue.big').waitFor({ timeout: 4000 }); await h.screenshot({ path: `${OUT}/fight-8b-sweep.png` }); await phones[0].screenshot({ path: `${OUT}/fight-8b-sweep-phone.png` }); await phones[2].screenshot({ path: `${OUT}/fight-8b-sweep-landscape.png` });
  await h.waitForTimeout(1000);
  const right = Math.max(...[0, 1, 2, 3].map((i) => S(i).x));
  f.waves.push({ x: WALL_X - 0.5, wait: 1500 }); f.minions.push({ id: 960, x: right + 3, hp: 99, max: 99 }, { id: 961, x: right + 4.3, hp: 99, max: 99 });
  await h.waitForTimeout(700); await h.screenshot({ path: `${OUT}/fight-8c-wave.png` }); await phones[2].screenshot({ path: `${OUT}/fight-8c-wave-landscape.png` });
  await phones[3].locator('.jump-cue').waitFor({ timeout: 5000 }); await phones[3].screenshot({ path: `${OUT}/fight-8c-cue-small.png` }); await look(phones[3], 'fight-8c-cue-small-after');
  f.minions.length = 0; f.waves.length = 0; await h.waitForTimeout(1500);
  // the shield: everybody answers, the shield breaks
  f.boss.hp = Math.floor(f.boss.max * 0.69);
  for (const p of phones) await p.locator('.fight-panel.k-shield').waitFor({ timeout: 4000 });
  await look(phones[0], 'fight-9-shield-phone'); await look(phones[1], 'fight-9-shield-phone-en'); await look(h, 'fight-9-shield');
  while (f.boss.shield) for (let i = 0; i < 4; i++) { const pr = S(i).problem; if (!pr || !f.boss.shield) continue; pr.lock = 0; const q = pr.q; f.answer(room.players[i], pr.key, q.type === 'choice' ? q.data.correct : q.type === 'truefalse' ? q.data.truth : q.data.answer); }
  for (const p of phones) await p.locator('.fight-panel').waitFor({ state: 'detached', timeout: 4000 });
  // the last hit, the portal and the other dimension
  f.boss.shields = 3; f.boss.hp = 3;
  await h.locator('.fight-card.portal').waitFor({ timeout: 5000 }); await look(h, 'fight-10-portal');
  await h.locator('.fight-host-res').waitFor({ timeout: 15000 }); for (const p of phones) await p.locator('.fight-res').waitFor();
  await look(h, 'fight-11-results', true); await look(phones[0], 'fight-11-results-phone', true); await look(phones[1], 'fight-11-results-phone-en', true);
  assert.match(await phones[0].locator('.fight-res .win').innerText(), /Vyhráli jste/);
  assert.ok(await phones[0].locator('.coins-earned').isVisible(), 'coins after a game');
  ok('Homi Fight: setup, a tutorial with a practice jump, intro, the hero running by itself, a tap to jump, the JUMP! cue, a knockout and three answers back, waiting at a gate, the arena with the laser, a wave and small admins, a shield broken by answers, the portal, results and coins');
  for (const p of [h, ...phones]) await p.context().close();
}


// Every phone keeps its own result on screen: a moment when right, longer when wrong so the answer can be read.
if (!only || only === 'timing') {
  const h = await open('/host?quiz=30&mode=cyber', { viewport: { width: 1280, height: 800 } });
  await h.getByRole('button', { name: 'Vytvořit místnost' }).click(); await h.waitForURL('**/host/room');
  const pin = (await h.locator('.pin').getAttribute('aria-label'))!.replace(/ /g, ''), room = srv.rooms.map.get(pin)!;
  const phones: Page[] = [];
  for (const nick of ['Spravny', 'Chybny']) {
    const p = await open(`/join/${pin}`, PHONE); await p.locator('#nick').fill(nick);
    await p.getByRole('button', { name: 'Vstoupit do hry' }).click(); await p.waitForURL('**/game'); phones.push(p);
  }
  await h.getByRole('button', { name: 'Spustit hru' }).click();
  for (const p of phones) { await p.locator('.ptut').waitFor(); await p.getByRole('button', { name: 'Rozumím' }).click(); }
  await h.getByRole('button', { name: 'Začít hrát' }).click();
  for (const p of phones) await p.locator('.q-text').first().waitFor({ timeout: 20000 });
  const q = room.question!;
  for (const [i, p] of phones.entries()) {
    const a = i ? wrong(srv, pin) : right(srv, pin);
    if (q.type === 'choice') await p.locator('.opt').nth(a).click();
    else if (q.type === 'truefalse') await p.locator('.opt').nth(a ? 0 : 1).click();
    else { if (a < 0) await p.locator('.keypad .fn').first().click(); for (const c of String(Math.abs(a))) await p.locator('.keypad > div').first().getByText(c === '.' ? ',' : c, { exact: true }).click(); await p.locator('.keypad .primary').click(); }
  }
  const t0 = Date.now();
  const stay = async (p: Page) => { await p.locator('.rv').waitFor({ timeout: 8000 }); await p.locator('.rv').waitFor({ state: 'detached', timeout: 12000 }); return Date.now() - t0; };
  let after: string[] = [];
  const [okMs, badMs] = await Promise.all([stay(phones[0]).then(async (ms) => { after = await phones[0].locator('.wait p').allInnerTexts(); return ms; }), stay(phones[1])]);
  const near = (got: number, want: number, name: string) => { if (Math.abs(got - want) > 1200) problems.push(`${name}: result stayed ${got}ms, expected about ${want}ms`); };
  near(okMs, 1000, 'right answer'); near(badMs, 3000, 'wrong answer');
  if (!after.length) problems.push('a phone that answered right showed nothing while waiting for the next question');
  if (okMs > badMs - 1200) problems.push(`a right answer (${okMs}ms) did not move on clearly sooner than a wrong one (${badMs}ms)`);
  ok(`each phone moves on at its own time: right after ${okMs}ms, wrong after ${badMs}ms`);
  for (const p of [h, ...phones]) await p.context().close();
}

if (!only || only === 'admin') {
  const p = await open('/admin', { viewport: { width: 1280, height: 900 } }); await p.getByLabel('Přístupový kód').fill('spatny-kod'); await p.getByRole('button', { name: 'Odemknout' }).click(); await p.getByText('Kód není správný').waitFor(); await p.getByLabel('Přístupový kód').fill(CODE); await p.getByRole('button', { name: 'Odemknout' }).click(); await p.getByRole('button', { name: 'Nový kvíz' }).waitFor(); await look(p, 'admin-quizzes');
  await p.getByRole('button', { name: 'Nový kvíz' }).click(); await p.getByLabel('Název česky').fill('Kvíz z prohlížeče'); await p.getByLabel('Název anglicky').fill('Browser quiz'); await p.getByLabel('Otázka česky').fill('Kolik je {1/2} ze 6?'); await p.getByRole('button', { name: 'Uložit' }).click(); await p.getByText('Otázka 1: Vyplňte český i anglický text.').waitFor(); await p.getByLabel('Otázka anglicky').fill('What is {1/2} of 6?');
  for (const [i, v] of ['2', '3', '4', '6'].entries()) { await p.getByLabel(`Možnost ${i + 1} česky`).fill(v); await p.getByLabel(`Možnost ${i + 1} anglicky`).fill(v); } await p.getByLabel('Možnost 2 je správná').check(); await p.getByRole('button', { name: 'Přidat otázku' }).click(); const q2 = p.locator('.qe').nth(1); await q2.getByLabel('Typ').selectOption('number'); await q2.getByLabel('Otázka česky').fill('−5 + 2 = ?'); await q2.getByLabel('Otázka anglicky').fill('−5 + 2 = ?'); await q2.getByLabel('Správná odpověď').fill('−3'); await p.locator('.editor .toggle').first().click(); await p.getByRole('button', { name: 'Uložit' }).click(); await p.getByText('Uloženo').waitFor(); await look(p, 'admin-editor', true); await p.getByRole('button', { name: 'Náhled' }).click(); await look(p, 'admin-preview'); await p.getByRole('button', { name: 'Zavřít' }).click();
  const v = await open('/quizzes?q=prohlizec'); await v.getByRole('heading', { name: 'Kvíz z prohlížeče' }).waitFor(); await v.context().close(); ok('administrator creates and publishes a quiz, visitors see it');
  await p.getByRole('button', { name: 'Zpět' }).click(); const row = p.locator('.adm-list li', { hasText: 'Kvíz z prohlížeče' }); await row.getByRole('button', { name: 'Stáhnout' }).click(); await row.getByText('Koncept').waitFor(); await row.getByRole('button', { name: 'Smazat' }).click(); await p.locator('dialog').getByRole('button', { name: 'Smazat' }).click(); await row.waitFor({ state: 'detached' }); await p.getByRole('tab', { name: 'Témata' }).click(); await look(p, 'admin-topics'); await p.getByRole('tab', { name: 'Herní režimy' }).click(); await look(p, 'admin-modes'); await p.getByRole('tab', { name: 'Statistiky' }).click(); await look(p, 'admin-stats', true); await p.getByRole('button', { name: 'Odhlásit se' }).click(); await p.getByLabel('Přístupový kód').waitFor(); await p.reload(); await p.getByLabel('Přístupový kód').waitFor(); ok('unpublish, delete, topics, modes, statistics, sign out'); await p.context().close();
}
const list = [...new Set(problems)]; writeFileSync(`${OUT}/browser-report.txt`, [...done.map((d) => `ok  ${d}`), ...list.map((x) => `PROBLEM  ${x}`)].join('\n')); console.log(list.length ? `\n${list.length} problems:\n${list.join('\n')}` : '\nno problems'); await browser.close(); await srv.close(); process.exit(list.length ? 1 : 0);
