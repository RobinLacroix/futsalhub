/**
 * Analyse : tout ce qui vient des matchs. La partie séances (présence, assiduité,
 * thèmes) vit dans l'Effectif, la charge et l'infirmerie dans Performance.
 *
 * Les anciennes routes `/dashboard`, `/analytics` et `/tracker` subsistent pour
 * ne casser aucun lien profond.
 */

import { View } from 'react-native';
import { AnalyticsView } from '../../components/AnalyticsView';
import { MatchAnalyticsProvider } from '../../components/analytics/MatchAnalyticsContext';
import { useTheme } from '../../contexts/ThemeContext';

export default function AnalyseScreen() {
  const { theme } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg.canvas, paddingTop: theme.space.sm }}>
      <MatchAnalyticsProvider>
        <AnalyticsView />
      </MatchAnalyticsProvider>
    </View>
  );
}
