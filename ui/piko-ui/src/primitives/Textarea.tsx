import { forwardRef, type TextareaHTMLAttributes } from 'react';
import type { MessageStyle } from '../types';

export interface TextareaProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  textStyle?: MessageStyle;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  function Textarea({ label, textStyle, className, ...rest }, ref) {
    const classes = [textStyle, className].filter(Boolean).join(' ');
    const textareaEl = (
      <textarea ref={ref} className={classes || undefined} {...rest} />
    );
    if (!label) return textareaEl;
    return (
      <label>
        {label}
        {textareaEl}
      </label>
    );
  },
);
