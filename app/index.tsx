import { StyleSheet, View } from 'react-native';

import { colors } from '@/theme/colors';

// Placeholder for the Space screen (Phase 5). T0.1 establishes that the app
// builds and renders; the real Space arrives with the design system.
export default function SpacePlaceholder() {
  return (
    <View style={styles.container}>
      <View style={styles.core} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.space,
  },
  core: {
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: colors.bone,
  },
});
