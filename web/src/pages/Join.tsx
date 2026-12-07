import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { cleanAvatar, randomAvatar } from '../../../shared/avatar.ts';
import type { Avatar as A } from '../../../shared/types.ts';
import { AvatarEditor } from '../components/AvatarEditor.tsx';
import { ErrorNote, LangSwitch, Logo, Modal, Prefs } from '../components/ui.tsx';
import { useI18n } from '../i18n/index.tsx';
import { live, play, seat, send, store } from '../lib.ts';

const pinFrom = (text: string) => text.match(/\/join\/(\d{6})\b/)?.[1] ?? text.match(/^\s*(\d{6})\s*$/)?.[1] ?? null;
function Scanner({ onPin, onClose }: { onPin(p: string): void; onClose(): void }) {
  const { t } = useI18n(), video = useRef<HTMLVideoElement>(null), [fail, setFail] = useState(false), cb = useRef(onPin); cb.current = onPin;
  useEffect(() => {
    let stream: MediaStream | null = null, on = true, timer = 0;
    (async () => {
      try {
        const { default: jsQR } = await import('jsqr'); stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (!on) return stream.getTracks().forEach((x) => x.stop());
        const v = video.current!, c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!; v.srcObject = stream; await v.play();
        timer = window.setInterval(() => { if (!v.videoWidth) return; const k = Math.min(1, 640 / v.videoWidth); c.width = v.videoWidth * k; c.height = v.videoHeight * k; g.drawImage(v, 0, 0, c.width, c.height); const r = jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height), p = r && pinFrom(r.data); if (p) { clearInterval(timer); cb.current(p); } }, 180);
      } catch { if (on) setFail(true); }
    })();
    return () => { on = false; clearInterval(timer); stream?.getTracks().forEach((x) => x.stop()); };
  }, []);
  return <Modal title={t('join.scan')} onClose={onClose}>{fail ? <ErrorNote>{t('join.scanFail')}</ErrorNote> : <><p>{t('join.scanHint')}</p><video ref={video} className="scan" muted playsInline /></>}</Modal>;
}
export function Join() {
  const { t } = useI18n(), { pin: url } = useParams(), go = useNavigate(), [pin, setPin] = useState(url && /^\d{6}$/.test(url) ? url : ''), [ok, setOk] = useState(false), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false), [scan, setScan] = useState(false), old = seat.last('player');
  const [nick, setNick] = useState(''), [a, setA] = useState<A>(() => { const s = store.get<A>('homi.avatar'); return s ? cleanAvatar(s) : randomAvatar(); });
  const check = async (p: string) => { setBusy(true); setError(null); const r = await send('player:check', { pin: p }); setBusy(false); r.ok ? setOk(true) : setError(r.error); };
  useEffect(() => { live(); if (pin.length === 6) void check(pin); }, []);
  const enter = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null); let r = await send<{ token: string }>('player:join', { pin, nick, avatar: a, oldToken: old?.token });
    if (!r.ok && r.error === 'already_joined') { await send('player:leave'); r = await send<{ token: string }>('player:join', { pin, nick, avatar: a, oldToken: old?.token }); }
    setBusy(false); if (!r.ok) { if (r.error === 'no_room') setOk(false); return setError(r.error); }
    store.set('homi.avatar', a); seat.set('player', { pin, token: r.token }); play('join'); go('/game', { replace: true });
  };
  return <div className="join-page"><header className="mini-top"><Link to="/" aria-label={t('nav.home')}><Logo size={22} /></Link><div className="top-tools"><LangSwitch /><Prefs /></div></header><main id="main">
    {!ok ? <form className="join-pin" onSubmit={(e) => { e.preventDefault(); if (pin.length === 6) void check(pin); else setError('no_room'); }}><h1>{t('join.title')}</h1>{old && <p className="notice">{t('join.back', { pin: old.pin })} <Link className="btn small" to="/game">{t('join.backBtn')}</Link></p>}<label htmlFor="pin">{t('join.pinLabel')}</label><input id="pin" className="pin-input" inputMode="numeric" autoComplete="off" autoFocus placeholder="000000" value={pin} onChange={(e) => { setPin(e.target.value.replace(/\D/g, '').slice(0, 6)); setError(null); }} /><ErrorNote code={error} /><button className="btn primary big" disabled={busy}>{t('join.next')}</button>{!!navigator.mediaDevices && <button type="button" className="btn ghost" onClick={() => setScan(true)}>{t('join.scan')}</button>}</form>
      : <form className="join-me" onSubmit={enter}><h1 className="sr">{t('av.title')}</h1><AvatarEditor a={a} set={setA} /><div className="join-nick"><label htmlFor="nick">{t('join.nick')}</label><input id="nick" maxLength={16} autoComplete="off" autoCapitalize="words" spellCheck={false} value={nick} onChange={(e) => { setNick(e.target.value); setError(null); }} aria-describedby="nh" /><small id="nh">{t('join.nickHint')}</small><ErrorNote code={error} /><button className="btn primary big" disabled={busy}>{t('join.enter')}</button></div></form>}
    {scan && <Scanner onClose={() => setScan(false)} onPin={(p) => { setScan(false); setPin(p); void check(p); }} />}
  </main></div>;
}
