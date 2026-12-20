import { forwardRef, type InputHTMLAttributes } from 'react';

export interface CheckboxProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: string;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(
  function Checkbox({ label, className, ...rest }, ref) {
    const labelClass = ['check', className].filter(Boolean).join(' ');
    return (
      <label className={labelClass}>
        <input ref={ref} type="checkbox" {...rest} />
        {label}
      </label>
    );
  },
);
