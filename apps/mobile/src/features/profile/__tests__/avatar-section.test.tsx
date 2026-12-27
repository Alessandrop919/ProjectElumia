import { fireEvent, render, screen } from '@testing-library/react-native';

import { AvatarSection, type AvatarSectionProps } from '@/features/profile/AvatarSection';

const URL = 'https://api.dicebear.com/9.x/shapes/png?seed=ada1234567890abc&size=128';

function section(props: Partial<AvatarSectionProps> = {}) {
  return (
    <AvatarSection
      avatarUrl={URL}
      displayName="Ada Lovelace"
      email="ada@example.com"
      avatarStyle="shapes"
      onSelectStyle={jest.fn()}
      onRegenerate={jest.fn()}
      {...props}
    />
  );
}

describe('AvatarSection', () => {
  it('shows the 80 wide preview, the account, and the three styles', async () => {
    await render(section());

    expect(screen.getByTestId('profile-avatar-preview')).toHaveStyle({ width: 80, height: 80 });
    expect(screen.getByTestId('profile-avatar-preview-image')).toHaveProp('source', { uri: URL });
    expect(screen.getByRole('header', { name: 'Ada Lovelace' })).toBeTruthy();
    expect(screen.getByTestId('profile-email')).toHaveTextContent('ada@example.com');
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByTestId('profile-avatar-style-shapes')).toBeChecked();
  });

  it('reports a style choice and a regeneration', async () => {
    const onSelectStyle = jest.fn();
    const onRegenerate = jest.fn();
    await render(section({ onSelectStyle, onRegenerate }));

    await fireEvent.press(screen.getByTestId('profile-avatar-style-identicon'));
    await fireEvent.press(screen.getByTestId('profile-avatar-regenerate'));

    expect(onSelectStyle).toHaveBeenCalledWith('identicon');
    expect(onRegenerate).toHaveBeenCalledTimes(1);
  });

  it('blocks both while disabled and announces the server error', async () => {
    const onRegenerate = jest.fn();
    await render(section({ disabled: true, onRegenerate, error: 'Disallowed avatar URL' }));

    await fireEvent.press(screen.getByTestId('profile-avatar-regenerate'));

    expect(onRegenerate).not.toHaveBeenCalled();
    expect(screen.getByTestId('profile-avatar-style-shapes')).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('Disallowed avatar URL');
  });
});
