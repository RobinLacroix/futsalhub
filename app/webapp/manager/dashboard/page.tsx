/** Ancienne adresse du bilan des séances, désormais dans l'Effectif : gardée pour les liens existants. */
import { redirect } from 'next/navigation';

export default function DashboardPage() {
  redirect('/webapp/manager/squad');
}
