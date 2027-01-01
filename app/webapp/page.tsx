'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabaseClient';
import { useActiveTeam } from './hooks/useActiveTeam';
import { usePlayerProfile } from './hooks/usePlayerProfile';
import { useTheme } from './contexts/ThemeContext';
import { claimPlayerLinkCode } from '@/lib/services/playerConvocationsService';
import { clubsService } from '@/lib/services/clubsService';
import { Plus, UserCircle, Building2, Shield } from 'lucide-react';
import { HomeDashboard } from './components/home/HomeDashboard';

// ─── Design tokens (FM light) ─────────────────────────────────────────────────
const C = {
  navy:     '#1e3a5f',
  card:     '#FFFFFF',
  border:   '#DDE1EA',
  text:     '#1A2332',
  muted:    '#697585',
  amber:    '#D97706',
  amberBg:  '#FEF3C7',
  green:    '#16A34A',
  greenBg:  '#DCFCE7',
  red:      '#DC2626',
  redBg:    '#FEE2E2',
};

// ─── Card wrapper ─────────────────────────────────────────────────────────────
function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={className}
      style={{
        backgroundColor: C.card,
        border: `1px solid ${C.border}`,
        borderRadius: 12,
        boxShadow: '0 1px 4px rgba(30,58,95,0.06)',
      }}
    >
      {children}
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────
export default function WebApp() {
  const { colors } = useTheme().theme;
  const { player, loading: playerLoading } = usePlayerProfile();
  const { activeTeam, teams, loading: teamsLoading } = useActiveTeam();

  const [hasClub, setHasClub] = useState<boolean | null>(null);
  const [showCreateClub, setShowCreateClub] = useState(false);
  const [newClubName, setNewClubName] = useState('');
  const [newClubDesc, setNewClubDesc] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [linkCode, setLinkCode] = useState('');
  const [linkClaiming, setLinkClaiming] = useState(false);
  const [linkClaimError, setLinkClaimError] = useState<string | null>(null);
  const [staffCode, setStaffCode] = useState('');
  const [staffJoining, setStaffJoining] = useState(false);
  const [staffJoinError, setStaffJoinError] = useState<string | null>(null);

  useEffect(() => {
    clubsService.getUserClubId().then((id) => setHasClub(!!id)).catch(() => setHasClub(true));
  }, []);

  const handleClaimCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = linkCode.trim().toUpperCase();
    if (!code) return;
    setLinkClaimError(null);
    setLinkClaiming(true);
    const result = await claimPlayerLinkCode(code);
    setLinkClaiming(false);
    if (result.ok) {
      setLinkCode('');
      window.location.reload();
    } else {
      const msg =
        result.error === 'code_not_found' ? 'Code invalide.' :
        result.error === 'code_expired' ? 'Ce code a expiré. Demandez un nouveau code à votre coach.' :
        result.error === 'already_linked_other' ? 'Votre compte est déjà lié à un autre joueur.' :
        result.error ?? 'Erreur';
      setLinkClaimError(msg);
    }
  };

  const handleJoinStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = staffCode.trim().toUpperCase();
    if (!code) return;
    setStaffJoinError(null);
    setStaffJoining(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setStaffJoinError('Vous devez être connecté.'); return; }
      await clubsService.acceptInvitationByCode(code, user.id);
      setStaffCode('');
      window.location.reload();
    } catch (err) {
      setStaffJoinError(err instanceof Error ? err.message : 'Code invalide ou expiré.');
    } finally {
      setStaffJoining(false);
    }
  };

  const handleCreateClub = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setCreating(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setCreateError('Vous devez être connecté.'); return; }
      const clubId = await clubsService.createUserClub(user.id, user.email ?? undefined);
      if (!clubId) { setCreateError('Impossible de créer le club.'); return; }
      await clubsService.setClubNameDescription(clubId, newClubName, newClubDesc);
      setShowCreateClub(false);
      setNewClubName('');
      setNewClubDesc('');
      setHasClub(true);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Erreur inconnue');
    } finally {
      setCreating(false);
    }
  };

  // ── Onboarding guards ───────────────────────────────────────────────────────
  if (hasClub === false && !player) {
    return (
      <div className="max-w-xl mx-auto py-12 px-4 space-y-6">
        {/* No club */}
        <Card>
          <div className="p-6 flex gap-4">
            <div className="w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0"
              style={{ backgroundColor: C.amberBg }}>
              <Building2 size={22} style={{ color: C.amber }} />
            </div>
            <div>
              <h2 style={{ fontWeight: 700, color: C.text, fontSize: '1rem', marginBottom: 6 }}>Aucun club associé</h2>
              <p style={{ color: C.muted, fontSize: '0.875rem', marginBottom: 14 }}>
                Créez un club pour accéder à vos équipes et données.
              </p>
              <button
                onClick={() => { setShowCreateClub(true); setCreateError(null); }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold"
                style={{ backgroundColor: C.navy, color: '#fff' }}
              >
                <Plus size={15} /> Créer un club
              </button>
            </div>
          </div>
        </Card>

        {/* Join as staff (invitation code) */}
        <Card>
          <div className="p-6 flex gap-4">
            <div className="w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0"
              style={{ backgroundColor: '#EEF2FF' }}>
              <Shield size={22} style={{ color: C.navy }} />
            </div>
            <div className="flex-1">
              <h2 style={{ fontWeight: 700, color: C.text, fontSize: '1rem', marginBottom: 6 }}>Rejoindre en tant que staff</h2>
              <p style={{ color: C.muted, fontSize: '0.875rem', marginBottom: 14 }}>
                Un admin vous a invité comme entraîneur ou lecteur ? Entrez le code d&apos;invitation.
              </p>
              <form onSubmit={handleJoinStaff} className="flex gap-2">
                <input
                  type="text"
                  value={staffCode}
                  onChange={e => setStaffCode(e.target.value.replace(/\s/g, '').toUpperCase())}
                  placeholder="ABC12XYZ"
                  maxLength={12}
                  className="flex-1 px-3 py-2 rounded-lg font-mono tracking-wider text-sm"
                  style={{ border: `2px solid ${C.border}`, color: C.text, background: '#F8FAFC' }}
                />
                <button
                  type="submit"
                  disabled={staffJoining || !staffCode.trim()}
                  className="px-4 py-2 rounded-lg text-sm font-semibold disabled:opacity-50"
                  style={{ backgroundColor: C.navy, color: '#fff' }}
                >
                  {staffJoining ? '…' : 'Rejoindre'}
                </button>
              </form>
              {staffJoinError && <p className="mt-2 text-sm" style={{ color: C.red }}>{staffJoinError}</p>}
            </div>
          </div>
        </Card>

        {/* Link player profile */}
        <Card>
          <div className="p-6 flex gap-4">
            <div className="w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0"
              style={{ backgroundColor: C.greenBg }}>
              <UserCircle size={22} style={{ color: C.green }} />
            </div>
            <div className="flex-1">
              <h2 style={{ fontWeight: 700, color: C.text, fontSize: '1rem', marginBottom: 6 }}>Lier mon profil joueur</h2>
              <p style={{ color: C.muted, fontSize: '0.875rem', marginBottom: 14 }}>
                Votre coach vous a donné un code de liaison joueur ?
              </p>
              <form onSubmit={handleClaimCode} className="flex gap-2">
                <input
                  type="text"
                  value={linkCode}
                  onChange={e => setLinkCode(e.target.value.replace(/\s/g, '').toUpperCase())}
                  placeholder="ABC12XYZ"
                  maxLength={12}
                  className="flex-1 px-3 py-2 rounded-lg font-mono tracking-wider text-sm"
                  style={{ border: `2px solid ${C.border}`, color: C.text, background: '#F8FAFC' }}
                />
                <button
                  type="submit"
                  disabled={linkClaiming || !linkCode.trim()}
                  className="px-4 py-2 rounded-lg text-sm font-semibold disabled:opacity-50"
                  style={{ backgroundColor: C.green, color: '#fff' }}
                >
                  {linkClaiming ? '…' : 'Valider'}
                </button>
              </form>
              {linkClaimError && <p className="mt-2 text-sm" style={{ color: C.red }}>{linkClaimError}</p>}
            </div>
          </div>
        </Card>

        {showCreateClub && (
          <div className="fixed inset-0 flex items-center justify-center z-50 p-4"
            style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
            <Card className="w-full max-w-md p-6">
              <h3 style={{ fontWeight: 700, color: C.text, fontSize: '1rem', marginBottom: 16 }}>Créer un club</h3>
              {createError && <p className="mb-3 text-sm p-3 rounded-lg" style={{ backgroundColor: C.redBg, color: C.red }}>{createError}</p>}
              <form onSubmit={handleCreateClub} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium mb-1" style={{ color: C.text }}>Nom du club</label>
                  <input type="text" value={newClubName} onChange={e => setNewClubName(e.target.value)}
                    required className="w-full px-3 py-2 rounded-lg text-sm"
                    style={{ border: `1.5px solid ${C.border}`, color: C.text }} />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1" style={{ color: C.text }}>Description</label>
                  <textarea value={newClubDesc} onChange={e => setNewClubDesc(e.target.value)}
                    rows={2} className="w-full px-3 py-2 rounded-lg text-sm"
                    style={{ border: `1.5px solid ${C.border}`, color: C.text }} />
                </div>
                <div className="flex gap-2 justify-end">
                  <button type="button" onClick={() => setShowCreateClub(false)}
                    className="px-4 py-2 rounded-lg text-sm" style={{ color: C.muted }}>Annuler</button>
                  <button type="submit" disabled={creating}
                    className="px-4 py-2 rounded-lg text-sm font-semibold disabled:opacity-50"
                    style={{ backgroundColor: C.navy, color: '#fff' }}>
                    {creating ? 'Création…' : 'Créer'}
                  </button>
                </div>
              </form>
            </Card>
          </div>
        )}
      </div>
    );
  }

  // ── Accueil ─────────────────────────────────────────────────────────────────
  if (activeTeam) return <HomeDashboard key={activeTeam.id} team={activeTeam} />;
  if (teamsLoading || teams.length > 0 || hasClub === null || playerLoading) {
    return <p role="status" className="py-12 text-center text-sm" style={{ color: colors.text.secondary }}>Chargement…</p>;
  }
  // Compte joueur sans rôle staff : son espace. Staff sans équipe : la première étape.
  const start = player
    ? { text: 'Tes matchs, tes séances et tes statistiques sont dans ton espace joueur.', href: '/webapp/player', label: 'Ouvrir mon espace' }
    : { text: 'Crée ta première équipe pour suivre tes séances et tes matchs.', href: '/webapp/manager/teams', label: 'Ajouter une équipe' };
  return (
    <div className="mx-auto max-w-xl rounded-xl border p-6" style={{ background: colors.bg.surface, borderColor: colors.border.subtle, color: colors.text.primary }}>
      <p className="mb-4 text-sm">{start.text}</p>
      <Link href={start.href} className="inline-flex min-h-10 items-center rounded-lg px-4 text-sm font-semibold" style={{ background: colors.accent.fill, color: colors.text.onFill }}>{start.label}</Link>
    </div>
  );
}
