'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabaseClient';

/**
 * Session absente à l'ouverture : retour à la connexion, puis à la page demandée.
 * Session perdue en cours d'utilisation : un bandeau, pas de redirection, pour ne pas
 * faire perdre un match en cours de saisie ou une séance non enregistrée.
 */
export function SessionGuard() {
  const router = useRouter();
  const [expiree, setExpiree] = useState(false);

  useEffect(() => {
    let actif = true;
    let connecte = false;
    let delai: ReturnType<typeof setTimeout> | undefined;

    supabase.auth.getSession().then(({ data: { session }, error }) => {
      if (!actif) return;
      if (session) { connecte = true; return; }
      // Réseau coupé (gymnase) : la session existe peut-être encore, on ne chasse personne.
      if (error && isAuthRetryableFetchError(error)) return;
      if (connecte) return;
      router.replace(`/signin?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((evenement, session) => {
      clearTimeout(delai);
      if (session) {
        connecte = true;
        setExpiree(false);
      } else if (evenement === 'SIGNED_OUT' && connecte) {
        // Déconnexion volontaire : la page est quittée avant la fin du délai.
        delai = setTimeout(() => setExpiree(true), 2000);
      }
    });

    return () => {
      actif = false;
      clearTimeout(delai);
      subscription.unsubscribe();
    };
  }, [router]);

  if (!expiree) return null;
  return (
    <div role="alert" className="fixed top-14 left-1/2 -translate-x-1/2 z-[70] w-[calc(100vw-2rem)] max-w-xl flex flex-wrap items-center gap-3 px-4 py-3 rounded-lg shadow-xl bg-white border border-gray-300">
      <p className="flex-1 min-w-[14rem] text-sm text-gray-800">
        Votre session a expiré. Reconnectez-vous dans un nouvel onglet, puis revenez ici : votre saisie est conservée.
      </p>
      <a href="/signin" target="_blank" rel="noopener" className="fm-btn fm-btn-primary shrink-0">Se reconnecter</a>
    </div>
  );
}
