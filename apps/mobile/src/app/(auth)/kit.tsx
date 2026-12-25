import { Redirect } from 'expo-router';

import { KitScreen } from '@/ui/kit/KitScreen';

/** Development-only design system kit: a production build sends it to login. */
export default function KitRoute() {
  if (!__DEV__) {
    return <Redirect href="/(auth)/login" />;
  }

  return <KitScreen />;
}
