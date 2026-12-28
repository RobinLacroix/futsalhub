import { View, Pressable } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { Sheet, Text } from '../ui';
import type { ModeleFiche } from '../../lib/sessionSheet/sessionSheetHtml';

const MODELES: { value: ModeleFiche; label: string; detail: string }[] = [
  { value: 'paysage', label: 'Slide paysage', detail: 'La séance en colonnes, à projeter ou afficher' },
  { value: 'portrait', label: 'Fiche A4 portrait', detail: 'Le détail de chaque procédé, à emporter sur le terrain' },
];

/** Choix du modèle de fiche PDF. */
export function ExportPdfSheet({ visible, onClose, onExport }: { visible: boolean; onClose: () => void; onExport: (modele: ModeleFiche) => void }) {
  const { theme } = useTheme();

  return (
    <Sheet visible={visible} onClose={onClose} title="Exporter en PDF" maxHeight="60%">
      <View style={{ gap: theme.space.sm }}>
        {MODELES.map((m) => (
          <Pressable
            key={m.value}
            onPress={() => {
              onClose();
              onExport(m.value);
            }}
            accessibilityRole="button"
            accessibilityLabel={m.label}
            accessibilityHint={m.detail}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: theme.space.md,
              minHeight: 64,
              borderRadius: theme.radius.sm,
              padding: theme.space.md,
              backgroundColor: theme.colors.bg.surface,
              borderWidth: 1,
              borderColor: theme.colors.border.subtle,
            }}
          >
            <View style={{ width: 32, alignItems: 'center' }}>
              <View
                style={{
                  width: m.value === 'paysage' ? 32 : 23,
                  height: m.value === 'paysage' ? 23 : 32,
                  borderRadius: 3,
                  borderWidth: 2,
                  borderColor: theme.colors.text.tertiary,
                }}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="headline">{m.label}</Text>
              <Text variant="caption" tone="secondary">{m.detail}</Text>
            </View>
          </Pressable>
        ))}
      </View>
    </Sheet>
  );
}
