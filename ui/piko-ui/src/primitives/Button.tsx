import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Icon } from '../base/Icon';
import type { IconName } from '../types';

export type ButtonVariant = 'default' | 'primary' | 'secondary';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  icon?: IconName | null;
  children?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      variant = 'default',
      icon,
      type = 'button',
      className,
      children,
      ...rest
    },
    ref,
  ) {
    const classes = [variant !== 'default' ? variant : '', className]
      .filter(Boolean)
      .join(' ');

    return (
      <button
        ref={ref}
        type={type}
        className={classes || undefined}
        {...rest}
      >
        {icon ? <Icon name={icon} /> : null}
        {children}
      </button>
    );
  },
);
