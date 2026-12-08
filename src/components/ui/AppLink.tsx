import type { AnchorHTMLAttributes } from 'react';
import { followInternalLink } from '../../lib/navigation';

export function AppLink({ onClick, ...props }: AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a
      {...props}
      onClick={(event) => {
        onClick?.(event);
        followInternalLink(event);
      }}
    />
  );
}
