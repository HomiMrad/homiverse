/** Plays every mode in real Chrome: one host window and several phones. Saves screenshots to test-output/. */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';
import { MODES } from '../shared/modes.ts';
import { CODE, right, startServer, wrong } from './helpers.ts';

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
    for (const [name, path] of [['home', '/'], ['play', '/play'], ['library', '/quizzes?grade=6'], ['setup', '/host?quiz=30&mode=treasure'], ['choose', '/host'], ['join', '/join'], ['privacy', '/privacy'], ['terms', '/terms'], ['admin-login', '/admin'], ['404', '/nic']]) {
      const p = await open(path, o, lang); await p.waitForLoadState('networkidle'); await look(p, `page-${name}-${lang}-${size}`, true);
      const body = await p.locator('body').innerText(); if (lang === 'en' && /[ěščřžýůďťň]/i.test(body)) problems.push(`${name}: Czech text in the English version: ${body.match(/\S*[ěščřžýůďťň]\S*/i)}`); await p.context().close();
    }
  }
  ok('all pages in Czech and English on desktop, tablet and phone');
  const p = await open('/', { viewport: { width: 1280, height: 800 } }); await p.getByRole('button', { name: '−1', exact: true }).click(); await p.getByText('Vedle.').waitFor(); await p.getByRole('button', { name: '2', exact: true }).click(); await p.getByText('Přesně tam!').waitFor(); ok('number line on the home page');
  await p.getByRole('button', { name: 'English' }).click(); await p.getByRole('heading', { name: 'Maths the whole class plays' }).waitFor(); await p.reload(); await p.getByRole('heading', { name: 'Maths the whole class plays' }).waitFor(); assert.equal(await p.evaluate(() => document.documentElement.lang), 'en'); ok('language switch, remembered after reload');
  await p.goto(srv.base + '/quizzes'); await p.getByRole('button', { name: 'Grade 6' }).click(); await p.getByLabel('Difficulty').selectOption('hard'); await p.getByText('Quizzes found: 10').waitFor(); await p.getByLabel('Topic').selectOption({ label: 'The number line' }); await p.getByText('Quizzes found: 1', { exact: true }).waitFor(); ok('library filters'); await p.context().close();
}

const names = ['Liška Ema', 'Kuba', 'Štěpán 7', 'Zuzka'];
for (const m of MODES) {
  if (only && only !== m.id) continue;
  const h = await open(`/host?quiz=${m.id === 'dino' ? 35 : 30}&mode=${m.id}`, { viewport: { width: 1440, height: 810 } });
  // the host drives every step here, so the screenshots below catch each screen; the automatic timing is tested on its own further down
  await h.getByRole('switch', { name: 'Po výsledku pokračovat automaticky' }).click();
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
  await h.getByRole('button', { name: 'Spustit hru' }).click(); for (const p of phones) await p.locator('.ptut').waitFor(); await look(phones[1], `${m.id}-2-tutorial-phone`); await phones[1].getByRole('button', { name: 'Skip tutorial' }).click(); await phones[1].getByText('Waiting for the host').waitFor(); for (let k = 0; k < 2; k++) await phones[0].getByRole('button', { name: 'Další' }).click(); await phones[0].getByRole('button', { name: 'Rozumím' }).click(); await h.getByText('Připraveno: 2 z 4').waitFor(); await look(h, `${m.id}-2-tutorial`);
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
      if (i === 0) { await p.locator('.wait').waitFor(); if (r === 1) await look(p, `${m.id}-4-sent-phone`); }
    }
    for (const p of phones) await p.locator('.rv').waitFor(); if (r === 1) { await look(h, `${m.id}-5-reveal`); await look(phones[0], `${m.id}-5-right-phone`); await look(phones[2], `${m.id}-5-wrong-phone`); }
    await h.getByRole('button', { name: 'Dál' }).click(); for (const p of phones) await p.locator('.act').waitFor(); if (r === 5 || r === 2) await look(phones[0], `${m.id}-6-move-${r}-phone`, true);
    for (const [i, p] of phones.entries()) {
      const moves = p.locator('.moves button:not(:disabled):not(.save)'), n = await moves.count();
      if (!n) { await p.locator('.moves .save').click().catch(() => {}); continue; }
      await moves.nth((r + i) % n).click(); await p.waitForTimeout(120);
      if (await p.locator('button.tile').count()) { if (r < 3 && !i) await look(p, `${m.id}-7-island-phone`); await p.locator('button.tile').nth(r % 3).click(); } else if (await p.locator('.targets button').count()) { if (!shot.has('t')) { shot.add('t'); await look(p, `${m.id}-7-targets-phone`); } await p.locator('.targets button').first().click(); await p.waitForTimeout(120); }
      if (await p.locator('.pz-opts button').count()) { if (!shot.has('z')) { shot.add('z'); await look(p, `${m.id}-7-puzzle-phone`); } const z = room.players.find((x) => x.nick === names[i])!.puzzle; await p.locator('.pz-opts button').nth(z ? z.right : 0).click(); }
      if (i === 2 && r === rounds - 2) { await look(h, `${m.id}-6-world`); await look(phones[0], `${m.id}-8-done-phone`, true); }
    }
    if (r === 4) { await h.getByRole('tab', { name: 'Přehled' }).click(); await look(h, `${m.id}-9-stats`, true); await h.getByRole('tab', { name: 'Pořadí' }).click(); }
  }
  await h.locator('.podium').waitFor(); for (const p of phones) await p.locator('.presults').waitFor(); await h.waitForTimeout(900); await look(h, `${m.id}-10-results`, true); await look(phones[0], `${m.id}-10-results-phone`, true); await look(phones[1], `${m.id}-10-results-phone-en`, true); assert.doesNotMatch(await phones[1].locator('body').innerText(), /Výsledky|Vítěz|bodů|místo/);
  await h.getByRole('button', { name: 'Hostovat další hru' }).click(); await h.waitForURL('**/host'); await phones[0].getByText('Hostitel zavřel místnost').waitFor(); ok(`${m.id}: whole game with ${rounds} questions, pause, reload of host and player`); for (const p of [h, ...phones]) await p.context().close();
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
  for (const p of phones) { await p.locator('.ptut').waitFor(); await p.getByRole('button', { name: 'Přeskočit' }).click(); }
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
