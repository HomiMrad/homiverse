import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ENGINE_MODES, MODES } from '../../../shared/modes.ts';
import type { Avatar as A } from '../../../shared/types.ts';
import { Avatar } from '../components/Avatar.tsx';
import { Page } from '../components/ui.tsx';
import { useI18n } from '../i18n/index.tsx';
import { play } from '../lib.ts';
import { ModeArt } from '../scenes/Scenes.tsx';

const av = (char: string, o: Partial<A> = {}): A => ({ char, color: 0, hair: 'none', hat: 'none', glasses: 'none', outfit: 'none', item: 'none', scene: 'space', ride: 'hoverboard', pet: 'none', trail: 'none', ...o });
const TASKS: [number, number][] = [[-3, 5], [2, -6], [-1, -3], [4, -5], [-5, 8], [0, -4]];
const R = 1220, CX = 720, CY = 1400, STEP = 3.5;
/** The number line is the horizon of a planet. Tapping a number makes the fox jump there. */
function NumberPlanet() {
  const { t, num } = useI18n(), [i, setI] = useState(0), [at, setAt] = useState(TASKS[0][0]), [state, setState] = useState<'ask' | 'right' | 'wrong'>('ask'), [hop, setHop] = useState(0);
  const [a, d] = TASKS[i], goal = a + d;
  const jump = (n: number) => { if (state === 'right') return; setAt(n); setHop((x) => x + 1); const ok = n === goal; setState(ok ? 'right' : 'wrong'); play(ok ? 'correct' : 'wrong'); };
  const next = () => { const j = (i + 1) % TASKS.length; setI(j); setAt(TASKS[j][0]); setState('ask'); };
  const rot = (n: number) => `rotate(${n * STEP} ${CX} ${CY})`;
  return <section className="planet-wrap" aria-label={t('home.demoQ')}>
    <div className="planet-task"><p>{t('home.demoQ')}</p><p className="planet-sum"><span>{num(a)} {d < 0 ? '−' : '+'} {Math.abs(d)} = {state === 'right' ? num(goal) : '?'}</span></p><p role="status" className={`planet-say ${state}`}>{state === 'right' ? t('home.demoRight') : state === 'wrong' ? t('home.demoWrong') : ' '}</p>{state === 'right' && <button type="button" className="btn small" onClick={next}>{t('home.demoNext')}</button>}</div>
    <svg viewBox="0 0 1440 330" preserveAspectRatio="xMidYMin slice" className="planet"><circle cx={CX} cy={CY} r={R} fill="#3346E8" /><g fill="#2434C4"><ellipse cx="180" cy="390" rx="120" ry="34" transform="rotate(-26 180 390)" /><ellipse cx="1200" cy="376" rx="150" ry="36" transform="rotate(22 1200 376)" /><ellipse cx="740" cy="318" rx="210" ry="20" /></g>
      {([[-9.2, av('polarbear', { hat: 'beanie', outfit: 'scarf' })], [-7.4, av('robot', { item: 'flag' })], [7.4, av('owl', { glasses: 'round', item: 'book' })], [9.2, av('dinosaur', { hat: 'party', color: 1 })]] as [number, A][]).map(([n, x]) => <g key={n} transform={rot(n)}><foreignObject x={CX - 62} y={CY - R - 118} width="124" height="124"><Avatar a={x} size={124} scene={false} /></foreignObject></g>)}
      <g className="fox" style={{ transform: `rotate(${at * STEP}deg)`, transformOrigin: `${CX}px ${CY}px` }}><g key={hop} className={hop ? 'hop' : ''}><foreignObject x={CX - 60} y={CY - R - 114} width="120" height="120"><Avatar a={av('fox', { outfit: 'cape' })} size={120} scene={false} /></foreignObject></g></g>
      {Array.from({ length: 11 }, (_, k) => k - 5).map((n) => <g key={n} transform={rot(n)} className={`num ${state === 'right' && n === goal ? 'ok' : ''}`} role="button" tabIndex={0} aria-label={num(n)} onClick={() => jump(n)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); jump(n); } }}><rect x={CX - 36} y={CY - R - 4} width="72" height="104" fill="transparent" /><path d={`M${CX} ${CY - R}v18`} /><circle cx={CX} cy={CY - R + 52} r="31" /><text x={CX} y={CY - R + 62} textAnchor="middle">{num(n)}</text></g>)}
    </svg></section>;
}
export function PinForm({ big }: { big?: boolean }) {
  const { t } = useI18n(), [pin, set] = useState(''), go = useNavigate();
  const submit = (e: FormEvent) => { e.preventDefault(); go(pin.length === 6 ? `/join/${pin}` : '/join'); };
  return <form className={`pin-form ${big ? 'big' : ''}`} onSubmit={submit}><label><span>{t('home.pin')}</span><input inputMode="numeric" autoComplete="off" pattern="[0-9]*" placeholder="000000" value={pin} onChange={(e) => set(e.target.value.replace(/\D/g, '').slice(0, 6))} /></label><button className="btn primary">{t('home.joinBtn')}</button></form>;
}
export function Home() {
  const { t } = useI18n();
  return <Page className="home">
    <section className="hero"><h1>{t('app.tagline')}</h1><div className="hero-side"><p>{t('home.lead')}</p><PinForm /><div className="row"><Link className="btn dark" to="/host">{t('home.hostBtn')}</Link><Link className="btn ghost" to="/quizzes">{t('home.exploreBtn')}</Link></div><small>{t('home.noAccount')}</small></div></section>
    <NumberPlanet />
    <section className="band worlds"><h2>{t('home.modesTitle')}</h2><div className="worlds-list">{MODES.map((m) => <Link key={m.id} to={`/host?mode=${m.id}`} className={`world w-${m.id}`}><ModeArt mode={m.id} /><div><h3>{t(`mode.${m.id}`)}</h3><p className="sub">{t(`modeSub.${m.id}`)}</p><p>{t(`modeText.${m.id}`)}</p><span className="pill">{ENGINE_MODES.includes(m.id) ? t('host.minPlayers', { n: m.id === 'zombie' ? 20 : 3 }) : t(m.team ? 'host.team' : 'host.solo')}</span></div></Link>)}</div></section>
    <section className="band how"><h2>{t('home.howTitle')}</h2><ol>{(['home.how1', 'home.how2', 'home.how3'] as const).map((k) => <li key={k}>{t(k)}</li>)}</ol></section>
    <section className="band subjects">
      <h2>{t('home.subjectsTitle')}</h2>
      <div className="subject-cards">
        <article><h3>{t('home.mathTitle')}</h3><p>{t('home.mathText')}</p><Link className="btn dark" to="/quizzes?subject=math&grade=6">{t('home.mathBtn')}</Link><p className="maths-art" aria-hidden><span>−7</span><span>−3</span><span>0</span><span>+4</span></p></article>
        <article><h3>{t('home.engTitle')}</h3><p>{t('home.engText')}</p><Link className="btn dark" to="/quizzes?subject=english&grade=6">{t('home.engBtn')}</Link><p className="word-art" aria-hidden><span>blue</span><span>modrá</span><span>синій</span><span>xanh</span></p></article>
        <article><h3>{t('home.phyTitle')}</h3><p>{t('home.phyText')}</p><Link className="btn dark" to="/quizzes?subject=physics&grade=6">{t('home.phyBtn')}</Link><p className="formula-art" aria-hidden><span>v = s/t</span><span>F = m·a</span><span>E = mc²</span></p></article>
        <article><h3>{t('home.gerTitle')}</h3><p>{t('home.gerText')}</p><Link className="btn dark" to="/quizzes?subject=german&grade=6">{t('home.gerBtn')}</Link><p className="formula-art" aria-hidden><span>der</span><span>die</span><span>das</span></p></article>
      </div>
    </section>
  </Page>;
}
export function Play() {
  const { t } = useI18n();
  return <Page className="narrow"><h1>{t('play.title')}</h1><div className="two"><section className="choice join"><h2>{t('play.joinTitle')}</h2><p>{t('play.joinText')}</p><PinForm big /></section><section className="choice host"><h2>{t('play.hostTitle')}</h2><p>{t('play.hostText')}</p><Link className="btn dark" to="/host">{t('home.hostBtn')}</Link></section></div></Page>;
}
export function NotFound() { const { t } = useI18n(); return <Page className="narrow"><h1>{t('404.title')}</h1><p>{t('404.text')}</p><p><Link className="btn" to="/">{t('res.home')}</Link></p></Page>; }
