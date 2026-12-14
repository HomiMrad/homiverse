import '@fontsource-variable/unbounded/index.css';
import '@fontsource-variable/onest/index.css';
import './styles.css';
import { Component, lazy, Suspense, useEffect, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { I18nProvider, useI18n } from './i18n/index.tsx';
import { Home, NotFound, Play } from './pages/Home.tsx';
import { HostRoom } from './pages/HostRoom.tsx';
import { HostSetup } from './pages/HostSetup.tsx';
import { Join } from './pages/Join.tsx';
import { Legal } from './pages/Legal.tsx';
import { LibraryPage } from './pages/Library.tsx';
import { PlayerRoom } from './pages/PlayerRoom.tsx';
import { Settings } from './pages/Settings.tsx';

const Admin = lazy(() => import('./pages/Admin.tsx').then((m) => ({ default: m.Admin })));
function Top() { const { pathname } = useLocation(); useEffect(() => { scrollTo(0, 0); }, [pathname]); return null; }
function Broken() { const { t } = useI18n(); return <div className="center-page"><p className="error" role="alert">{t('err.unknown')}</p><button type="button" className="btn primary" onClick={() => location.reload()}>{t('ui.retry')}</button></div>; }
/** A bug in one screen must not leave a class in front of a white page: reload returns to the same seat. */
class Safe extends Component<{ children: ReactNode }, { bad: boolean }> { state = { bad: false }; static getDerivedStateFromError() { return { bad: true }; } componentDidCatch(e: unknown) { console.error(e); } render() { return this.state.bad ? <Broken /> : this.props.children; } }

createRoot(document.getElementById('root')!).render(
  <I18nProvider><Safe><BrowserRouter><Top /><Suspense fallback={null}><Routes>
    <Route path="/" element={<Home />} /><Route path="/play" element={<Play />} /><Route path="/quizzes" element={<LibraryPage />} /><Route path="/host" element={<HostSetup />} /><Route path="/host/room" element={<HostRoom />} />
    <Route path="/join" element={<Join key="j" />} /><Route path="/join/:pin" element={<Join key="p" />} /><Route path="/game" element={<PlayerRoom />} /><Route path="/admin" element={<Admin />} /><Route path="/settings" element={<Settings />} /><Route path="/privacy" element={<Legal doc="privacy" />} /><Route path="/terms" element={<Legal doc="terms" />} /><Route path="*" element={<NotFound />} />
  </Routes></Suspense></BrowserRouter></Safe></I18nProvider>,
);
