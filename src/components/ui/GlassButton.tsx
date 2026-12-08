import {
  useState,
  type AnchorHTMLAttributes,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { followInternalLink } from '../../lib/navigation';

type Ripple = { x: number; y: number; id: number };
type CommonProps = {
  children: ReactNode;
  variant?: 'primary' | 'glass' | 'quiet';
  className?: string;
};
type Props = CommonProps &
  (
    | ({ href: string } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'className' | 'children'>)
    | ({ href?: never } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'children'>)
  );

export function GlassButton({ variant = 'glass', className = '', children, ...props }: Props) {
  const [ripple, setRipple] = useState<Ripple | null>(null);
  const createRipple = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    setRipple({
      x: event.clientX - bounds.left,
      y: event.clientY - bounds.top,
      id: performance.now(),
    });
  };
  const content = (
    <>
      {ripple && (
        <span
          key={ripple.id}
          className="button-ripple"
          aria-hidden="true"
          style={{ '--ripple-x': `${ripple.x}px`, '--ripple-y': `${ripple.y}px` } as CSSProperties}
          onAnimationEnd={() => setRipple(null)}
        />
      )}
      {children}
    </>
  );
  const classes = `button button--${variant} ${className}`;
  if ('href' in props && props.href !== undefined) {
    const { onClick, ...linkProps } = props as AnchorHTMLAttributes<HTMLAnchorElement>;
    return (
      <a
        {...linkProps}
        className={classes}
        onPointerDown={createRipple}
        onClick={(event) => {
          onClick?.(event);
          followInternalLink(event);
        }}
      >
        {content}
      </a>
    );
  }
  return (
    <button
      type="button"
      {...(props as ButtonHTMLAttributes<HTMLButtonElement>)}
      className={classes}
      onPointerDown={createRipple}
    >
      {content}
    </button>
  );
}
