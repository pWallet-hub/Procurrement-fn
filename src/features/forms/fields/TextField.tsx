import { Field, fieldAria } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import type { FieldProps } from '@/features/forms/types';
import { acceptWithinWordLimit, getFieldWordLimit } from '@/features/forms/wordLimit';

/** type "text" (also the fallback for unknown field types). */
export function TextField({ field, container, rootData, id, value, onChange, error, readOnly, required, inline }: FieldProps) {
  const currentValue = typeof value === 'string' ? value : value == null ? '' : String(value);
  const wordLimit = getFieldWordLimit(field.label, field.maxWords);
  const idType = container.id_type ?? rootData.id_type;
  const isRwandaNationalId = field.key === 'id_number' && idType === 'rwanda_national_id';
  const idError = isRwandaNationalId && currentValue !== '' && !/^\d{16}$/.test(currentValue)
    ? 'Enter exactly 16 digits for a Rwanda national ID.'
    : undefined;
  const displayedError = error ?? idError;

  return (
    <Field id={id} label={field.label} help={field.help} error={displayedError} required={required} hideLabel={inline}>
      <Input
        {...fieldAria(id, field.help, displayedError, required)}
        type="text"
        inputMode={isRwandaNationalId ? 'numeric' : undefined}
        pattern={isRwandaNationalId ? '[0-9]{16}' : undefined}
        value={currentValue}
        maxLength={isRwandaNationalId ? 16 : field.maxLength}
        readOnly={readOnly}
        title={isRwandaNationalId ? 'Enter exactly 16 digits' : `Maximum ${wordLimit} words`}
        onChange={(e) => onChange(isRwandaNationalId
          ? e.target.value.replace(/\D/g, '').slice(0, 16)
          : acceptWithinWordLimit(e.target.value, currentValue, wordLimit))}
      />
    </Field>
  );
}
