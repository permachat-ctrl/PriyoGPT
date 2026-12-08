export type AccountUser = {
  id: string;
  username: string;
  role: 'user' | 'admin';
  createdAt: string;
};
export type Identity = { user: AccountUser | null; csrfToken: string | null };
export type Usage = {
  allocated: string;
  remaining: string;
  consumed: string;
  reserved: string;
  percentage: number;
  lowUsage: boolean;
  dailyConsumption: string;
  monthlyConsumption: string;
  dailyLimit: string;
  monthlyLimit: string;
  periodTimezone: string;
  refill: 'manual';
  perModel: Record<'standard' | 'pro' | 'max', string>;
};
export type UsageRecord = {
  id: string;
  model: 'standard' | 'pro' | 'max';
  state: string;
  consumed: string;
  reserved: string;
  createdAt: string;
  finishedAt: string | null;
};
export type AccountSnapshot = Identity & {
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  usage: Usage | null;
};
