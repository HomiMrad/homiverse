import { useId, type ReactNode } from 'react';
import { BIOMES, DINO_AREAS, DINO_MAX_LEVEL, DINOS, SPECIES, STATION } from '../../../shared/modes.ts';
import type { ModeId } from '../../../shared/types.ts';
import { Animal, Dino, Icon } from '../components/Creatures.tsx';
import { useI18n } from '../i18n/index.tsx';
import type { Key } from '../i18n/cs.ts';

const TEAM_COLORS = [['#FF8A5C', '#FFD0B8'], ['#5CC8FF', '#C5ECFF']];

// ───────────── Starforge ─────────────
const STATION_ART: Record<string, (c: string, l: string) => ReactNode> = {
  solar: (c, l) => <><path d="M150 138h-22M250 138h22" stroke={l} strokeWidth="6" /><g fill="#3B6BFF" stroke={l} strokeWidth="2.500"><path d="M28 108h100v60H28zM272 108h100v60H272z" /><path d="M61 108v60M95 108v60M28 138h100M305 108v60M339 108v60M272 138h100" fill="none" /></g><path d="M28 108h8v60h-8zM364 108h8v60h-8z" fill={c} /></>,
  habitat: (c, l) => <><ellipse cx="200" cy="138" rx="78" ry="24" fill="none" stroke={c} strokeWidth="17" /><g fill={l}>{[130, 152, 178, 222, 248, 270].map((x) => <circle key={x} cx={x} cy={x === 130 || x === 270 ? 147 : x === 152 || x === 248 ? 156 : 161} r="3.800" />)}</g></>,
  lab: (c, l) => <><path d="M188 176h24v18h-24z" fill="#8FA3B8" /><path d="M162 194h76l-10 38h-56z" fill={l} /><path d="M169 204h62v10h-62z" fill="#27316B" /><circle cx="200" cy="232" r="9" fill={c} /></>,
  dock: (c, l) => <><path d="M232 158l34 26" stroke="#8FA3B8" strokeWidth="11" /><rect x="260" y="176" width="54" height="26" rx="9" fill={c} /><rect x="298" y="182" width="22" height="14" rx="3" fill="#27316B" /><path d="M266 189h22" stroke={l} strokeWidth="4" strokeLinecap="round" /></>,
  beacon: (c, l) => <><path d="M200 92V42M186 92l14-30 14 30" stroke="#C7D3E0" strokeWidth="5" fill="none" /><path d="M174 36a27 27 0 0152 0z" fill={l} /><circle cx="200" cy="30" r="9" fill={c} className="pulse" /></>,
  core: (c, l) => <><rect x="168" y="92" width="64" height="88" rx="30" fill="#E8EEF6" /><rect x="168" y="124" width="64" height="26" fill={c} /><circle cx="200" cy="137" r="14" fill="#27316B" /><circle cx="200" cy="137" r="8" fill={l} /></>,
};
export function Station({ data, team }: { data: any; team: 0 | 1 }) {
  const id = useId(), [c, l] = TEAM_COLORS[team], { t } = useI18n();
  return <svg viewBox="0 0 400 250" className="scene-svg" role="img" aria-label={STATION.map((s) => `${t(`part6.${s.id}`)} ${Math.round(Math.min(1, data.parts[s.id] / data.need[s.id]) * 100)} %`).join(', ')}>
    {[...STATION].reverse().map((s) => { const r = Math.min(1, data.parts[s.id] / data.need[s.id]); return <g key={s.id}><g className="blueprint">{STATION_ART[s.id]('none', 'none')}</g>{r > 0 && <><clipPath id={`${id}${s.id}`}><rect x="0" width="400" y={250 - 250 * r} height={250 * r} className="grow" /></clipPath><g clipPath={r < 1 ? `url(#${id}${s.id})` : undefined} opacity={r < 1 ? 0.75 : 1}>{STATION_ART[s.id](c, l)}</g></>}</g>; })}
    {data.finished && <g className="sparks" fill="#FFE27A">{[[60, 50], [340, 60], [110, 220], [320, 226], [140, 30], [260, 24]].map(([x, y]) => <path key={x} d={`M${x} ${y - 11}l3 8 8 3-8 3-3 8-3-8-8-3 8-3z`} />)}</g>}
  </svg>;
}

// ───────────── Dino Dominion ─────────────
const DINO_POS = [[18, 176, 70], [250, 200, 84], [112, 150, 88], [276, 96, 112], [26, 20, 92], [150, 70, 118]];
export function Valley({ data, team }: { data: any; team: 0 | 1 }) {
  const { t } = useI18n(), lv = data.levels, hill = team ? ['#C9774A', '#A8573A', '#E6A05C'] : ['#7DB84A', '#4F9440', '#A8D468'];
  return <svg viewBox="0 0 400 280" className="scene-svg" role="img" aria-label={`${DINO_AREAS.map((a) => `${t(`area.${a}`)} ${lv[a]}/${DINO_MAX_LEVEL}`).join(', ')}. ${data.dinos.map((d: string) => t(`dino.${d}` as Key)).join(', ')}`}>
    <rect width="400" height="280" rx="22" fill={team ? '#FFCFA3' : '#CFF0E4'} /><circle cx={team ? 70 : 330} cy="46" r="22" fill="#FFE27A" /><path d="M150 180L206 62h30L300 180z" fill={hill[1]} opacity=".75" /><path d="M206 62q15 9 30 0l6 14q-8 12-12 0-7 18-13 2-6 8-11-4z" fill="#FF5C3A" /><g className="smoke" fill="#fff" opacity=".7"><circle cx="222" cy="46" r="9" /><circle cx="232" cy="32" r="12" /><circle cx="222" cy="14" r="8" /></g>
    <path d="M0 170Q90 130 200 168T400 156V258a22 22 0 01-22 22H22a22 22 0 01-22-22z" fill={hill[2]} /><path d="M0 212Q120 180 230 212T400 204V258a22 22 0 01-22 22H22a22 22 0 01-22-22z" fill={hill[0]} />
    {lv.water > 0 && <ellipse className="grow" cx="196" cy="246" rx={26 + lv.water * 15} ry={7 + lv.water * 3.2} fill="#49A9D3" stroke="#BFE6FA" strokeWidth="3" />}
    {Array.from({ length: lv.flora * 2 }, (_, i) => { const x = [14, 376, 52, 342, 92, 306, 130, 268, 34, 358, 74, 322][i], y = [214, 200, 232, 228, 206, 206, 226, 222, 258, 256, 262, 260][i]; return <path key={i} className="pop" d={`M${x} ${y}q-2-16 2-28M${x + 2} ${y - 26}q-14-5-17 5M${x + 2} ${y - 26}q14-6 18 4M${x + 2} ${y - 26}q-7-11-14-10M${x + 2} ${y - 26}q5-11 13-10`} stroke="#1F7A45" strokeWidth="4" fill="none" strokeLinecap="round" />; })}
    {Array.from({ length: lv.nest }, (_, i) => <g key={i} className="pop" transform={`translate(${[60, 330, 100, 296, 28, 366][i]} ${[190, 182, 180, 178, 196, 190][i]})`}><ellipse cx="0" cy="-5" rx="6" ry="8" fill="#FFF3DC" stroke="#C98B4A" /><ellipse cx="9" cy="-4" rx="6" ry="8" fill="#FFE27A" stroke="#C98B4A" /><path d="M-11 0h31q-4 10-15.500 10T-11 0z" fill="#8A5A33" /></g>)}
    {DINOS.map((d, i) => data.dinos.includes(d.id) && <foreignObject key={d.id} x={DINO_POS[i][0]} y={DINO_POS[i][1]} width={DINO_POS[i][2]} height={DINO_POS[i][2]} className="pop"><Dino id={d.id} size={DINO_POS[i][2]} /></foreignObject>)}
    {data.relics.map((r: string, i: number) => <foreignObject key={r} x={12 + i * 34} y={team ? 12 : 12} width="32" height="32" className="pop"><Icon id={r} size={30} /></foreignObject>)}
  </svg>;
}

// ───────────── Cyber Vault ─────────────
const hex = (r: number) => Array.from({ length: 6 }, (_, i) => `${100 + r * Math.sin((i * Math.PI) / 3)},${100 - r * Math.cos((i * Math.PI) / 3)}`).join(' ');
export function Vault({ data }: { data: any }) {
  const { t, num } = useI18n();
  return <svg viewBox="0 0 200 200" className={`scene-svg vault ${data.down ? 'down' : ''}`} role="img" aria-label={`${data.down ? t('cy.down') : t('cy.layers', { n: data.layers })}. ${t('cy.vault')}: ${num(data.vault)}`}>
    <g stroke="#1F6F78" strokeWidth="1" opacity=".6">{[20, 60, 100, 140, 180].map((x) => <path key={x} d={`M${x} 0v200M0 ${x}h200`} />)}</g>
    {[1, 2, 3].map((n) => <polygon key={n} points={hex(52 + n * 13)} fill="none" strokeWidth={n <= data.layers ? 6 : 2} stroke={data.down ? '#FF5C6B' : n <= data.layers ? '#5CF2D6' : '#2F5560'} strokeDasharray={n <= data.layers ? undefined : '5 6'} className={n <= data.layers ? 'ring' : ''} />)}
    <polygon points={hex(52)} fill="#12323C" stroke="#8FF7E5" strokeWidth="3" /><circle cx="100" cy="88" r="17" fill="none" stroke="#FFC629" strokeWidth="5" /><g className="dial" stroke="#FFC629" strokeWidth="5" strokeLinecap="round"><path d="M100 67v42M79 88h42" /></g><circle cx="100" cy="88" r="6" fill="#FFC629" /><text x="100" y="131" textAnchor="middle" fill="#fff" fontSize="18" fontWeight="800">{num(data.vault)}</text>
    {data.down && <path d="M112 8L84 52h18l-12 34 40-48h-20l14-30z" fill="#FF5C6B" opacity=".9" />}
  </svg>;
}

// ───────────── Treasure Frontier ─────────────
export function Island({ data, pick }: { data: any; pick?: (i: number) => void }) {
  const { t } = useI18n();
  return <div className="island"><div className="island-grid">{data.tiles.map((x: string | null, i: number) => {
    const label = x ? t(`item.${x}` as Key) : `${t('pg.pickTile')} ${i + 1}`, cls = `tile ${x ? 'open' : ''} ${data.hint === i ? 'hint' : ''}`, inner = x ? <Icon id={x} size={30} /> : data.hint === i ? <Icon id="map" size={22} /> : <svg viewBox="0 0 40 40" width="24" aria-hidden><path d={['M20 6l12 26H8z', 'M8 30q6-22 12-14t12 14z', 'M20 4a9 9 0 014 17v11h-8V21A9 9 0 0120 4z'][i % 3]} fill="#2F8A45" opacity=".85" /></svg>;
    return pick && !x ? <button key={i} type="button" className={cls} aria-label={label} onClick={() => pick(i)}>{inner}</button> : <span key={i} className={cls} role="img" aria-label={label}>{inner}</span>;
  })}</div><div className="island-row">{data.buildings.map((b: string) => <span key={b} role="img" aria-label={t(`build.${b}` as Key)} title={t(`build.${b}` as Key)} className="pop"><Icon id={b} size={34} /></span>)}{data.legends.map((b: string) => <span key={b} role="img" aria-label={t(`legend.${b}` as Key)} title={t(`legend.${b}` as Key)} className="pop legend"><Icon id={b} size={34} /></span>)}</div></div>;
}

// ───────────── Wild Kingdom ─────────────
const BIOME_ART: Record<string, ReactNode> = {
  meadow: <><path d="M0 0h200v110H0z" fill="#BFE9FF" /><path d="M0 50q60-24 110-4t90-6v70H0z" fill="#9AD45C" /><path d="M0 80q80-18 200 0v30H0z" fill="#6DB83E" /><g fill="#F277A8"><circle cx="24" cy="92" r="4" /><circle cx="172" cy="96" r="4" /></g><g fill="#FFC629"><circle cx="50" cy="100" r="4" /><circle cx="148" cy="84" r="3.500" /></g></>, wetland: <><path d="M0 0h200v110H0z" fill="#CDEBE4" /><path d="M0 50h200v60H0z" fill="#5FB3B8" /><path d="M0 46q50-16 100 0t100 0v12q-100 14-200 0z" fill="#8CC08A" /><path d="M14 84V38M22 90V48M184 86V36M176 92V50" stroke="#4E7A3A" strokeWidth="3" /><path d="M11 38h6v12h-6zM181 36h6v12h-6z" fill="#7A4A22" /></>,
  forest: <><path d="M0 0h200v110H0z" fill="#FFE3B0" /><g fill="#D9772E"><path d="M24 8l22 64H2zM176 4l24 68h-48z" /></g><g fill="#B4501E"><path d="M66 22l18 52H48zM134 18l18 56h-36z" /></g><path d="M0 70q100-14 200 0v40H0z" fill="#A86B2E" /></>, polar: <><path d="M0 0h200v110H0z" fill="#2E3F7F" /><path d="M0 26Q50 2 100 20T200 12V26Q150 34 100 32T0 42z" fill="#5CF2B0" opacity=".55" /><path d="M0 66l40-34 30 26 36-32 44 36 26-18 24 20v46H0z" fill="#CFE6F7" /><path d="M0 82q100-14 200 0v28H0z" fill="#fff" /></>,
};
export function Sanctuary({ data, season }: { data: any; season?: string | null }) {
  const { t } = useI18n();
  return <div className="sanctuary">{BIOMES.map((b) => { const lv = data.levels[b], mine = [...SPECIES[b].common, SPECIES[b].rare].filter((a) => data.animals.includes(a)), open = lv > 0 || mine.length > 0; return <div key={b} className={`biome ${open ? '' : 'shut'} ${season === b ? 'season' : ''}`} role="img" aria-label={`${t(`biome.${b}`)} ${lv}/3. ${mine.map((a) => t(`sp.${a}` as Key)).join(', ')}`}><svg viewBox="0 0 200 110" preserveAspectRatio="xMidYMid slice" aria-hidden>{BIOME_ART[b]}</svg><span className="biome-name">{t(`biome.${b}`)} {lv}/3</span><div className="biome-animals">{mine.map((a) => <span key={a} className={`pop ${a === SPECIES[b].rare ? 'rare' : ''}`}><Animal id={a} size={46} /></span>)}</div></div>; })}</div>;
}

// ───────────── backdrops and cards ─────────────
export function Backdrop({ mode }: { mode: ModeId }) {
  return <div className={`backdrop b-${mode}`} aria-hidden>
    {mode === 'starforge' && <><svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">{Array.from({ length: 70 }, (_, i) => <circle key={i} cx={(i * 397) % 1600} cy={(i * 211) % 900} r={1 + (i % 3)} fill="#fff" className={i % 5 ? '' : 'twinkle'} style={{ animationDelay: `${i % 7}s` }} />)}<g className="drift"><circle cx="1380" cy="170" r="90" fill="#FF8A5C" /><path d="M1296 140q84 30 168-8M1292 190q88 30 176-8" stroke="#E0673A" strokeWidth="12" fill="none" /><ellipse cx="1380" cy="180" rx="160" ry="28" fill="none" stroke="#FFD9A8" strokeWidth="12" transform="rotate(-14 1380 180)" /><path d="M1291 155a90 90 0 01175-12q-90 30-175 12z" fill="#FF8A5C" /></g><circle cx="140" cy="760" r="130" fill="#3F8FE0" /><path d="M30 700q60-30 100 0t80-20M50 800q80 30 190-20" stroke="#8FE3D0" strokeWidth="24" fill="none" strokeLinecap="round" /></svg><svg viewBox="0 0 120 60" className="ship"><path d="M10 30Q40 8 84 16Q110 22 114 30Q110 38 84 44Q40 52 10 30z" fill="#fff" /><circle cx="84" cy="28" r="8" fill="#3B6BFF" /><path d="M28 20L14 4h24zM28 40L14 56h24z" fill="#E5402F" /><path d="M10 24L-6 30l16 6z" fill="#FFC629" /></svg></>}
    {mode === 'dino' && <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice"><circle cx="1250" cy="190" r="90" fill="#FFE27A" /><path d="M0 640Q300 480 640 620T1200 560T1600 600V900H0z" fill="#8CC56A" /><path d="M0 760Q400 640 800 740T1600 720V900H0z" fill="#5E9E48" /><g stroke="#2F6B3A" strokeWidth="16" fill="none" strokeLinecap="round"><path d="M90 820q-8-120 14-210M104 615q-70-30-90 20M104 615q70-40 96 16M104 615q-30-60-70-58M104 615q26-60 66-56M1500 820q8-130-14-230M1486 594q-70-30-90 20M1486 594q70-40 96 16M1486 594q-30-60-70-58M1486 594q26-60 66-56" /></g></svg>}
    {mode === 'cyber' && <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice"><g stroke="#1C5A66" strokeWidth="2">{Array.from({ length: 17 }, (_, i) => <path key={i} d={`M${i * 100} 0v900`} />)}{Array.from({ length: 10 }, (_, i) => <path key={i} d={`M0 ${i * 100}h1600`} />)}</g><g stroke="#5CF2D6" strokeWidth="5" fill="none" className="circuit"><path d="M0 200h300l60 60v240l80 80h260" /><path d="M1600 700h-260l-80-80V380l-60-60h-300" /></g><g fill="#5CF2D6"><circle cx="700" cy="580" r="9" /><circle cx="900" cy="320" r="9" /></g></svg>}
    {mode === 'treasure' && <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice"><circle cx="300" cy="170" r="80" fill="#FFF3C9" />{[0, 1, 2, 3].map((i) => <path key={i} className={`wave w${i}`} d={`M-200 ${560 + i * 85}q100-40 200 0t200 0 200 0 200 0 200 0 200 0 200 0 200 0 200 0 200 0V900H-200z`} fill={['#5CC4DD', '#3DA9C9', '#248FB3', '#15769A'][i]} />)}<path d="M1180 560q110-70 260 0z" fill="#F3DDB0" /><path d="M1300 530q6-90-10-140M1292 392q-60-20-76 20M1292 392q60-30 84 14M1292 392q-20-46-58-40M1292 392q20-46 58-40" stroke="#2F8A45" strokeWidth="13" fill="none" strokeLinecap="round" /></svg>}
    {mode === 'wild' && <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice"><path d="M0 600Q260 420 520 580T1040 540T1600 560V900H0z" fill="#7FCB8B" /><path d="M0 730Q400 620 800 720T1600 700V900H0z" fill="#4FA868" /><g fill="#2F7F4C"><path d="M120 780l60-190 60 190zM220 800l46-150 46 150zM1380 780l60-210 60 210zM1300 800l46-140 46 140z" /></g><g fill="#fff" opacity=".85" className="cloud"><ellipse cx="380" cy="180" rx="100" ry="34" /><ellipse cx="430" cy="154" rx="64" ry="36" /><ellipse cx="1160" cy="120" rx="90" ry="30" /><ellipse cx="1110" cy="98" rx="54" ry="30" /></g></svg>}
  </div>;
}
export function ModeArt({ mode }: { mode: ModeId }) {
  return <div className={`mode-art m-${mode}`} aria-hidden><Backdrop mode={mode} /><div className="mode-hero">
    {mode === 'starforge' && <Station team={0} data={{ parts: { core: 1, solar: 1, habitat: 1, lab: 1, dock: 0, beacon: 1 }, need: { core: 1, solar: 1, habitat: 1, lab: 1, dock: 1, beacon: 1 } }} />}
    {mode === 'dino' && <><Dino id="longneck" size={130} /><Dino id="hornback" size={110} /></>}{mode === 'cyber' && <Vault data={{ layers: 2, down: false, vault: 480 }} />}
    {mode === 'treasure' && <div className="loot"><Icon id="crown" size={74} /><Icon id="lighthouse" size={84} /><Icon id="pearls" size={54} /></div>}{mode === 'wild' && <><Animal id="lynx" size={120} /><Animal id="puffin" size={92} /></>}
  </div></div>;
}
