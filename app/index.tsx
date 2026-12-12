import { StyleSheet, View } from 'react-native';

import { Background } from '@/ui/Background';
import { Text } from '@/ui/Text';
import { colors } from '@/theme/colors';

// Placeholder for the Space screen (Phase 5). T1.x builds the real thing.
export default function SpacePlaceholder() {
  return (
    <Background>
      <View style={styles.container}>
        <View style={styles.core} />
        <Text variant="displayL" tone="primary">
          8motion
        </Text>
      </View>
    </Background>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 32,
  },
  core: {
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: colors.bone,
  },
});
