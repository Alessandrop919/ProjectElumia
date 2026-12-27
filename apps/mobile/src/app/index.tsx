import { StartupLoading } from '@/features/auth/StartupLoading';

export default function RootIndexScreen() {
  return <StartupLoading testID="root-index-loading" logoTestID="root-index-logo" />;
}
