import { createCustomFood } from '@elumia/api-client';
import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { CustomFoodFormView, navigateBackToFoods } from '@/features/nutrition/CustomFoodFormView';
import { firstRouteParam } from '@/features/nutrition/formatting';
import { useTheme } from '@/features/theme/ThemeProvider';
import { apiClient } from '@/lib/api';
import { IconButton } from '@/ui/primitives/IconButton';
import { Screen } from '@/ui/shell/Screen';
import { SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const SAVE_ERROR = 'Unable to create custom food. Check your connection and try again.';

// First Light create screen for private Custom Foods: US-0032 AC-7, AC-10, AC-11.
export default function NewCustomFoodScreen() {
  const router = useRouter();
  const { palette } = useTheme().firstLight;
  const params = useLocalSearchParams<{
    barcode?: string | string[];
    name?: string | string[];
    brand?: string | string[];
    return_to?: string | string[];
  }>();

  const initialBarcode = firstRouteParam(params.barcode).trim();
  const initialName = firstRouteParam(params.name).trim();
  const initialBrand = firstRouteParam(params.brand).trim();
  const returnTo = firstRouteParam(params.return_to).trim();

  const goBack = () => navigateBackToFoods(router);

  const handleSuccess = () => {
    if (returnTo.startsWith('/(app)/nutrition')) {
      router.replace(returnTo as Href);
      return;
    }
    goBack();
  };

  return (
    <Screen testID="custom-food-new-screen">
      <View style={styles.header}>
        <IconButton
          testID="custom-food-back-button"
          icon="back"
          label="Back to foods"
          onPress={goBack}
        />
        <Text
          accessibilityRole="header"
          style={[TYPE_ROLES.heading, styles.title, { color: palette.ink }]}
        >
          New Custom Food
        </Text>
      </View>

      <CustomFoodFormView
        key={`${initialBarcode}|${initialName}|${initialBrand}`}
        initialValues={{
          name: initialName,
          brand: initialBrand,
          barcode: initialBarcode,
        }}
        submitLabel="Create Food"
        saveErrorFallback={SAVE_ERROR}
        onSubmit={(body) => createCustomFood({ client: apiClient, body })}
        onCancel={goBack}
        onSuccess={handleSuccess}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  title: {
    flex: 1,
    flexShrink: 1,
  },
});
