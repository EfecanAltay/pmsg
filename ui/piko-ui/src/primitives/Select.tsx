import { forwardRef, type SelectHTMLAttributes } from 'react';

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
}

export interface SelectProps<T extends string = string>
  extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  options: readonly SelectOption<T>[];
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  function Select({ label, options, ...rest }, ref) {
    const selectEl = (
      <select ref={ref} {...rest}>
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    );
    if (!label) return selectEl;
    return (
      <label>
        {label}
        {selectEl}
      </label>
    );
  },
);
