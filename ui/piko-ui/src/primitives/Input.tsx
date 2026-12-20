import { forwardRef, type InputHTMLAttributes } from 'react';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, ...rest },
  ref,
) {
  const inputEl = <input ref={ref} {...rest} />;
  if (!label) return inputEl;
  return (
    <label>
      {label}
      {inputEl}
    </label>
  );
});
