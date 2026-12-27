import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = '@futsalhub_recorder_advanced_mode_v1';

/** Mode avancé (tirs localisés), mémorisé sur l'appareil. Normal par défaut. */
export function useAdvancedMode(): [boolean, () => void] {
  const [advanced, setAdvanced] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((v) => v === '1' && setAdvanced(true))
      .catch(() => {});
  }, []);

  const toggle = useCallback(() => {
    const next = !advanced;
    setAdvanced(next);
    AsyncStorage.setItem(KEY, next ? '1' : '0').catch(() => {});
  }, [advanced]);

  return [advanced, toggle];
}
