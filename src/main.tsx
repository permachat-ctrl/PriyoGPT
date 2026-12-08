import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { AppearanceProvider } from './state/AppearanceProvider';
import { ChatProvider } from './chat/ChatProvider';
import { AccountProvider } from './account/AccountProvider';
import './styles/fonts.css';
import './styles/global.css';
import './styles/components.css';
import './styles/pages.css';
import './styles/chat.css';
import './styles/account.css';
import './styles/theme.css';
import './styles/typography.css';
import './styles/cursor.css';
import { CustomCursor } from './components/CustomCursor';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppearanceProvider>
      <AccountProvider>
        <ChatProvider>
          <App />
          <CustomCursor />
        </ChatProvider>
      </AccountProvider>
    </AppearanceProvider>
  </React.StrictMode>,
);
