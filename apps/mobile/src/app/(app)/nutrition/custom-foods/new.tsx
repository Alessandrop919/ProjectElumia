import { createCustomFood } from '@elumia/api-client';
import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { ScreenContainer } from '@/components/ScreenContainer';
import {
  CustomFoodForm,
  customFoodScreenHeaderStyles,
  firstRouteParam,
  navigateBackToFoods,
} from '@/features/nutrition/CustomFoodForm';
import { useTheme } from '@/features/theme/ThemeProvider';
import { apiClient } from '@/lib/api';

const SAVE_ERROR = 'Unable to create custom food. Check your connection and try again.';

export default function NewCustomFoodScreen() {
  const router = useRouter();
  const { colors } = useTheme();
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
    <ScreenContainer centered={false} testID="custom-food-new-screen">
      <View style={customFoodScreenHeaderStyles.header}>
        <Button
          label="← Back"
          variant="ghost"
          size="sm"
          testID="custom-food-back-button"
          onPress={goBack}
        />
        <View style={customFoodScreenHeaderStyles.titleBlock}>
          <Text style={[customFoodScreenHeaderStyles.kicker, { color: colors.inkMuted }]}>
            NUTRITION // CUSTOM FOODS
          </Text>
          <Text
            accessibilityRole="header"
            style={[customFoodScreenHeaderStyles.title, { color: colors.inkPrimary }]}
          >
            New Custom Food
          </Text>
        </View>
      </View>

      <CustomFoodForm
        key={`${initialBarcode}|${initialName}|${initialBrand}`}
        mode="create"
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
    </ScreenContainer>
  );
}
