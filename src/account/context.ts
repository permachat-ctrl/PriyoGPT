import { createContext, useContext, useSyncExternalStore } from 'react';
import type { AccountStore } from './store';

export const AccountContext = createContext<AccountStore | null>(null);
export function useAccount() {
  const store = useContext(AccountContext);
  if (!store) throw new Error('AccountProvider is required.');
  const account = useSyncExternalStore(store.subscribe, store.getSnapshot);
  return {
    ...account,
    refresh: store.refresh,
    authenticate: store.authenticate,
    logout: store.logout,
    changePassword: store.changePassword,
  };
}
