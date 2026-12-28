'use client';

/**
 * Logo du club (admin) — affiché en tête de la fiche PDF des séances.
 *
 * L'image est réduite à 256 px dans le navigateur et enregistrée directement dans
 * `clubs.logo_url` (data URL, quelques dizaines de Ko) : pas de fichier public à
 * gérer, et la fiche s'imprime sans attendre un téléchargement. L'écriture est
 * réservée aux admins par la policy RLS de `clubs`.
 */

import { useRef, useState } from 'react';
import { ImageIcon } from 'lucide-react';
import { clubsService } from '@/lib/services';

const TAILLE = 256;

/** Image centrée dans un carré PNG transparent, proportions gardées. */
async function reduireLogo(fichier: File): Promise<string> {
  const url = URL.createObjectURL(fichier);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    // Un SVG sans dimensions a une taille naturelle nulle : on le dessine en carré.
    const w = img.naturalWidth || TAILLE;
    const h = img.naturalHeight || TAILLE;
    const echelle = TAILLE / Math.max(w, h);
    const canvas = document.createElement('canvas');
    canvas.width = TAILLE;
    canvas.height = TAILLE;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas indisponible');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, (TAILLE - w * echelle) / 2, (TAILLE - h * echelle) / 2, w * echelle, h * echelle);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function ClubLogoEditor({ clubId, initialLogo }: { clubId: string; initialLogo: string | null }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [logo, setLogo] = useState(initialLogo);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const save = async (suivant: string | null) => {
    setSaving(true);
    setFeedback(null);
    try {
      await clubsService.setClubLogo(clubId, suivant);
      setLogo(suivant);
      setFeedback({ tone: 'ok', text: suivant ? 'Logo enregistré.' : 'Logo retiré.' });
    } catch {
      setFeedback({ tone: 'error', text: "Échec de l'enregistrement." });
    } finally {
      setSaving(false);
    }
  };

  const choisir = async (fichier: File | undefined) => {
    if (!fichier) return;
    let image: string;
    try {
      image = await reduireLogo(fichier);
    } catch {
      setFeedback({ tone: 'error', text: 'Image illisible. Utilise un fichier PNG, JPG, WebP ou SVG.' });
      return;
    }
    await save(image);
  };

  return (
    <div className="fm-card">
      <div className="fm-card-header">
        <div className="fm-card-accent" />
        <div className="fm-card-title"><ImageIcon size={15} /> Logo du club</div>
      </div>
      <div className="fm-card-body">
        <p style={{ fontSize: '0.8125rem', color: '#6B7280', marginTop: 0, marginBottom: 14 }}>
          Affiché en tête de la fiche PDF de tes séances, dans un rond sur fond noir.
        </p>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div
            style={{
              width: 64, height: 64, borderRadius: '50%', background: '#141414', color: '#9CA3AF',
              display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0,
            }}
          >
            {logo
              // eslint-disable-next-line @next/next/no-img-element -- data URL, rien à optimiser
              ? <img src={logo} alt="Logo du club" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
              : <ImageIcon size={22} aria-hidden />}
          </div>
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            aria-label="Fichier du logo"
            hidden
            onChange={(e) => {
              const fichier = e.target.files?.[0];
              e.target.value = ''; // permet de rechoisir le même fichier
              void choisir(fichier);
            }}
          />
          <button type="button" className="fm-btn fm-btn-secondary" disabled={saving} onClick={() => inputRef.current?.click()}>
            {saving ? 'Enregistrement…' : logo ? 'Changer le logo' : 'Choisir une image'}
          </button>
          {logo && (
            <button type="button" className="fm-btn fm-btn-outline-danger" disabled={saving} onClick={() => save(null)}>
              Retirer
            </button>
          )}
          {feedback && (
            <span
              role="status"
              style={{
                fontSize: '0.8125rem',
                fontWeight: feedback.tone === 'error' ? 700 : 400,
                color: feedback.tone === 'error' ? '#DC2626' : '#6B7280',
              }}
            >
              {feedback.text}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
