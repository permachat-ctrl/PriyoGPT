import { AppLink } from '../ui/AppLink';
import type { Usage } from '../../account/types';
import { formatCredits } from '../../account/format';

export function UsageIndicator({ usage, compact = false }: { usage: Usage; compact?: boolean }) {
  return (
    <div className={`usage-indicator ${compact ? 'usage-indicator--compact' : ''}`}>
      <div className="usage-label">
        <span>AI usage</span>
        <strong>{usage.percentage}% remaining</strong>
      </div>
      <div
        className="usage-track"
        role="progressbar"
        aria-label="AI usage remaining"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={usage.percentage}
      >
        <span style={{ width: `${usage.percentage}%` }} />
      </div>
      <p>
        {formatCredits(usage.remaining)} of {formatCredits(usage.allocated)} credits
      </p>
      {usage.lowUsage && (
        <p role="status">
          Your credits are running low. Additional credits require an admin allocation.
        </p>
      )}
      {compact && (
        <AppLink href="/account">
          Usage details <span aria-hidden="true">↗</span>
        </AppLink>
      )}
    </div>
  );
}
