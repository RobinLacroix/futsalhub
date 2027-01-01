import { Redirect } from 'expo-router';

/** Ancienne route : la partie séances vit dans l'Effectif. Conservée pour ne casser aucun lien profond. */
export default function DashboardScreen() {
  return <Redirect href="/(tabs)/squad" />;
}
