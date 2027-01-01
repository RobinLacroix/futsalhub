/**
 * Analyse : les matchs de la saison. La partie séances (présence, assiduité,
 * thèmes) vit dans l'Effectif (`/webapp/manager/squad`).
 */
'use client';

import { AnalyticsView } from '../analytics/AnalyticsView';

export default function AnalysePage() {
  return <AnalyticsView />;
}
