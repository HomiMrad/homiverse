import { useId } from 'react';
import { LangPicker, Page, Toggle } from '../components/ui.tsx';
import { useI18n } from '../i18n/index.tsx';
import { info, langName } from '../../../shared/langs.ts';
import { setPrefs, usePrefs } from '../lib.ts';

/**
 * One place for everything a player sets on their own device: the language, the sound and the
 * animations. Nothing here reaches the server, so it needs no account and nothing to save.
 */
export function Settings() {
  const { t, savedLang, setLang, playLang, setPlayLang } = useI18n(), p = usePrefs(), id = useId();
  const chosen = info(savedLang);
  return <Page className="page-settings">
    <h1>{t('lng.title')}</h1>

    <section className="panel set-card">
      <h2><label htmlFor={`${id}-l`}>{t('lng.pick')}</label></h2>
      <LangPicker id={`${id}-l`} value={savedLang} onPick={setLang} label={t('lng.pick')} />
      <p className="hint">{t('lng.hint')}</p>
      <p className={chosen.full ? 'lang-note done' : 'lang-note'}>{chosen.full ? t('lng.full') : t('lng.partly')}</p>
    </section>

    {playLang && playLang !== savedLang && <section className="panel set-card">
      <h2>{t('lng.game')}</h2>
      <p>{t('lng.gameOn', { lang: langName(playLang), saved: langName(savedLang) })}</p>
      <button type="button" className="btn ghost" onClick={() => setPlayLang(null)}>{t('lng.gameOff', { saved: langName(savedLang) })}</button>
    </section>}

    <section className="panel set-card">
      <h2>{t('ui.settings')}</h2>
      <Toggle label={t('ui.sound')} on={p.sound} set={(sound) => setPrefs({ sound })} />
      <Toggle label={t('ui.motion')} on={p.calm} set={(calm) => setPrefs({ calm })} />
    </section>
  </Page>;
}
