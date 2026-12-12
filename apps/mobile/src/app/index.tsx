import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

export default function RootIndexScreen() {
  return (
    <View style={styles.container} testID="root-index-loading">
      <ActivityIndicator size="large" color="#0F172A" />
      <Text style={styles.text}>ProjectElumia</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
    gap: 12,
  },
  text: {
    fontSize: 15,
    color: '#475569',
  },
});
