import { useLayoutEffect, useRef } from 'react';
import { Field, fieldAria } from '@/components/ui/Field';
import { Textarea } from '@/components/ui/Input';
import type { FieldProps } from '@/features/forms/types';
import { acceptWithinWordLimit, getFieldWordLimit, isNotedDetails, isPurposeJustification } from '@/features/forms/wordLimit';

export function TextareaField({ field, id, value, onChange, error, readOnly, required, inline }: FieldProps) {
  const currentValue = typeof value === 'string' ? value : '';
  const isPurpose = isPurposeJustification(field.label);
  const isNoted = isNotedDetails(field.label);
  const wordLimit = getFieldWordLimit(field.label, field.maxWords);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    if (!isPurpose || !textareaRef.current) return;
    const textarea = textareaRef.current;
    textarea.style.height = 'auto';
    textarea.style.height = `${textarea.scrollHeight}px`;
  }, [currentValue, isPurpose]);

  const rows = isPurpose || isNoted || inline ? 2 : 4;

  return (
    <Field id={id} label={field.label} help={field.help} error={error} required={required} hideLabel={inline}>
      <Textarea
        ref={textareaRef}
        className={isPurpose ? 'textarea--purpose' : isNoted ? 'textarea--compact' : undefined}
        {...fieldAria(id, field.help, error, required)}
        value={currentValue}
        maxLength={field.maxLength}
        readOnly={readOnly}
        rows={rows}
        title={`Maximum ${wordLimit} words`}
        onChange={(e) => onChange(acceptWithinWordLimit(e.target.value, currentValue, wordLimit))}
      />
    </Field>
  );
}