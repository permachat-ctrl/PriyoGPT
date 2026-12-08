import { useEffect, useState, type ReactNode } from 'react';
import { AccountContext } from './context';
import { AccountStore } from './store';

export function AccountProvider({ children }: { children: ReactNode }) {
  const [store] = useState(() => new AccountStore());
  useEffect(() => store.start(), [store]);
  return <AccountContext.Provider value={store}>{children}</AccountContext.Provider>;
}
