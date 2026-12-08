import { useEffect, useRef } from 'react';
import { Layout } from './components/Layout';
import { useLocation } from './lib/navigation';
import { HomePage } from './pages/HomePage';
import { AppearancePage } from './pages/AppearancePage';
import { AboutPage } from './pages/AboutPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ChatPage } from './pages/ChatPage';
import { AccountPage } from './pages/AccountPage';
import { isConversationId } from './chat/types';

const titles: Record<string, string> = {
  '/': 'PriyoGPT — Your space for AI conversations',
  '/chat': 'A fresh conversation — PriyoGPT',
  '/appearance': 'Make it yours — PriyoGPT',
  '/about': 'A little about PriyoGPT',
  '/account': 'Your account — PriyoGPT',
};

export function App() {
  const location = useLocation();
  const pathname = new URL(location, window.location.origin).pathname.replace(/\/+$/, '') || '/';
  const previousLocation = useRef(location);
  const previousPathname = useRef(pathname);
  const chatId = pathname.startsWith('/chat/') ? pathname.slice(6) : null;
  const isChatRoute = pathname === '/chat' || (chatId !== null && isConversationId(chatId));

  useEffect(() => {
    document.title =
      titles[pathname] ?? (isChatRoute ? 'Conversation — PriyoGPT' : 'Page not found — PriyoGPT');
    const changed = previousLocation.current !== location;
    const withinChat = previousPathname.current.startsWith('/chat') && pathname.startsWith('/chat');
    previousLocation.current = location;
    previousPathname.current = pathname;
    const hash = location.split('#')[1];
    const frame = requestAnimationFrame(() => {
      if (hash) {
        const target = document.getElementById(hash);
        target?.scrollIntoView({ behavior: 'auto' });
        target?.focus({ preventScroll: true });
      } else if (changed) {
        window.scrollTo({ top: 0, behavior: 'instant' });
        if (!withinChat) document.getElementById('main-content')?.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [location, pathname, isChatRoute]);

  if (isChatRoute) return <ChatPage conversationId={chatId} />;

  let page;
  if (pathname === '/') page = <HomePage />;
  else if (pathname === '/appearance') page = <AppearancePage />;
  else if (pathname === '/about') page = <AboutPage />;
  else if (pathname === '/account') page = <AccountPage />;
  else page = <NotFoundPage />;

  return <Layout pathname={pathname}>{page}</Layout>;
}
