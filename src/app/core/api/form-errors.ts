import type { AbstractControl } from '@angular/forms';
import { isApiError } from './api-error';

/**
 * Shows the server's field errors (from a `validation-failed` answer) on a form's
 * controls as `{ server: { message } }`, which `me-field-error` displays. The error
 * goes away when the field is edited, as the control's own validators run again.
 *
 * `names` maps a server field to a control path where they differ
 * (`{ newPassword: 'password' }`). Returns the path of the first control marked,
 * to focus it, or `null` when none matched.
 */
export function showServerErrors(form: AbstractControl, err: unknown, names: Record<string, string> = {}): string | null {
  if (!isApiError(err)) return null;
  let first: string | null = null;
  for (const [field, message] of Object.entries(err.fields)) {
    const path = names[field] ?? field;
    const control = form.get(path);
    if (!control) continue;
    control.setErrors({ ...control.errors, server: { message } });
    control.markAsTouched();
    first ??= path;
  }
  return first;
}
