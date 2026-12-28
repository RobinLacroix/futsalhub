'use client';

import { useEffect, useState } from 'react';
import { getMyHealthConsent } from '@/lib/services/painReportsService';

/**
 * Accord du joueur pour ses données de santé, demandé avant sa première
 * déclaration de douleur. Miroir de `mobile/components/HealthConsent.tsx`.
 *
 * `active` : relit l'accord à chaque ouverture du formulaire. Laisser `false`
 * sur le lien public : sans compte, on ne peut pas savoir, donc on redemande.
 */
export function useHealthConsent(active: boolean) {
  const [given, setGiven] = useState(false);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    setChecked(false);
    void getMyHealthConsent().then((v) => { if (!cancelled) setGiven(v); });
    return () => { cancelled = true; };
  }, [active]);

  return { needed: !given, checked, setChecked, ok: given || checked };
}

export default function HealthConsent({
  checked,
  onChange,
  textColor,
  borderColor,
  background,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  textColor: string;
  borderColor: string;
  background: string;
}) {
  return (
    <div style={{ marginTop: 14, padding: '12px 14px', borderRadius: 10, border: `1px solid ${borderColor}`, background, color: textColor, fontSize: 13, lineHeight: 1.5 }}>
      <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer', fontWeight: 600 }}>
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          style={{ width: 20, height: 20, flexShrink: 0, cursor: 'pointer' }}
        />
        J&apos;accepte que FutsalHub enregistre mes douleurs et les montre au staff de mon club.
      </label>
      <p style={{ margin: '8px 0 0' }}>
        C&apos;est facultatif et tu peux changer d&apos;avis à tout moment. Si tu as moins de 15 ans, un
        parent doit aussi être d&apos;accord.{' '}
        <a href="/privacy" target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'underline' }}>
          En savoir plus
        </a>
      </p>
    </div>
  );
}
