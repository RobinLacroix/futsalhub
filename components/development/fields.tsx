'use client';

/** Champs et boutons du plan individuel sur le web : libellé visible, aide et erreur reliées au champ. */
import { useId, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from 'react';
import { useTheme } from '@/app/webapp/contexts/ThemeContext';

export function TextField({ label, hint, error, value, onChange, onBlur, optional, multiline, type = 'text', maxLength, readOnly, rows = 2 }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  hint?: string;
  error?: string;
  optional?: boolean;
  multiline?: boolean;
  type?: 'text' | 'date';
  maxLength?: number;
  readOnly?: boolean;
  rows?: number;
}) {
  const id = useId();
  const { theme } = useTheme();
  const c = theme.colors;
  const note = error ?? hint;
  const props = {
    id, value, maxLength, readOnly, onBlur,
    'aria-describedby': note ? `${id}-note` : undefined,
    'aria-invalid': error ? true : undefined,
    onChange: (e: { target: { value: string } }) => onChange(e.target.value),
    className: 'mt-1 block w-full min-h-11 rounded-lg px-3 py-2 text-base',
    style: {
      border: `1px solid ${error ? c.negative.default : c.border.strong}`,
      background: readOnly ? c.bg.canvas : c.bg.surface,
      color: c.text.primary,
    } as CSSProperties,
  };
  return (
    <div>
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
        {optional && <span className="font-normal" style={{ color: c.text.secondary }}> (facultatif)</span>}
      </label>
      {multiline ? <textarea rows={rows} {...props} /> : <input type={type} {...props} />}
      {note && (
        <p id={`${id}-note`} role={error ? 'alert' : undefined} className="mt-1 text-sm" style={{ color: error ? c.negative.default : c.text.secondary }}>
          {note}
        </p>
      )}
    </div>
  );
}

export function Btn({ tone = 'secondary', className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: 'primary' | 'secondary' | 'quiet' }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const style: CSSProperties =
    tone === 'primary' ? { background: c.accent.fill, color: c.text.onFill }
      : tone === 'secondary' ? { background: c.bg.surface, color: c.text.primary, border: `1px solid ${c.border.strong}` }
        : { color: c.text.primary, textDecoration: 'underline' };
  return (
    <button type="button" {...rest} style={style}
      className={`min-h-11 cursor-pointer rounded-lg px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${className}`} />
  );
}

export function Panel({ title, children }: { title?: string; children: ReactNode }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <section className="flex flex-col gap-4 rounded-xl p-4" style={{ background: c.bg.surface, border: `1px solid ${c.border.subtle}`, color: c.text.primary }}>
      {title && <h2 className="text-lg font-bold">{title}</h2>}
      {children}
    </section>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  const { theme } = useTheme();
  return <p role="alert" className="text-base" style={{ color: theme.colors.negative.default }}>{children}</p>;
}
