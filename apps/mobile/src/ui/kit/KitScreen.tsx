// Development-only kit screen: DESIGN_SYSTEM.md Section 12. Later tasks append to `SECTIONS`.
import type {
  ActivityHistoryListResponse,
  CustomFoodResponse,
  ExerciseHistoryEntry,
  ExerciseResponse,
  FoodCandidateResponse,
  LastSessionSummary,
  LibraryFoodResponse,
  NutritionDailySummaryResponse,
  NutritionDiaryDayResponse,
  NutritionDiaryEntryResponse,
  SavedMealSummaryResponse,
  WorkoutSessionDetailResponse,
  WorkoutSetResponse,
  WorkoutTemplateSummaryResponse,
} from '@elumia/api-client';
import { type ComponentType, type ReactNode, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AuthScreen } from '@/features/auth/AuthScreen';
import { ImportStatus } from '@/features/health/ImportStatus';
import type { ImportState } from '@/features/health/useSamsungImport';
import { DaySection } from '@/features/home/DaySection';
import { type MealsDay, MealsSection } from '@/features/home/MealsSection';
import {
  type WeekBriefing,
  WeekSection,
  type WeekSummary,
} from '@/features/home/WeekSection';
import { WorkoutSection } from '@/features/home/WorkoutSection';
import { ApplySavedMealSheet } from '@/features/nutrition/ApplySavedMealSheet';
import { CustomFoodFormView } from '@/features/nutrition/CustomFoodFormView';
import { CustomFoodsView } from '@/features/nutrition/CustomFoodsView';
import { DiaryView } from '@/features/nutrition/DiaryView';
import { EditDiaryEntrySheet } from '@/features/nutrition/EditDiaryEntrySheet';
import { FoodLookupSections } from '@/features/nutrition/FoodLookupSections';
import { FoodThumb } from '@/features/nutrition/FoodThumb';
import { MEAL_SLOTS, type MealSlot } from '@/features/nutrition/formatting';
import { LogFoodSheet } from '@/features/nutrition/LogFoodSheet';
import {
  type SavedMealItemDraft,
  SavedMealEditorView,
} from '@/features/nutrition/SavedMealEditorView';
import { SavedMealFoodPickerSheet } from '@/features/nutrition/SavedMealFoodPickerSheet';
import { SavedMealItemsSection } from '@/features/nutrition/SavedMealItemsSection';
import { SavedMealsView } from '@/features/nutrition/SavedMealsView';
import { DEFAULT_DICEBEAR_STYLE, type DiceBearStyle } from '@/features/profile/avatar';
import { AvatarSection } from '@/features/profile/AvatarSection';
import { PreferencesSection } from '@/features/profile/PreferencesSection';
import { LOCALE_OPTIONS, TIMEZONE_OPTIONS } from '@/features/profile/preferences';
import { ThemeTiles } from '@/features/profile/ThemeTiles';
import { TargetsFormSheet } from '@/features/observatory/BriefingTargetsSheet';
import { type DaysData, DaysSection } from '@/features/observatory/DaysSection';
import { type PillarsData, PillarsSection } from '@/features/observatory/PillarsSection';
import { ScoreSection } from '@/features/observatory/ScoreSection';
import { useTheme } from '@/features/theme/ThemeProvider';
import { DARK_THEMES, LIGHT_THEMES } from '@/features/theme/tokens';
import { CustomExerciseSheet } from '@/features/workouts/CustomExerciseSheet';
import { MUSCLE_GROUP_OPTIONS } from '@/features/workouts/exercise-options';
import { ExerciseArtwork, type ExerciseArtworkProps } from '@/features/workouts/ExerciseArtwork';
import { ExerciseHistorySection } from '@/features/workouts/ExerciseHistorySection';
import { ExercisePickerSheet } from '@/features/workouts/ExercisePickerSheet';
import { ExerciseTrendSection } from '@/features/workouts/ExerciseTrendSection';
import { type DuplicateLock, HistorySection } from '@/features/workouts/HistorySection';
import {
  REST_EXTENSION_SECONDS,
  REST_SECONDS,
  startLiveWorkout,
} from '@/features/workouts/live-workout';
import { LiveWorkoutView } from '@/features/workouts/LiveWorkoutView';
import { RestTimer } from '@/features/workouts/RestTimer';
import { SessionDetailView } from '@/features/workouts/SessionDetailView';
import {
  hydrateBlocks,
  nextLocalId,
  type TemplateDraft,
  validateTemplate,
} from '@/features/workouts/template-form';
import { TemplateEditorView } from '@/features/workouts/TemplateEditorView';
import { TemplateExerciseBlock } from '@/features/workouts/TemplateExerciseBlock';
import { TemplatesSection } from '@/features/workouts/TemplatesSection';
import {
  type EditableExerciseBlock as WorkoutBlock,
  validateWorkout,
} from '@/features/workouts/workout-form';
import { WorkoutEditorView } from '@/features/workouts/WorkoutEditorView';
import { WorkoutExerciseBlock } from '@/features/workouts/WorkoutExerciseBlock';
import { DayPlanet } from '@/ui/celestial/DayPlanet';
import { ExerciseTrend, type TrendPoint } from '@/ui/celestial/ExerciseTrend';
import type { MacroKey } from '@/ui/celestial/MacroOrbits';
import { MoonPhase, type MoonPhaseProps } from '@/ui/celestial/MoonPhase';
import { SetStars } from '@/ui/celestial/SetStars';
import { Sky } from '@/ui/celestial/Sky';
import { EmptyFigure, type EmptyFigureKind } from '@/ui/figures/EmptyFigure';
import { MealFigure, type MealFigureKind } from '@/ui/figures/MealFigure';
import { MuscleFigure } from '@/ui/figures/MuscleFigure';
import { DockProposal, type DockVariant } from '@/ui/kit/DockProposals';
import { Avatar } from '@/ui/primitives/Avatar';
import { BottomSheet } from '@/ui/primitives/BottomSheet';
import { Button, type ButtonSize, type ButtonVariant } from '@/ui/primitives/Button';
import { ChipGroup } from '@/ui/primitives/ChipGroup';
import { Dialog } from '@/ui/primitives/Dialog';
import { EmptyState } from '@/ui/primitives/EmptyState';
import { FormError } from '@/ui/primitives/FormError';
import { Icon, ICON_PATHS, type IconName } from '@/ui/primitives/Icon';
import { IconButton } from '@/ui/primitives/IconButton';
import { LoadError } from '@/ui/primitives/LoadError';
import { Logo } from '@/ui/primitives/Logo';
import { SelectField } from '@/ui/primitives/SelectField';
import { SegmentedControl, type SegmentOptions } from '@/ui/primitives/SegmentedControl';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { Stepper } from '@/ui/primitives/Stepper';
import { TextField } from '@/ui/primitives/TextField';
import { TextLink } from '@/ui/primitives/TextLink';
import { useToast } from '@/ui/primitives/Toast';
import { ActiveWorkoutPill } from '@/ui/shell/ActiveWorkoutPill';
import { Dock, type DockLayout, type DockProps } from '@/ui/shell/Dock';
import { type QuickLogActions, QuickLogSheet } from '@/ui/shell/QuickLogSheet';
import { Screen } from '@/ui/shell/Screen';
import {
  BREAKPOINTS,
  LAYOUT,
  LINE_WIDTH,
  MIN_TOUCH_TARGET,
  RADIUS,
  SCREEN_MARGIN,
  SPACING,
} from '@/ui/tokens';
import { heroRole, MAX_CAPPED_FONT_SCALE, TYPE_ROLES } from '@/ui/tokens/typography';

const THEMES = [...DARK_THEMES, ...LIGHT_THEMES];

function ThemePicker() {
  const { activeThemeId, firstLight, previewAppearance } = useTheme();
  const { palette, derived } = firstLight;

  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Theme" style={styles.themes}>
      {THEMES.map((theme) => {
        const selected = theme.id === activeThemeId;
        return (
          <Pressable
            key={theme.id}
            testID={`kit-theme-${theme.id}`}
            accessibilityRole="radio"
            accessibilityLabel={`${theme.name}, ${theme.scheme} theme`}
            aria-checked={selected}
            onPress={() =>
              previewAppearance(
                theme.scheme === 'dark'
                  ? { themeMode: 'dark', darkTheme: theme.id as (typeof DARK_THEMES)[number]['id'] }
                  : {
                      themeMode: 'light',
                      lightTheme: theme.id as (typeof LIGHT_THEMES)[number]['id'],
                    },
              )
            }
            style={({ pressed }) => [
              styles.theme,
              {
                backgroundColor: selected ? palette.cta : pressed ? derived.pressed : derived.glass,
                borderColor: selected ? palette.cta : derived.lineStrong,
              },
            ]}
          >
            <Text style={[TYPE_ROLES.caption, { color: selected ? palette.onCta : palette.ink }]}>
              {theme.name}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function SkySwatches() {
  const { palette, derived } = useTheme().firstLight;
  const swatches = [
    ['zenith', 'Zenith', palette.zenith],
    ['sky', 'Sky', palette.sky],
    ['horizon', 'Horizon', palette.horizon],
    ['sheet', 'Sheet', palette.sheet],
    ['line', 'Line', derived.lineStrong],
    ['ink', 'Ink', palette.ink],
    ['ink-secondary', 'Secondary ink', palette.inkSecondary],
  ] as const;

  return (
    <View style={styles.grid}>
      {swatches.map(([id, name, color]) => (
        <View key={id} style={styles.skyCell}>
          <View
            testID={`kit-sky-${id}`}
            style={[styles.skyChip, { backgroundColor: color, borderColor: derived.lineStrong }]}
          />
          <Text style={[TYPE_ROLES.caption, { color: palette.ink }]}>{name}</Text>
        </View>
      ))}
    </View>
  );
}

function SkyScene() {
  const { derived } = useTheme().firstLight;

  return (
    <View style={[styles.skyScene, { borderColor: derived.lineStrong }]}>
      <Sky testID="kit-scene" />
    </View>
  );
}

function SpectrumStars() {
  const { palette, spectrum } = useTheme().firstLight;
  const stars = [
    ['protein', 'Protein', 'Rigel, class B', spectrum.protein],
    ['carbs', 'Carbs', 'Capella, class G', spectrum.carbs],
    ['fat', 'Fat', 'Arcturus, class K', spectrum.fat],
    // Calories are light, so they have no color of their own.
    ['calories', 'Calories', 'Full light', palette.ink],
    ['effort', 'Workout', 'Hydrogen alpha', spectrum.effort],
    ['recovery', 'Recovery', 'Oxygen III', spectrum.recovery],
  ] as const;

  return (
    <View style={styles.grid}>
      {stars.map(([id, name, reference, color]) => (
        <View key={id} style={styles.starCell}>
          <View style={styles.star}>
            <View style={[styles.starGlow, { backgroundColor: color }]} />
            <View testID={`kit-star-${id}`} style={[styles.starCore, { backgroundColor: color }]} />
          </View>
          <Text style={[TYPE_ROLES.label, { color: palette.ink }]}>{name}</Text>
          <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>{reference}</Text>
        </View>
      ))}
    </View>
  );
}

const TYPE_SAMPLES: Record<keyof typeof TYPE_ROLES, string> = {
  hero: '1,020',
  display: 'Friday, 25 December',
  title: 'Push day',
  heading: 'Next in your rotation',
  value: '72.5 kg × 8',
  body: 'Bench press, incline press, cable fly.',
  label: 'Start workout',
  caption: 'Last session 3 days ago',
  micro: 'Today · kcal',
};

function TypeRoles() {
  const { palette } = useTheme().firstLight;
  const { width } = useWindowDimensions();

  return (
    <View style={styles.roles}>
      {(Object.keys(TYPE_SAMPLES) as (keyof typeof TYPE_ROLES)[]).map((name) => {
        const role = name === 'hero' ? heroRole(width) : TYPE_ROLES[name];
        return (
          <View key={name}>
            <Text style={[TYPE_ROLES.micro, { color: palette.inkSecondary }]}>
              {`${name} · ${role.fontSize}/${role.lineHeight}`}
            </Text>
            <Text
              testID={`kit-type-${name}`}
              maxFontSizeMultiplier={name === 'hero' ? MAX_CAPPED_FONT_SCALE : undefined}
              style={[role, { color: palette.ink }]}
            >
              {TYPE_SAMPLES[name]}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

function Icons() {
  const { palette } = useTheme().firstLight;

  return (
    <View style={styles.grid}>
      {(Object.keys(ICON_PATHS) as IconName[]).map((name) => (
        <View key={name} testID={`kit-icon-${name}`} style={styles.iconCell}>
          <Icon name={name} />
          <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>{name}</Text>
        </View>
      ))}
    </View>
  );
}

const FIGURE_SIZES = [32, 48, 80] as const;

function FigureGrid<T extends string>({
  items,
  testIDPrefix,
  renderFigure,
}: {
  items: readonly { key: T; label: string }[];
  testIDPrefix: string;
  renderFigure: (key: T, size: number) => ReactNode;
}) {
  const { palette } = useTheme().firstLight;

  return (
    <View style={styles.roles}>
      {FIGURE_SIZES.map((size) => (
        <View key={size} style={styles.block}>
          <Text style={[TYPE_ROLES.micro, { color: palette.inkSecondary }]}>{`${size}px`}</Text>
          <View style={styles.grid}>
            {items.map(({ key, label }) => (
              <View
                key={`${key}-${size}`}
                testID={`${testIDPrefix}-${key}-${size}`}
                style={styles.figureCell}
              >
                {renderFigure(key, size)}
                <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>{label}</Text>
              </View>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

const MEAL_FIGURE_ITEMS: readonly { key: MealFigureKind; label: string }[] = [
  { key: 'breakfast', label: 'Breakfast' },
  { key: 'lunch', label: 'Lunch' },
  { key: 'dinner', label: 'Dinner' },
  { key: 'snacks', label: 'Snacks' },
];

function MealFigures() {
  return (
    <FigureGrid
      items={MEAL_FIGURE_ITEMS}
      testIDPrefix="kit-meal-figure"
      renderFigure={(meal, size) => <MealFigure meal={meal} size={size} />}
    />
  );
}

const MUSCLE_FIGURE_ITEMS = MUSCLE_GROUP_OPTIONS.map(({ value, label }) => ({
  key: value,
  label,
}));

function MuscleFigures() {
  return (
    <FigureGrid
      items={MUSCLE_FIGURE_ITEMS}
      testIDPrefix="kit-muscle-figure"
      renderFigure={(group, size) => <MuscleFigure group={group} size={size} />}
    />
  );
}

const EMPTY_FIGURE_ITEMS: readonly { key: EmptyFigureKind; label: string }[] = [
  { key: 'horizon', label: 'Horizon Ring' },
  { key: 'logbook', label: 'Open Logbook' },
  { key: 'workouts', label: 'No workouts' },
  { key: 'foods', label: 'No foods' },
  { key: 'meals', label: 'No meals' },
];

function EmptyFigures() {
  const { palette } = useTheme().firstLight;

  return (
    <View style={styles.roles}>
      <View style={styles.grid}>
        {EMPTY_FIGURE_ITEMS.map(({ key, label }) => (
          <View key={key} testID={`kit-empty-figure-${key}`} style={styles.emptyFigureCell}>
            <EmptyFigure kind={key} size={140} />
            <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>{label}</Text>
          </View>
        ))}
        <View style={styles.emptyFigureCell}>
          <FoodThumb testID="kit-food-thumb-empty" uri={null} />
          <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>
            FoodThumb (no photo)
          </Text>
        </View>
      </View>
    </View>
  );
}

const BUTTON_VARIANTS: readonly [ButtonVariant, string][] = [
  ['primary', 'Start workout'],
  ['secondary', 'Add food'],
  ['ghost', 'Skip'],
  ['danger', 'Delete'],
];

const BUTTON_SIZES: readonly [ButtonSize, string][] = [
  ['sm', 'Small'],
  ['md', 'Medium'],
  ['lg', 'Large'],
];

const noop = () => {};

function Buttons() {
  return (
    <View style={styles.roles}>
      <View style={styles.buttons}>
        {BUTTON_VARIANTS.map(([variant, label]) => (
          <Button
            key={variant}
            testID={`kit-button-${variant}`}
            variant={variant}
            label={label}
            onPress={noop}
          />
        ))}
      </View>
      <View style={styles.buttons}>
        {BUTTON_SIZES.map(([size, label]) => (
          <Button key={size} testID={`kit-button-${size}`} size={size} label={label} onPress={noop} />
        ))}
      </View>
      <View style={styles.buttons}>
        <Button testID="kit-button-disabled" label="Disabled" disabled onPress={noop} />
        <Button testID="kit-button-loading" label="Saving" loading onPress={noop} />
      </View>
    </View>
  );
}

function IconButtons() {
  return (
    <View style={styles.buttons}>
      <IconButton testID="kit-icon-button" icon="plus" label="Add to dinner" onPress={noop} />
      <IconButton
        testID="kit-icon-button-disabled"
        icon="next"
        label="Next week"
        disabled
        onPress={noop}
      />
    </View>
  );
}

function TextFields() {
  const [name, setName] = useState('');
  const [search, setSearch] = useState('Bench press');
  const [email, setEmail] = useState('name@');
  const [password, setPassword] = useState('moonlight');

  return (
    <View style={styles.roles}>
      <TextField
        testID="kit-field-hint"
        label="Name"
        placeholder="Your name"
        helperText="Shown on your profile."
        value={name}
        onChangeText={setName}
      />
      <TextField
        testID="kit-field-clearable"
        label="Exercise"
        clearable
        value={search}
        onChangeText={setSearch}
      />
      <TextField
        testID="kit-field-error"
        label="Email"
        keyboardType="email-address"
        error="Enter a full email address."
        value={email}
        onChangeText={setEmail}
      />
      <TextField
        testID="kit-field-disabled"
        label="Account ID"
        editable={false}
        value="EL-2048"
        onChangeText={noop}
      />
      <TextField
        testID="kit-field-secure"
        label="Password"
        secureTextEntry
        value={password}
        onChangeText={setPassword}
      />
    </View>
  );
}

function Steppers() {
  const [weight, setWeight] = useState(72.5);
  const [grams, setGrams] = useState(100);

  return (
    <View style={styles.roles}>
      <Stepper
        testID="kit-stepper-weight"
        label="Weight"
        unit="kg"
        step={2.5}
        value={weight}
        onChange={setWeight}
      />
      <Stepper
        testID="kit-stepper-grams"
        label="Grams"
        unit="g"
        step={10}
        min={10}
        value={grams}
        onChange={setGrams}
      />
      <Stepper testID="kit-stepper-disabled" label="Reps" disabled value={8} onChange={noop} />
    </View>
  );
}

const MEALS = ['Breakfast', 'Lunch', 'Dinner', 'Snacks'].map((meal) => ({
  value: meal,
  label: meal,
}));

function Chips() {
  const [meal, setMeal] = useState('Dinner');

  return (
    <View style={styles.roles}>
      <ChipGroup testID="kit-chips" label="Meal" options={MEALS} value={meal} onChange={setMeal} />
      <ChipGroup
        testID="kit-chips-disabled"
        label="Meal, disabled"
        disabled
        options={MEALS}
        value="Lunch"
        onChange={noop}
      />
    </View>
  );
}

function SelectFields() {
  const [locale, setLocale] = useState('it-IT');
  const [timezone, setTimezone] = useState('Europe/Rome');

  return (
    <View style={styles.roles}>
      <SelectField
        testID="kit-select-locale"
        label="Locale"
        value={locale}
        options={LOCALE_OPTIONS}
        onChange={setLocale}
        helperText="Country and language preference."
        searchable
      />
      <SelectField
        testID="kit-select-timezone"
        label="Timezone"
        value={timezone}
        options={TIMEZONE_OPTIONS}
        onChange={setTimezone}
        error="Choose a timezone."
        searchable
      />
      <SelectField
        testID="kit-select-disabled"
        label="Locale, disabled"
        value="en"
        options={LOCALE_OPTIONS}
        onChange={noop}
        disabled
      />
    </View>
  );
}

const RANGES: SegmentOptions = [
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: 'year', label: 'Year', disabled: true },
];

function Segments() {
  const [range, setRange] = useState('week');

  return (
    <View style={styles.roles}>
      <SegmentedControl
        testID="kit-segments"
        label="Range"
        options={RANGES}
        value={range}
        onChange={setRange}
      />
      <SegmentedControl
        testID="kit-segments-disabled"
        label="Range, disabled"
        disabled
        options={RANGES}
        value="month"
        onChange={noop}
      />
    </View>
  );
}

function Dialogs() {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <View style={styles.buttons}>
      <Button
        testID="kit-dialog-open"
        variant="secondary"
        label="Open dialog"
        onPress={() => setOpen(true)}
      />
      <Dialog
        testID="kit-dialog"
        visible={open}
        title="Discard this workout?"
        message="The sets you entered have not been saved."
        cancelLabel="Keep going"
        confirmLabel="Discard"
        onCancel={close}
        onConfirm={close}
      />
    </View>
  );
}

const SHEET_ROWS = Array.from({ length: 24 }, (_, index) => `Food ${index + 1}`);

function Sheets() {
  const { palette } = useTheme().firstLight;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  return (
    <View style={styles.buttons}>
      <Button
        testID="kit-sheet-open"
        variant="secondary"
        label="Open sheet"
        onPress={() => setOpen(true)}
      />
      <BottomSheet testID="kit-sheet" visible={open} label="Quick log" onClose={() => setOpen(false)}>
        <TextField
          testID="kit-sheet-field"
          label="Search foods"
          clearable
          value={query}
          onChangeText={setQuery}
        />
        {SHEET_ROWS.map((row) => (
          <Text key={row} style={[TYPE_ROLES.body, { color: palette.ink }]}>
            {row}
          </Text>
        ))}
      </BottomSheet>
    </View>
  );
}

function Toasts() {
  const showToast = useToast();

  return (
    <View style={styles.buttons}>
      <Button
        testID="kit-toast-plain"
        variant="secondary"
        label="Show toast"
        onPress={() => showToast({ message: 'Workout saved' })}
      />
      <Button
        testID="kit-toast-undo"
        variant="secondary"
        label="Show toast with Undo"
        onPress={() =>
          showToast({
            message: 'Greek yogurt added to breakfast',
            action: {
              label: 'Undo',
              onPress: () => showToast({ message: 'Greek yogurt removed' }),
            },
          })
        }
      />
    </View>
  );
}

function Skeletons() {
  return (
    <SkeletonGroup testID="kit-skeleton" label="Loading" style={styles.skeleton}>
      <Skeleton width={64} height={64} />
      <View style={styles.skeletonLines}>
        <Skeleton width="70%" height={18} radius="pill" />
        <Skeleton width="45%" height={14} radius="pill" />
      </View>
    </SkeletonGroup>
  );
}

function LoadErrors() {
  const [failed, setFailed] = useState(true);

  return (
    <View style={styles.roles}>
      <LoadError
        testID="kit-load-error"
        message={failed ? 'Unable to load your meals. Check your connection.' : null}
        onRetry={() => setFailed(false)}
      />
      {failed ? null : (
        <Button
          testID="kit-load-error-again"
          variant="secondary"
          label="Fail again"
          onPress={() => setFailed(true)}
        />
      )}
    </View>
  );
}

function FormErrors() {
  const [failed, setFailed] = useState(true);

  return (
    <View style={styles.roles}>
      <FormError
        testID="kit-form-error"
        message={failed ? 'Unable to sign in. Check your connection and try again.' : null}
        onDismiss={() => setFailed(false)}
      />
      {failed ? null : (
        <Button
          testID="kit-form-error-again"
          variant="secondary"
          label="Fail the form"
          onPress={() => setFailed(true)}
        />
      )}
    </View>
  );
}

function TextLinks() {
  return (
    <View style={styles.buttons}>
      <TextLink testID="kit-text-link" label="Forgot password?" onPress={noop} />
      <TextLink label="Create an account" onPress={noop} />
    </View>
  );
}

// Inline pictures, so the kit asks the network for nothing: a small gradient and a broken file.
const AVATARS = [
  { id: 'image', name: 'Ada Lovelace', uri: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAgElEQVR4nAXBIQEAIAxFwcVZiEVALAASSQDEInz9FIIASAJyZx5EkMEIVqDgBC8wb0QjG6OxGmqcxmuYd6KTndFZHXVO53XMJzHJyZisiSZn8ibmRRRZjGIVKk7xCnMRIsUQS0gc8YT5Jja5GZu10eZs3sb8Epe8jMu66HIu7/IBVQZeAc9CfcUAAAAASUVORK5CYII=' },
  { id: 'none', name: 'Grace Hopper', uri: null },
  { id: 'failed', name: 'Alan Turing', uri: 'data:image/png;base64,AAAA' },
  { id: 'unnamed', name: '', uri: null },
];

function Avatars() {
  return (
    <View style={styles.buttons}>
      {AVATARS.map(({ id, ...avatar }) => (
        <Avatar key={id} testID={`kit-avatar-${id}`} {...avatar} />
      ))}
    </View>
  );
}

const PLANET_TARGETS = [
  { value: '2000', label: 'Target 2,000' },
  { value: 'none', label: 'No target' },
];

function Planet() {
  const [calories, setCalories] = useState(1200);
  const [target, setTarget] = useState('2000');

  return (
    <View style={styles.roles}>
      <DayPlanet
        testID="kit-planet"
        calories={calories}
        target={target === 'none' ? null : Number(target)}
      />
      <Stepper
        testID="kit-planet-calories"
        label="Calories"
        unit="kcal"
        step={100}
        max={4000}
        value={calories}
        onChange={setCalories}
      />
      <ChipGroup
        testID="kit-planet-target"
        label="Calorie target"
        options={PLANET_TARGETS}
        value={target}
        onChange={setTarget}
      />
    </View>
  );
}

/** Sample days: calories and grams of protein, carbs, and fat. */
const MACRO_DAYS = {
  part: { label: 'Part way', calories: 1360, grams: [92, 140, 48] },
  over: { label: 'Over target', calories: 2480, grams: [178, 262, 84] },
  empty: { label: 'Nothing yet', calories: 0, grams: [0, 0, 0] },
  none: { label: 'No targets', calories: 1360, grams: [92, 140, 48] },
};
const MACRO_TARGETS = { protein: 150, carbs: 220, fat: 70 };
const MACRO_NAMES = [
  ['protein', 'Protein'],
  ['carbs', 'Carbs'],
  ['fat', 'Fat'],
] as const;

function Macros() {
  const { palette } = useTheme().firstLight;
  const { width } = useWindowDimensions();
  const [day, setDay] = useState<keyof typeof MACRO_DAYS>('part');
  const [selected, setSelected] = useState<MacroKey | null>(null);
  const { calories, grams } = MACRO_DAYS[day];
  const target = (key: MacroKey) => (day === 'none' ? null : MACRO_TARGETS[key]);
  const [protein, carbs, fat] = MACRO_NAMES.map(([key], index) => ({
    value: grams[index],
    target: target(key),
  }));
  const index = MACRO_NAMES.findIndex(([key]) => key === selected);

  return (
    <View style={styles.roles}>
      <DayPlanet
        testID="kit-macros"
        calories={calories}
        target={day === 'none' ? null : 2000}
        macros={{ values: { protein, carbs, fat }, selected, onSelect: setSelected }}
      />
      <View>
        <Text
          testID="kit-macros-number"
          maxFontSizeMultiplier={MAX_CAPPED_FONT_SCALE}
          style={[heroRole(width), { color: palette.ink }]}
        >
          {(index < 0 ? calories : grams[index]).toLocaleString('en-US')}
        </Text>
        <Text style={[TYPE_ROLES.body, { color: palette.inkSecondary }]}>
          {index < 0 ? 'kcal eaten' : `g ${MACRO_NAMES[index][1].toLowerCase()} eaten`}
        </Text>
      </View>
      <View style={styles.buttons}>
        {MACRO_NAMES.map(([key, name], i) => (
          <Button
            key={key}
            testID={`kit-macros-${key}`}
            variant={selected === key ? 'primary' : 'secondary'}
            label={`${name} ${grams[i]}${day === 'none' ? '' : ` / ${MACRO_TARGETS[key]}`} g`}
            onPress={() => setSelected(selected === key ? null : key)}
          />
        ))}
      </View>
      <ChipGroup
        testID="kit-macros-day"
        label="Sample day"
        options={Object.entries(MACRO_DAYS).map(([value, { label }]) => ({ value, label }))}
        value={day}
        onChange={(next) => setDay(next as keyof typeof MACRO_DAYS)}
      />
    </View>
  );
}

/** Two strength exercises and a cardio one, whose sets have no weight or repetitions. */
const WORKOUT: readonly (readonly { weight?: number; reps?: number }[])[] = [
  [
    { weight: 60, reps: 10 },
    { weight: 70, reps: 8 },
    { weight: 75, reps: 8 },
    { weight: 75, reps: 6 },
  ],
  [
    { weight: 24, reps: 12 },
    { weight: 24, reps: 12 },
    { weight: 24, reps: 10 },
  ],
  [{}, {}, {}],
];
/** Every set in workout order: the first one that is not done is the current one. */
const WORKOUT_ORDER = WORKOUT.flatMap((sets, group) => sets.map((_, set) => ({ group, set })));
const WORKOUT_SIZE = WORKOUT_ORDER.length;

function Stars() {
  const { palette } = useTheme().firstLight;
  const [done, setDone] = useState(2);
  // Sets are completed in that order, so the first `done` of them are done.
  const groups = WORKOUT.map((sets, group) => {
    const before = WORKOUT.slice(0, group).flat().length;
    return sets.map((entry, set) => ({ ...entry, done: before + set < done }));
  });
  const current = WORKOUT_ORDER[done] ?? null;

  return (
    <View style={styles.roles}>
      <SetStars testID="kit-set-stars" groups={groups} current={current} />
      <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>
        {`${done} of ${WORKOUT_SIZE} sets done. The last exercise is cardio.`}
      </Text>
      <View style={styles.buttons}>
        <Button
          testID="kit-set-stars-complete"
          label="Complete set"
          disabled={done === WORKOUT_SIZE}
          onPress={() => setDone(done + 1)}
        />
        <Button
          testID="kit-set-stars-undo"
          variant="secondary"
          label="Undo set"
          disabled={done === 0}
          onPress={() => setDone(done - 1)}
        />
      </View>
    </View>
  );
}

const bench = (
  id: string,
  date: string,
  value: number,
  reps: number,
  record?: boolean,
): TrendPoint => ({
  id,
  date,
  value,
  text: String(value),
  unit: 'kg',
  detail: `${reps} reps`,
  record,
});
/** Best set of eight sample sessions; the records are the stars. */
const BENCH: readonly TrendPoint[] = [
  bench('1', '6 Nov', 70, 8),
  bench('2', '13 Nov', 72.5, 6, true),
  bench('3', '20 Nov', 72.5, 5),
  bench('4', '27 Nov', 75, 6, true),
  bench('5', '4 Dec', 72.5, 8),
  bench('6', '11 Dec', 77.5, 5, true),
  bench('7', '18 Dec', 77.5, 4),
  bench('8', '25 Dec', 80, 6, true),
];
/** Durations in seconds: the text is the clock reading and there is no unit. */
const PLANK: readonly TrendPoint[] = [
  { id: 'p1', date: '11 Dec', value: 1440, text: '24:00', unit: '' },
  { id: 'p2', date: '18 Dec', value: 1470, text: '24:30', unit: '' },
  { id: 'p3', date: '25 Dec', value: 1500, text: '25:00', unit: '', record: true },
];
const BENCH_CHART = { name: 'Bench press, best set per session', margin: 2 };
const TREND_SAMPLES = {
  many: { ...BENCH_CHART, label: 'Eight sessions', points: BENCH },
  one: { ...BENCH_CHART, label: 'One session', points: BENCH.slice(-1) },
  time: { name: 'Plank, best set per session', margin: 60, label: 'Durations', points: PLANK },
  none: { ...BENCH_CHART, label: 'No sessions', points: [] },
};

function Trend() {
  const [sample, setSample] = useState<keyof typeof TREND_SAMPLES>('many');

  return (
    // The app has a gesture root already; this one lets the kit render on its own, as in tests.
    <GestureHandlerRootView style={styles.roles}>
      <ExerciseTrend
        testID="kit-trend"
        label={TREND_SAMPLES[sample].name}
        margin={TREND_SAMPLES[sample].margin}
        points={TREND_SAMPLES[sample].points}
      />
      <ChipGroup
        testID="kit-trend-sample"
        label="Sample history"
        options={Object.entries(TREND_SAMPLES).map(([value, { label }]) => ({ value, label }))}
        value={sample}
        onChange={(next) => setSample(next as keyof typeof TREND_SAMPLES)}
      />
      <ExerciseTrendSection
        exerciseId="barbell-bench-press"
        name="Barbell bench press"
        modality="strength"
        unitSystem="metric"
        heading="Trend"
        testID="kit-trend-section"
        loadHistory={loadKitTrend}
      />
    </GestureHandlerRootView>
  );
}

const MOONS: readonly (MoonPhaseProps & { name: string })[] = [
  { name: '0', score: 0 },
  { name: '25', score: 25 },
  { name: '50', score: 50 },
  { name: '75', score: 75 },
  { name: '100', score: 100 },
  { name: 'Today', score: 62, day: 'today' },
  { name: 'No score', score: null },
  { name: 'Future', score: null, day: 'future' },
];

function Moons() {
  const { palette } = useTheme().firstLight;

  return (
    <View style={styles.grid}>
      {MOONS.map(({ name, ...moon }) => (
        <View key={name} style={styles.moonCell}>
          <MoonPhase testID={`kit-moon-${name}`} {...moon} />
          <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>{name}</Text>
        </View>
      ))}
    </View>
  );
}

function Crescent() {
  return <MoonPhase testID="kit-crescent" score={14} size={200} decorative />;
}

function AuthScreenSample() {
  const { derived } = useTheme().firstLight;

  return (
    // A fixed height, as for the screen sample.
    <View style={[styles.authSample, { borderColor: derived.lineStrong }]}>
      <AuthScreen
        testID="kit-auth"
        title="Sign in"
        sentence="Access your Elumia account."
        art={<Crescent />}
      >
        <Button label="Sign in" size="lg" onPress={noop} />
      </AuthScreen>
    </View>
  );
}

function Empty() {
  return (
    <EmptyState
      testID="kit-empty"
      title="Nothing logged for dinner"
      description="Add a food, or repeat yesterday's dinner."
      action={{ label: 'Log dinner', onPress: noop }}
    />
  );
}

function Logos() {
  return (
    <View style={styles.roles}>
      <Logo testID="kit-logo" />
      <Logo testID="kit-logo-mark" showWordmark={false} />
    </View>
  );
}

const DOCK_ROUTES = ['home', 'workouts', 'nutrition', 'profile'];
const DOCK_TITLES = ['Home', 'Workouts', 'Nutrition', 'Profile'];
const DOCK_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

/** Props for a dock with its own active section and no navigator behind it. */
function useKitDockProps(prefix: string) {
  const [index, setIndex] = useState(0);
  const showToast = useToast();

  // Both layouts share the section, with their own testIDs.
  return (layout: DockLayout) =>
    ({
      layout,
      state: { index, routes: DOCK_ROUTES.map((name) => ({ key: name, name })) },
      descriptors: Object.fromEntries(
        DOCK_ROUTES.map((name, i) => [
          name,
          {
            options: {
              title: DOCK_TITLES[i],
              tabBarButtonTestID: `${prefix}-${layout}-tab-${name}`,
            },
          },
        ]),
      ),
      emitter: { emit: () => ({ defaultPrevented: false }) },
      navigateToTab: (key: string) => setIndex(DOCK_ROUTES.indexOf(key)),
      insets: DOCK_INSETS,
      onQuickLog: () => showToast({ message: 'Quick log pressed' }),
    }) as unknown as DockProps;
}

const DOCK_PROPOSALS: readonly { variant: DockVariant; title: string }[] = [
  { variant: 'a', title: 'A: a filled shape behind the active section' },
  { variant: 'b', title: 'B: icons only, with the label on the active section' },
  { variant: 'c', title: 'C: a full-width bar on the screen edge' },
];

function DockProposalSample({ variant, title }: (typeof DOCK_PROPOSALS)[number]) {
  const { palette } = useTheme().firstLight;
  const dockProps = useKitDockProps(`kit-${variant}`);

  return (
    <View style={styles.block}>
      <Text style={[TYPE_ROLES.label, { color: palette.ink }]}>{title}</Text>
      <DockProposal variant={variant} {...dockProps('bottom')} />
      <View style={styles.leftDockSample}>
        <DockProposal variant={variant} {...dockProps('left')} />
      </View>
    </View>
  );
}

function Docks() {
  const { palette } = useTheme().firstLight;
  const dockProps = useKitDockProps('kit');

  return (
    <View style={styles.roles}>
      <Text style={[TYPE_ROLES.label, { color: palette.ink }]}>Current dock</Text>
      <Dock {...dockProps('bottom')} />
      <Dock {...dockProps('left')} />
      {DOCK_PROPOSALS.map((proposal) => (
        <DockProposalSample key={proposal.variant} {...proposal} />
      ))}
    </View>
  );
}

// No network: yesterday has a breakfast and a lunch, so dinner and snacks show no copy action.
const KIT_QUICK_LOG: QuickLogActions = {
  load: async (today) => ({
    unauthorized: false,
    yesterday: {
      ...makeKitAppliedDay(today, 'breakfast'),
      slots: (['breakfast', 'lunch'] as const).flatMap((slot) =>
        makeKitAppliedDay(today, slot).slots.filter((item) => item.meal_slot === slot),
      ),
    },
    savedMeals: [KIT_SAVED_MEAL],
  }),
  copy: async (entries) => ({ status: 'success', entryIds: entries.map((entry) => entry.id) }),
  apply: async (meal) => ({ status: 'success', entryIds: [meal.id] }),
  undo: async (entryIds) => ({ status: 'success', entryIds: [...entryIds] }),
  // The kit starts no workout.
  startWorkout: () => {},
};

function QuickLog() {
  const [open, setOpen] = useState(false);
  const showToast = useToast();

  return (
    <View style={styles.buttons}>
      <Button
        testID="kit-quick-log-open"
        variant="secondary"
        label="Open quick log"
        onPress={() => setOpen(true)}
      />
      <QuickLogSheet
        testID="kit-quick-log"
        visible={open}
        onClose={() => setOpen(false)}
        timeZone={undefined}
        actions={KIT_QUICK_LOG}
        // The kit stays where it is and says what would open.
        onNavigate={(href) => showToast({ message: `Opens ${String(href)}` })}
      />
    </View>
  );
}

const PILLS = [
  { id: 'rest', name: 'Push day', setsDone: 5, restRemaining: 45, elapsed: 1260 },
  { id: 'elapsed', name: 'Pull day', setsDone: 7, restRemaining: 0, elapsed: 2585 },
  {
    id: 'long',
    name: 'Upper body hypertrophy with arm accessories',
    setsDone: 0,
    restRemaining: 0,
    elapsed: 3725,
  },
];

function Pills() {
  const showToast = useToast();

  return (
    <View style={styles.roles}>
      {PILLS.map(({ id, ...pill }) => (
        <ActiveWorkoutPill
          key={id}
          testID={`kit-pill-${id}`}
          {...pill}
          setsTotal={12}
          restTotal={90}
          onPress={() => showToast({ message: 'Opens the workout' })}
        />
      ))}
    </View>
  );
}

function ScreenSample() {
  const { palette, derived } = useTheme().firstLight;
  const line = (text: string) => (
    <Text style={[TYPE_ROLES.body, { color: palette.ink }]}>{text}</Text>
  );

  return (
    // A fixed height: the screen scrolls inside it, not against the kit page.
    <View style={[styles.screenSample, { borderColor: derived.lineStrong }]}>
      <Screen testID="kit-layout" side={line('Side content')}>
        {line('Main content')}
      </Screen>
    </View>
  );
}

const DAY_SUMMARY: NutritionDailySummaryResponse = {
  date: '2026-12-25',
  timezone: 'Europe/Rome',
  entry_count: 7,
  targets_configured: true,
  consumed: { calories_kcal: 1360, protein_g: 92, carbs_g: 140, fat_g: 48 },
  targets: {
    calories_kcal: 2000,
    protein_g: 150,
    carbs_g: 220,
    fat_g: 70,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
};
const DAY_ERROR = 'Unable to load daily nutrition. Check your connection and try again.';
const DAY_STATES = {
  targets: { label: 'With targets', data: DAY_SUMMARY, loading: false, error: null },
  none: {
    label: 'No targets',
    data: { ...DAY_SUMMARY, targets_configured: false, targets: null },
    loading: false,
    error: null,
  },
  loading: { label: 'Loading', data: null, loading: true, error: null },
  failed: { label: 'Failed', data: null, loading: false, error: DAY_ERROR },
  stale: { label: 'Failed with data', data: DAY_SUMMARY, loading: false, error: DAY_ERROR },
};

function Day() {
  const showToast = useToast();
  const [sample, setSample] = useState<keyof typeof DAY_STATES>('targets');
  const { data, loading, error } = DAY_STATES[sample];

  return (
    <View style={styles.roles}>
      <DaySection
        data={data}
        loading={loading}
        error={error}
        retry={() => setSample('targets')}
        onSetTargets={() => showToast({ message: 'Opens the targets screen' })}
      />
      <ChipGroup
        testID="kit-day-state"
        label="Day state"
        options={Object.entries(DAY_STATES).map(([value, { label }]) => ({ value, label }))}
        value={sample}
        onChange={(next) => setSample(next as keyof typeof DAY_STATES)}
      />
    </View>
  );
}

const MEALS_SAMPLE: MealsDay = {
  today_date: '2026-12-25',
  consumed: { calories_kcal: 1360 },
  slots: [
    {
      meal_slot: 'breakfast',
      entries: [{ food_name: 'Greek yogurt' }, { food_name: 'Oats' }, { food_name: 'Banana' }],
      subtotal: { calories_kcal: 420 },
    },
    {
      meal_slot: 'lunch',
      entries: [
        { food_name: 'Chicken breast, grilled' },
        { food_name: 'Wholegrain basmati rice with vegetables and extra virgin olive oil' },
      ],
      subtotal: { calories_kcal: 790 },
    },
    { meal_slot: 'dinner', entries: [], subtotal: { calories_kcal: 0 } },
    { meal_slot: 'snacks', entries: [{ food_name: 'Whey' }], subtotal: { calories_kcal: 150 } },
  ],
};
const MEALS_ERROR = 'Unable to load your meals. Check your connection and try again.';
const MEALS_STATES = {
  logged: { label: 'Logged', data: MEALS_SAMPLE, loading: false, error: null },
  empty: {
    label: 'Empty day',
    data: { ...MEALS_SAMPLE, consumed: { calories_kcal: 0 }, slots: [] },
    loading: false,
    error: null,
  },
  loading: { label: 'Loading', data: null, loading: true, error: null },
  failed: { label: 'Failed', data: null, loading: false, error: MEALS_ERROR },
  stale: { label: 'Failed with data', data: MEALS_SAMPLE, loading: false, error: MEALS_ERROR },
};

function Meals() {
  const showToast = useToast();
  const [sample, setSample] = useState<keyof typeof MEALS_STATES>('logged');
  const { data, loading, error } = MEALS_STATES[sample];

  return (
    <View style={styles.roles}>
      <MealsSection
        data={data}
        loading={loading}
        error={error}
        retry={() => setSample('logged')}
        onOpenMeal={(meal) => showToast({ message: `Opens ${meal}` })}
        onLogFood={(meal) => showToast({ message: `Opens food search for ${meal}` })}
        onOpenDiary={() => showToast({ message: 'Opens the diary' })}
      />
      <ChipGroup
        testID="kit-meals-state"
        label="Meals state"
        options={Object.entries(MEALS_STATES).map(([value, { label }]) => ({ value, label }))}
        value={sample}
        onChange={(next) => setSample(next as keyof typeof MEALS_STATES)}
      />
    </View>
  );
}

const exercise = (name: string, set_count: number) => ({
  equipment: 'barbell' as const,
  exercise_id: name,
  exercise_name: name,
  exercise_slug: null,
  modality: 'strength' as const,
  muscle_group: 'chest' as const,
  set_count,
});
const TEMPLATE: WorkoutTemplateSummaryResponse = {
  id: 'push',
  name: 'Push day',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  last_used_at: '2026-12-22T18:00:00Z',
  set_count: 10,
  exercises: [exercise('Bench press', 4), exercise('Incline press', 3), exercise('Cable fly', 3)],
};
const SESSION: LastSessionSummary = {
  id: 'today',
  title: 'Push day',
  performed_at: '2026-12-25T08:00:00Z',
  duration_seconds: 3600,
  exercise_count: 3,
  modalities: ['strength'],
  set_count: 10,
  total_volume_kg: 4200,
  total_distance_km: 0,
  pr_count: 2,
};
const WORKOUT_ERROR = 'Unable to load your templates. Check your connection and try again.';
const WORKOUT_READY = {
  templates: [TEMPLATE],
  summary: { last_session: null },
  loading: false,
  error: null,
};
const WORKOUT_STATES = {
  next: { label: 'Next', ...WORKOUT_READY },
  done: { label: 'Done today', ...WORKOUT_READY, summary: { last_session: SESSION } },
  none: { label: 'No template', ...WORKOUT_READY, templates: [] },
  loading: { label: 'Loading', templates: null, summary: null, loading: true, error: null },
  failed: {
    label: 'Failed',
    templates: null,
    summary: null,
    loading: false,
    error: WORKOUT_ERROR,
  },
  stale: { label: 'Failed with data', ...WORKOUT_READY, error: WORKOUT_ERROR },
};
const WORKOUT_NOW = new Date('2026-12-25T12:00:00Z');

function HomeWorkout() {
  const showToast = useToast();
  const [sample, setSample] = useState<keyof typeof WORKOUT_STATES>('next');
  const { templates, summary, loading, error } = WORKOUT_STATES[sample];

  return (
    <View style={styles.roles}>
      <WorkoutSection
        templates={templates}
        summary={summary}
        loading={loading}
        error={error}
        retry={() => setSample('next')}
        now={WORKOUT_NOW}
        timeZone="Europe/Rome"
        unitSystem="metric"
        onStart={() => showToast({ message: 'Opens the workout start' })}
        onOpenSession={() => showToast({ message: 'Opens the session' })}
        onLogWorkout={() => showToast({ message: 'Opens a new workout' })}
      />
      <ChipGroup
        testID="kit-workout-state"
        label="Workout state"
        options={Object.entries(WORKOUT_STATES).map(([value, { label }]) => ({ value, label }))}
        value={sample}
        onChange={(next) => setSample(next as keyof typeof WORKOUT_STATES)}
      />
    </View>
  );
}

/** Monday 21 to Sunday 27 December 2026, seen on Friday. */
const WEEK_DAYS: WeekBriefing['days'] = [
  { date: '2026-12-21', score: 78, workouts: ['Legs'], kcal: 2190, sleep: 440 },
  { date: '2026-12-22', score: 92, workouts: [], kcal: 2240, sleep: 485 },
  { date: '2026-12-23', score: null, workouts: [], kcal: null, sleep: null },
  { date: '2026-12-24', score: 88, workouts: ['Push day'], kcal: 2170, sleep: null },
  { date: '2026-12-25', score: 64, workouts: [], kcal: 1360, sleep: 370 },
  { date: '2026-12-26', score: null, workouts: [], kcal: null, sleep: null },
  { date: '2026-12-27', score: null, workouts: [], kcal: null, sleep: null },
].map(({ date, score, workouts, kcal, sleep }) => ({
  date,
  status: date < '2026-12-25' ? 'completed' : date > '2026-12-25' ? 'future' : 'in_progress',
  alignment_score: score,
  workouts: workouts.map((title) => ({ title })),
  nutrition: { entry_count: kcal === null ? 0 : 1, consumed: { calories_kcal: kcal ?? 0 } },
  recovery: { sleep_minutes: sleep },
}));
const WEEK_BRIEFING: WeekBriefing = {
  alignment_score: 81,
  delta_vs_previous_week: 6,
  days: WEEK_DAYS,
};
const WEEK_SUMMARY: WeekSummary = {
  sessions_count: 3,
  total_volume_kg: 12400,
  total_distance_km: 5,
  weekly_streak_weeks: 6,
  pr_count_this_week: 2,
  last_session: SESSION,
};
const BRIEFING_ERROR = 'Unable to load your weekly alignment. Check your connection and try again.';
const SUMMARY_ERROR = 'Unable to load your weekly summary. Check your connection and try again.';
const loaded = <T,>(data: T) => ({ data, loading: false, error: null });
const failed = (error: string) => ({ data: null, loading: false, error });
const loadingWeek = { data: null, loading: true, error: null };
const WEEK_READY = { briefing: loaded(WEEK_BRIEFING), summary: loaded(WEEK_SUMMARY) };
const WEEK_STATES = {
  ready: { label: 'Loaded', ...WEEK_READY },
  empty: {
    label: 'No score',
    briefing: loaded({
      alignment_score: null,
      delta_vs_previous_week: null,
      days: WEEK_DAYS.map((day) => ({
        ...day,
        alignment_score: null,
        workouts: [],
        nutrition: { entry_count: 0, consumed: { calories_kcal: 0 } },
        recovery: { sleep_minutes: null },
      })),
    }),
    summary: loaded({
      sessions_count: 0,
      total_volume_kg: 0,
      total_distance_km: 0,
      weekly_streak_weeks: 0,
      pr_count_this_week: 0,
      last_session: null,
    }),
  },
  loading: { label: 'Loading', briefing: loadingWeek, summary: loadingWeek },
  briefing: { label: 'Alignment failed', ...WEEK_READY, briefing: failed(BRIEFING_ERROR) },
  summary: { label: 'Totals failed', ...WEEK_READY, summary: failed(SUMMARY_ERROR) },
};

function Week() {
  const showToast = useToast();
  const [sample, setSample] = useState<keyof typeof WEEK_STATES>('ready');
  const { briefing, summary } = WEEK_STATES[sample];
  const retry = () => setSample('ready');

  return (
    <View style={styles.roles}>
      <WeekSection
        briefing={{ ...briefing, retry }}
        summary={{ ...summary, retry }}
        unitSystem="metric"
        onOpenBriefing={() => showToast({ message: 'Opens the weekly briefing' })}
        onOpenSession={() => showToast({ message: 'Opens the session' })}
      />
      <ChipGroup
        testID="kit-week-state"
        label="Week state"
        options={Object.entries(WEEK_STATES).map(([value, { label }]) => ({ value, label }))}
        value={sample}
        onChange={(next) => setSample(next as keyof typeof WEEK_STATES)}
      />
    </View>
  );
}

const off = { score: null, effective_weight_pct: 0 };
const SCORE_WEEK = {
  alignment_score: 80,
  delta_vs_previous_week: 6,
  is_current_week: true,
  training: { score: 75, effective_weight_pct: 40 },
  nutrition: { score: 82, effective_weight_pct: 35 },
  recovery: { score: 86, effective_weight_pct: 25 },
};
const NO_SCORE_WEEK = {
  alignment_score: null,
  delta_vs_previous_week: null,
  is_current_week: true,
  training: off,
  nutrition: off,
  recovery: off,
};
const SCORE_STATES = {
  scored: { label: 'With a score', data: SCORE_WEEK },
  first: {
    label: 'One pillar, no previous week',
    data: {
      ...SCORE_WEEK,
      delta_vs_previous_week: null,
      training: { score: 80, effective_weight_pct: 100 },
      nutrition: off,
      recovery: off,
    },
  },
  empty: { label: 'Empty week', data: NO_SCORE_WEEK },
  past: { label: 'Empty past week', data: { ...NO_SCORE_WEEK, is_current_week: false } },
};

function BriefingScore() {
  const showToast = useToast();
  const [sample, setSample] = useState<keyof typeof SCORE_STATES>('scored');

  return (
    <View style={styles.roles}>
      <ScoreSection
        data={SCORE_STATES[sample].data}
        onLogWorkout={() => showToast({ message: 'Opens a new workout' })}
        onLogFood={() => showToast({ message: 'Opens food search' })}
      />
      <ChipGroup
        testID="kit-score-state"
        label="Score state"
        options={Object.entries(SCORE_STATES).map(([value, { label }]) => ({ value, label }))}
        value={sample}
        onChange={(next) => setSample(next as keyof typeof SCORE_STATES)}
      />
    </View>
  );
}

const PILLARS_WEEK: PillarsData = {
  training: {
    ...off,
    score: 75,
    sessions_count: 3,
    weekly_workout_target: 4,
    total_volume_kg: 14280,
    total_distance_km: 5.2,
    pr_count: 2,
  },
  nutrition: {
    ...off,
    score: 82,
    targets_configured: true,
    logged_days: 4,
    elapsed_days: 4,
    avg_calories_kcal: 2380,
    target_calories_kcal: 2230,
    avg_protein_g: 124,
    target_protein_g: 150,
  },
  recovery: {
    ...off,
    score: 86,
    sleep: { ...off, days_count: 5, avg_minutes: 377 },
    hrv: { ...off, score: 90, days_count: 5, avg_ms: 51, baseline_ms: 48 },
    steps: { ...off, days_count: 4, avg_steps: 6943, daily_step_target: 8000 },
  },
  days: [],
};
const NO_WATCH: PillarsData['recovery'] = {
  ...off,
  sleep: { ...off, days_count: 0, avg_minutes: null },
  hrv: { ...off, days_count: 0, avg_ms: null, baseline_ms: null },
  steps: { ...off, days_count: 0, avg_steps: null, daily_step_target: 8000 },
};
const PILLARS_STATES: Record<'full' | 'building' | 'empty', { label: string; data: PillarsData }> = {
  full: { label: 'Full week', data: PILLARS_WEEK },
  building: {
    label: 'HRV baseline building',
    data: {
      ...PILLARS_WEEK,
      recovery: { ...PILLARS_WEEK.recovery, hrv: NO_WATCH.hrv },
      days: [{ recovery: { hrv_ms: 51, sleep_minutes: 377, steps: 6943 } }],
    },
  },
  empty: {
    label: 'No data, no targets',
    data: {
      training: {
        ...PILLARS_WEEK.training,
        score: null,
        sessions_count: 0,
        total_volume_kg: 0,
        total_distance_km: 0,
        pr_count: 0,
      },
      nutrition: {
        ...off,
        targets_configured: false,
        logged_days: 0,
        elapsed_days: 1,
        avg_calories_kcal: null,
        target_calories_kcal: null,
        avg_protein_g: null,
        target_protein_g: null,
      },
      recovery: NO_WATCH,
      days: [],
    },
  },
};

function BriefingPillars() {
  const showToast = useToast();
  const [sample, setSample] = useState<keyof typeof PILLARS_STATES>('full');

  return (
    <View style={styles.roles}>
      <PillarsSection
        data={PILLARS_STATES[sample].data}
        unitSystem="metric"
        onSetTargets={() => showToast({ message: 'Opens the nutrition targets' })}
        onConnectRecovery={() => showToast({ message: 'Opens the integrations' })}
      />
      <ChipGroup
        testID="kit-pillars-state"
        label="Pillars state"
        options={Object.entries(PILLARS_STATES).map(([value, { label }]) => ({ value, label }))}
        value={sample}
        onChange={(next) => setSample(next as keyof typeof PILLARS_STATES)}
      />
    </View>
  );
}

const DAYS_WEEK: DaysData['days'] = [
  { date: '2026-12-21', score: 93, sleep: 432, hrv: 51, steps: 8120, workout: 'Push day' },
  { date: '2026-12-22', score: 71, sleep: 360, hrv: 49, steps: 6400, workout: null },
  { date: '2026-12-23', score: 88, sleep: 390, hrv: 55, steps: 9050, workout: 'Run' },
  { date: '2026-12-24', score: null, sleep: null, hrv: null, steps: null, workout: null },
  { date: '2026-12-25', score: 98, sleep: 400, hrv: 53, steps: 2310, workout: 'Leg day' },
  { date: '2026-12-26', score: null, sleep: null, hrv: null, steps: null, workout: null },
  { date: '2026-12-27', score: null, sleep: null, hrv: null, steps: null, workout: null },
].map(({ date, score, sleep, hrv, steps, workout }) => {
  const today = date === '2026-12-25';
  return {
    date,
    status: date > '2026-12-25' ? 'future' : today ? 'in_progress' : 'completed',
    alignment_score: score,
    training_score: null,
    nutrition_score: null,
    recovery_score: null,
    workouts: workout
      ? [
          {
            id: date,
            title: workout,
            duration_seconds: 3480,
            modalities: ['strength'],
            pr_count: today ? 1 : 0,
          },
        ]
      : [],
    external_activities:
      date === '2026-12-23'
        ? [{ record_id: 'walk', activity_type: 'walking', duration_seconds: 1440 }]
        : [],
    nutrition: {
      entry_count: score === null ? 0 : 3,
      consumed: {
        calories_kcal: score === null ? 0 : 2180,
        protein_g: score === null ? 0 : 142,
        carbs_g: 0,
        fat_g: 0,
      },
    },
    recovery: { sleep_minutes: sleep, hrv_ms: hrv, steps, steps_counted: !today },
  };
});

function BriefingDays() {
  const showToast = useToast();

  return (
    <View style={styles.roles}>
      <DaysSection
        data={{ days: DAYS_WEEK, nutrition: { targets_configured: true } }}
        onOpenWorkout={() => showToast({ message: 'Opens the workout' })}
        onOpenExternalActivity={() => showToast({ message: 'Opens the activity' })}
        onOpenHistory={() => showToast({ message: 'Opens the workout history' })}
        onOpenDiary={(date) => showToast({ message: `Opens the diary of ${date}` })}
      />
    </View>
  );
}

function BriefingTargets() {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <View style={styles.buttons}>
      <Button
        testID="kit-targets-open"
        variant="secondary"
        label="Open targets"
        onPress={() => setOpen(true)}
      />
      <TargetsFormSheet
        visible={open}
        onClose={close}
        // The kit saves nothing: a valid Save only closes the sheet.
        save={async () => {
          close();
          return null;
        }}
      />
    </View>
  );
}

const KIT_LOG_FOOD: FoodCandidateResponse = {
  source_type: 'open_food_facts',
  custom_food_id: null,
  off_code: '4006381333931',
  food_name: 'Greek yogurt 0%',
  brand: 'Fage',
  barcode: '4006381333931',
  calories_kcal_100g: 59,
  protein_g_100g: 10.3,
  carbs_g_100g: 3.6,
  fat_g_100g: 0.4,
};

const KIT_LOG_FOOD_ENTRY: NutritionDiaryEntryResponse = {
  id: 'kit-entry',
  entry_date: '2026-12-25',
  meal_slot: 'breakfast',
  source_type: 'open_food_facts',
  custom_food_id: null,
  off_code: '4006381333931',
  food_name: 'Greek yogurt 0%',
  brand: 'Fage',
  barcode: '4006381333931',
  quantity_g: 100,
  calories_kcal_100g: 59,
  protein_g_100g: 10.3,
  carbs_g_100g: 3.6,
  fat_g_100g: 0.4,
  consumed: { calories_kcal: 59, protein_g: 10.3, carbs_g: 3.6, fat_g: 0.4 },
  created_at: '2026-12-25T08:00:00Z',
  updated_at: '2026-12-25T08:00:00Z',
};

function LogFood() {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <View style={styles.buttons}>
      <Button
        testID="kit-log-food-open"
        variant="secondary"
        label="Open log food"
        onPress={() => setOpen(true)}
      />
      <LogFoodSheet
        visible={open}
        food={KIT_LOG_FOOD}
        entryDate="2026-12-25"
        initialSlot="breakfast"
        onClose={close}
        onLogged={close}
        // The kit logs nothing over the network.
        onSubmit={async () => ({ data: KIT_LOG_FOOD_ENTRY })}
      />
      {/* No sections of their own: they share the diary logging one. */}
      <EditDiaryEntry />
      <Diary />
    </View>
  );
}

function EditDiaryEntry() {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <>
      <Button
        testID="kit-edit-diary-entry-open"
        variant="secondary"
        label="Open edit entry"
        onPress={() => setOpen(true)}
      />
      <EditDiaryEntrySheet
        visible={open}
        entry={KIT_LOG_FOOD_ENTRY}
        onClose={close}
        onSaved={close}
        onDeleted={close}
        onRestored={() => {}}
        // The kit saves, deletes, and restores nothing over the network.
        onSubmit={async () => ({ data: KIT_LOG_FOOD_ENTRY })}
        onDelete={async () => ({ response: { ok: true, status: 204 } })}
        onRestore={async () => ({ data: KIT_LOG_FOOD_ENTRY })}
      />
    </>
  );
}

// The kit loads and changes nothing over the network. Stable, so the view does not reload forever.
const loadKitDiaryDay = async (date = '2026-12-25') => ({
  data: {
    ...makeKitAppliedDay(date, 'breakfast'),
    targets_configured: true,
    targets: DAY_SUMMARY.targets,
  },
});

/** Closed until asked for, so its headings stay out of the kit page. */
function Diary() {
  const showToast = useToast();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        testID="kit-diary-view-toggle"
        variant="secondary"
        label={open ? 'Hide diary view' : 'Show diary view'}
        onPress={() => setOpen(!open)}
      />
      {open ? (
        <View style={styles.fullWidth}>
          <DiaryView
            loadDay={loadKitDiaryDay}
            onNavigate={(href) => showToast({ message: `Opens ${String(href)}` })}
          />
        </View>
      ) : null}
    </>
  );
}

const KIT_SAVED_MEAL: SavedMealSummaryResponse = {
  id: 'kit-meal',
  name: 'Morning oats bowl',
  item_count: 2,
  totals: { calories_kcal: 420, protein_g: 28, carbs_g: 52, fat_g: 10 },
  created_at: '2026-12-25T08:00:00Z',
  updated_at: '2026-12-25T08:00:00Z',
};

function makeKitAppliedDay(date: string, targetSlot: MealSlot): NutritionDiaryDayResponse {
  return {
    date,
    today_date: '2026-12-25',
    timezone: 'Europe/Rome',
    targets_configured: false,
    targets: null,
    consumed: KIT_SAVED_MEAL.totals,
    slots: MEAL_SLOTS.map(({ id }) => ({
      meal_slot: id,
      entries:
        id === targetSlot
          ? [
              { ...KIT_LOG_FOOD_ENTRY, id: 'kit-applied-1', entry_date: date, meal_slot: id },
              {
                ...KIT_LOG_FOOD_ENTRY,
                id: 'kit-applied-2',
                food_name: 'Rolled oats',
                entry_date: date,
                meal_slot: id,
              },
            ]
          : [],
      subtotal:
        id === targetSlot
          ? KIT_SAVED_MEAL.totals
          : { calories_kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
    })),
  };
}

// The kit loads nothing over the network. Stable, so the view does not reload forever.
const loadKitSavedMeals = async () => ({ data: [KIT_SAVED_MEAL] });

/** Closed until asked for, so its headings stay out of the kit page. */
function SavedMeals() {
  const showToast = useToast();
  const [open, setOpen] = useState(false);
  const [targeted, setTargeted] = useState(true);

  return (
    <>
      <Button
        testID="kit-saved-meals-view-toggle"
        variant="secondary"
        label={open ? 'Hide saved meals view' : 'Show saved meals view'}
        onPress={() => setOpen(!open)}
      />
      {open ? (
        <View style={styles.fullWidth}>
          <SavedMealsView
            activeDate="2026-12-25"
            applySlot={targeted ? 'dinner' : undefined}
            onClearApplyTarget={() => setTargeted(false)}
            onApplied={(date) => showToast({ message: `Opens the diary of ${date}` })}
            loadMeals={loadKitSavedMeals}
            onNavigate={(href) => showToast({ message: `Opens ${String(href)}` })}
            // The kit applies and undoes nothing over the network.
            applyRequests={{
              onSubmit: async (_mealId, body) => ({
                data: makeKitAppliedDay(body.entry_date, body.meal_slot),
              }),
              onUndoDelete: async () => ({ response: { ok: true, status: 204 } }),
            }}
          />
        </View>
      ) : null}
    </>
  );
}

function ApplySavedMeal() {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <View style={styles.buttons}>
      <Button
        testID="kit-apply-saved-meal-open"
        variant="secondary"
        label="Open apply saved meal"
        onPress={() => setOpen(true)}
      />
      <ApplySavedMealSheet
        visible={open}
        meal={KIT_SAVED_MEAL}
        defaultDate="2026-12-25"
        defaultSlot="breakfast"
        onClose={close}
        onApplied={close}
        // The kit applies and undoes nothing over the network.
        onSubmit={async (_mealId, body) => ({
          data: makeKitAppliedDay(body.entry_date, body.meal_slot),
        })}
        onUndoDelete={async () => ({ response: { ok: true, status: 204 } })}
      />
      {/* No section of its own: it shares the apply one. */}
      <SavedMeals />
    </View>
  );
}

const KIT_CUSTOM_FOODS: readonly CustomFoodResponse[] = [
  {
    id: 'kit-custom-oats',
    name: 'Rolled oats',
    brand: 'Elumia Pantry',
    barcode: null,
    calories_kcal_100g: 380,
    protein_g_100g: 13.5,
    carbs_g_100g: 67.2,
    fat_g_100g: 6.5,
    created_at: '2026-12-25T08:00:00Z',
    updated_at: '2026-12-25T08:00:00Z',
  },
];

// The kit searches nothing over the network.
const searchKitFoods = async () => ({ data: { items: [KIT_LOG_FOOD] } });

function SavedMealFoodPicker() {
  const showToast = useToast();
  const [open, setOpen] = useState(false);

  return (
    <View style={styles.buttons}>
      <Button
        testID="kit-saved-meal-picker-open"
        variant="secondary"
        label="Open food picker"
        onPress={() => setOpen(true)}
      />
      <SavedMealFoodPickerSheet
        visible={open}
        onClose={() => setOpen(false)}
        onSelectFood={(food) => showToast({ message: `${food.food_name} added` })}
        loadCustom={loadKitCustomFoodsPage}
        searchOff={searchKitFoods}
      />
    </View>
  );
}

const kitSavedMealItem = (localId: string): SavedMealItemDraft => ({
  localId,
  sourceType: 'open_food_facts',
  customFoodId: null,
  offCode: KIT_LOG_FOOD.off_code,
  foodName: KIT_LOG_FOOD.food_name,
  brand: KIT_LOG_FOOD.brand,
  barcode: KIT_LOG_FOOD.barcode,
  caloriesKcal100g: KIT_LOG_FOOD.calories_kcal_100g,
  proteinG100g: KIT_LOG_FOOD.protein_g_100g,
  carbsG100g: KIT_LOG_FOOD.carbs_g_100g,
  fatG100g: KIT_LOG_FOOD.fat_g_100g,
  quantityInput: '150',
});

function SavedMealItems() {
  const [items, setItems] = useState(() => [
    kitSavedMealItem('kit-item-1'),
    kitSavedMealItem('kit-item-2'),
  ]);
  const [added, setAdded] = useState(2);

  return (
    <SavedMealItemsSection
      items={items}
      onAddFood={() => {
        setItems((prev) => [...prev, kitSavedMealItem(`kit-item-${added + 1}`)]);
        setAdded(added + 1);
      }}
      onQuantityChange={(localId, quantityInput) =>
        setItems((prev) =>
          prev.map((item) => (item.localId === localId ? { ...item, quantityInput } : item)),
        )
      }
      onMoveItem={(index, delta) =>
        setItems((prev) => {
          const next = [...prev];
          const [moved] = next.splice(index, 1);
          next.splice(index + delta, 0, moved);
          return next;
        })
      }
      onRemoveItem={(localId) =>
        setItems((prev) => prev.filter((item) => item.localId !== localId))
      }
    />
  );
}

function SavedMealEditorPreview() {
  const showToast = useToast();

  return (
    <SavedMealEditorView
      initialName="Morning oats"
      initialItems={[kitSavedMealItem('kit-editor-item-1')]}
      submitLabel="Create Meal"
      saveErrorFallback="Unable to create saved meal."
      // The kit saves nothing over the network.
      onSubmit={async (payload) => ({
        data: { ...KIT_SAVED_MEAL, name: payload.name, items: [] },
      })}
      onCancel={() => showToast({ message: 'Cancel pressed' })}
      onSuccess={(meal) => showToast({ message: `${meal.name} saved` })}
      loadCustom={loadKitCustomFoodsPage}
      searchOff={searchKitFoods}
    />
  );
}

const LOOKUP_STATES = {
  ready: 'Loaded',
  offError: 'OFF unavailable',
  loading: 'Loading',
  notFound: 'Barcode not found',
} as const;

function FoodLookup() {
  const showToast = useToast();
  const [sample, setSample] = useState<keyof typeof LOOKUP_STATES>('ready');
  const [searchQuery, setSearchQuery] = useState('yogurt');
  const [barcodeOpen, setBarcodeOpen] = useState(false);
  const [barcodeInput, setBarcodeInput] = useState('00001234');

  const isLoading = sample === 'loading';
  const isOffError = sample === 'offError';
  const isNotFound = sample === 'notFound';

  return (
    <View style={styles.roles}>
      <FoodLookupSections
        searchQuery={searchQuery}
        appliedQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onSearchSubmit={() => showToast({ message: `Searched for "${searchQuery || 'all'}"` })}
        onScanBarcode={() => showToast({ message: 'Opens the barcode scanner' })}
        onNewCustomFood={() => showToast({ message: 'Opens new custom food form' })}
        barcodeOpen={barcodeOpen || isNotFound}
        onToggleBarcode={() => setBarcodeOpen((prev) => !prev)}
        barcodeInput={barcodeInput}
        onBarcodeInputChange={setBarcodeInput}
        barcodeInputError={null}
        barcodeLoading={false}
        barcodeLookupError={null}
        onSubmitBarcode={() => showToast({ message: `Looked up ${barcodeInput}` })}
        barcodeNotFound={
          isNotFound
            ? {
                barcode: '00001234',
                found: false,
                food: null,
                prefill_name: 'Protein crisp',
                prefill_brand: 'Elumia Labs',
              }
            : null
        }
        onCreateCustomFoodFromBarcode={(notFound) =>
          showToast({ message: `Prefills custom food for ${notFound.barcode}` })
        }
        onDismissBarcodeNotFound={() => setSample('ready')}
        customFoods={isLoading ? [] : KIT_CUSTOM_FOODS}
        customTotal={isLoading ? null : KIT_CUSTOM_FOODS.length}
        customHasMore={!isLoading}
        customLoading={isLoading}
        customLoadingMore={false}
        customError={null}
        onRetryCustomFoods={() => setSample('ready')}
        onLoadMoreCustomFoods={() => showToast({ message: 'Loads more custom foods' })}
        offItems={isLoading || isOffError ? [] : [KIT_LOG_FOOD]}
        offLoading={isLoading}
        offError={
          isOffError
            ? 'Open Food Facts is temporarily unavailable. Your Custom Foods remain available above.'
            : null
        }
        onRetryOff={() => setSample('ready')}
        onSelectFood={(food) => showToast({ message: `Selected ${food.food_name}` })}
      />
      <ChipGroup
        testID="kit-food-lookup-state"
        label="Lookup state"
        options={Object.entries(LOOKUP_STATES).map(([value, label]) => ({ value, label }))}
        value={sample}
        onChange={(next) => setSample(next as keyof typeof LOOKUP_STATES)}
      />
    </View>
  );
}

// One library food and one custom food, without photos: the kit downloads none.
const KIT_MY_FOODS: readonly LibraryFoodResponse[] = [
  {
    source_type: 'open_food_facts',
    custom_food_id: null,
    off_code: '3017624010701',
    food_name: 'Hazelnut spread',
    brand: 'Ferrero',
    barcode: '3017624010701',
    calories_kcal_100g: 539,
    protein_g_100g: 6.3,
    carbs_g_100g: 57.5,
    fat_g_100g: 30.9,
    image_url: null,
    last_used_at: '2026-12-26T08:00:00Z',
  },
  ...KIT_CUSTOM_FOODS.map((food) => ({
    source_type: 'custom' as const,
    custom_food_id: food.id,
    off_code: null,
    food_name: food.name,
    brand: food.brand,
    barcode: food.barcode,
    calories_kcal_100g: food.calories_kcal_100g,
    protein_g_100g: food.protein_g_100g,
    carbs_g_100g: food.carbs_g_100g,
    fat_g_100g: food.fat_g_100g,
    image_url: null,
    last_used_at: food.updated_at,
  })),
];

// The kit loads nothing over the network. Stable, so the view does not reload forever.
const loadKitCustomFoodsPage = async () => ({
  data: {
    items: [...KIT_MY_FOODS],
    total: KIT_MY_FOODS.length,
    limit: 100,
    offset: 0,
    has_more: false,
  },
});

/** Closed until asked for, so its headings stay out of the kit page. */
function CustomFoods() {
  const showToast = useToast();
  const [open, setOpen] = useState(false);

  return (
    <View style={styles.buttons}>
      <Button
        testID="kit-custom-foods-view-toggle"
        variant="secondary"
        label={open ? 'Hide custom foods view' : 'Show custom foods view'}
        onPress={() => setOpen(!open)}
      />
      {open ? (
        <View style={styles.fullWidth}>
          <CustomFoodsView
            loadFoods={loadKitCustomFoodsPage}
            // The kit deletes and removes nothing over the network.
            deleteFood={async () => ({ response: { ok: true, status: 204 } })}
            removeFood={async () => ({ response: { ok: true, status: 204 } })}
            onNavigate={(href) => showToast({ message: `Opens ${String(href)}` })}
          />
        </View>
      ) : null}
    </View>
  );
}

function CustomFoodForm() {
  const showToast = useToast();

  return (
    <View style={styles.roles}>
      <CustomFoodFormView
        submitLabel="Create Food"
        saveErrorFallback="Unable to create custom food. Check your connection and try again."
        // The kit saves nothing over the network.
        onSubmit={async (body) => ({
          data: {
            ...body,
            brand: body.brand ?? null,
            barcode: body.barcode ?? null,
            id: 'kit-food',
            created_at: '2026-12-25T08:00:00Z',
            updated_at: '2026-12-25T08:00:00Z',
          },
        })}
        onCancel={() => showToast({ message: 'Returns to Foods' })}
        onSuccess={(food) => showToast({ message: `${food.name} saved` })}
      />
      {/* No section of its own: it shares the custom food one. */}
      <CustomFoods />
    </View>
  );
}

/** One catalog exercise, then one custom exercise for each glyph family. */
const ARTWORKS: readonly (ExerciseArtworkProps & { name: string })[] = [
  { name: 'Catalog', slug: 'barbell-bench-press', muscleGroup: 'chest', equipment: 'barbell' },
  { name: 'Cardio', slug: null, muscleGroup: 'cardio', equipment: 'cardio_machine' },
  { name: 'Free weight', slug: null, muscleGroup: 'arms', equipment: 'dumbbell' },
  { name: 'Rig', slug: null, muscleGroup: 'back', equipment: 'cable' },
  { name: 'Other', slug: null, muscleGroup: 'core', equipment: 'bodyweight' },
];

function Artworks() {
  const { palette } = useTheme().firstLight;

  return (
    <View style={styles.grid}>
      {ARTWORKS.map(({ name, ...artwork }) => (
        <View key={name} style={styles.iconCell}>
          <ExerciseArtwork testID={`kit-artwork-${name}`} {...artwork} />
          <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>{name}</Text>
        </View>
      ))}
    </View>
  );
}

function CustomExercise() {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <View style={styles.buttons}>
      <Button
        testID="kit-custom-exercise-open"
        variant="secondary"
        label="Open new exercise"
        onPress={() => setOpen(true)}
      />
      <CustomExerciseSheet
        visible={open}
        exercise={null}
        onClose={close}
        onSaved={close}
        // The kit saves nothing over the network.
        onSubmit={async (body) => ({
          data: {
            ...body,
            id: 'kit-exercise',
            slug: null,
            is_custom: true,
            is_in_use: false,
            created_at: '2026-12-25T08:00:00Z',
            updated_at: '2026-12-25T08:00:00Z',
          },
        })}
      />
    </View>
  );
}

const kitExercise = (
  id: string,
  name: string,
  muscle_group: ExerciseResponse['muscle_group'],
  equipment: ExerciseResponse['equipment'],
  is_custom = false,
): ExerciseResponse => ({
  id,
  slug: is_custom ? null : id,
  name,
  modality: 'strength',
  muscle_group,
  equipment,
  is_custom,
  is_in_use: false,
  created_at: '2026-12-25T08:00:00Z',
  updated_at: '2026-12-25T08:00:00Z',
});

// The kit loads nothing over the network. Stable, so the sheet does not reload forever.
const loadKitExercises = async () => ({
  data: [
    kitExercise('barbell-bench-press', 'Barbell bench press', 'chest', 'barbell'),
    kitExercise('barbell-back-squat', 'Barbell back squat', 'legs', 'barbell'),
    kitExercise('kit-sled-pull', 'Sled pull', 'legs', 'other', true),
  ],
});

// The kit saves nothing over the network.
const createKitExercise = async (body: {
  name: string;
  muscle_group: ExerciseResponse['muscle_group'];
  equipment: ExerciseResponse['equipment'];
}) => ({
  data: kitExercise('kit-new', body.name, body.muscle_group, body.equipment, true),
});

function ExercisePicker() {
  const showToast = useToast();
  const [open, setOpen] = useState(false);

  return (
    <View style={styles.buttons}>
      <Button
        testID="kit-exercise-picker-open"
        variant="secondary"
        label="Open exercise picker"
        onPress={() => setOpen(true)}
      />
      <ExercisePickerSheet
        visible={open}
        onClose={() => setOpen(false)}
        onSelectExercise={(item) => showToast({ message: `${item.name} added` })}
        loadExercises={loadKitExercises}
        createExercise={createKitExercise}
      />
    </View>
  );
}

const kitHistoryEntry = (
  session_id: string,
  session_title: string,
  performed_at: string,
  is_record_event: boolean,
  weight_kg: number,
): ExerciseHistoryEntry => ({
  session_id,
  session_title,
  performed_at,
  is_record_event,
  sets: [8, 6].map((reps, index) => ({
    set_id: `${session_id}-${index}`,
    entry_order: 0,
    set_number: index + 1,
    reps,
    weight_kg,
    duration_seconds: null,
    distance_km: null,
    rpe: index === 1 ? 9 : null,
    is_best: index === 0,
  })),
});
const KIT_HISTORY = [
  kitHistoryEntry('kit-push-heavy', 'Push day', '2026-12-22T18:00:00Z', true, 80),
  kitHistoryEntry('kit-push-volume', 'Upper body', '2026-12-15T18:00:00Z', false, 75),
  kitHistoryEntry('kit-push-first', 'Push day', '2026-12-08T18:00:00Z', false, 70),
];

// The kit loads nothing over the network: two sessions, then the third. Stable, so it loads once.
const loadKitHistory = async (_exerciseId: string, { offset }: { offset: number }) => ({
  data: {
    items: KIT_HISTORY.slice(offset, offset + 2),
    total: KIT_HISTORY.length,
    limit: 20,
    offset,
    has_more: offset + 2 < KIT_HISTORY.length,
  },
});

// The newest sessions of the same samples. Stable, so the trend loads once.
const loadKitTrend = async () => ({
  data: {
    items: KIT_HISTORY,
    total: KIT_HISTORY.length,
    limit: 8,
    offset: 0,
    has_more: false,
  },
});

function ExerciseHistory() {
  const showToast = useToast();

  return (
    <ExerciseHistorySection
      exerciseId="barbell-bench-press"
      modality="strength"
      unitSystem="metric"
      refreshToken={0}
      loadHistory={loadKitHistory}
      onNavigate={(href) => showToast({ message: `Opens ${String(href)}` })}
    />
  );
}

const KIT_TEMPLATE_DRAFT: TemplateDraft = {
  name: 'Push day',
  exercises: [
    {
      exercise_id: 'barbell-bench-press',
      exercise_slug: 'barbell-bench-press',
      exercise_name: 'Barbell bench press',
      modality: 'strength',
      muscle_group: 'chest',
      equipment: 'barbell',
      sets: [8, 6].map((reps) => ({
        target_reps_min: reps,
        target_reps_max: 8,
        target_duration_seconds: null,
        target_distance_km: null,
        suggested_weight_kg: null,
      })),
    },
    {
      exercise_id: 'kit-row',
      exercise_slug: null,
      exercise_name: 'Rowing machine',
      modality: 'cardio',
      muscle_group: 'cardio',
      equipment: 'cardio_machine',
      // Neither a duration nor a distance, to show the error of a set.
      sets: [
        {
          target_reps_min: null,
          target_reps_max: null,
          target_duration_seconds: null,
          target_distance_km: null,
          suggested_weight_kg: null,
        },
      ],
    },
  ],
};

function TemplateBlocks() {
  const [blocks, setBlocks] = useState(() => hydrateBlocks(KIT_TEMPLATE_DRAFT, 'metric'));
  const { setErrors } = validateTemplate(KIT_TEMPLATE_DRAFT.name, blocks, 'metric');
  const updateSets = (
    blockId: string,
    update: (sets: (typeof blocks)[number]['sets']) => (typeof blocks)[number]['sets'],
  ) =>
    setBlocks((prev) =>
      prev.map((block) =>
        block.localId === blockId ? { ...block, sets: update(block.sets) } : block,
      ),
    );

  return (
    <View>
      {blocks.map((block, index) => (
        <TemplateExerciseBlock
          key={block.localId}
          block={block}
          index={index}
          blockCount={blocks.length}
          unitSystem="metric"
          setErrors={setErrors}
          onMove={(direction) =>
            setBlocks((prev) => {
              const next = [...prev];
              const [moved] = next.splice(index, 1);
              next.splice(index + direction, 0, moved);
              return next;
            })
          }
          onRemove={() =>
            setBlocks((prev) => prev.filter((item) => item.localId !== block.localId))
          }
          onAddSet={() =>
            updateSets(block.localId, (sets) => [
              ...sets,
              { ...sets[sets.length - 1], localId: nextLocalId() },
            ])
          }
          onRemoveSet={(setId) =>
            updateSets(block.localId, (sets) => sets.filter((set) => set.localId !== setId))
          }
          onChangeSet={(setId, field, value) =>
            updateSets(block.localId, (sets) =>
              sets.map((set) => (set.localId === setId ? { ...set, [field]: value } : set)),
            )
          }
        />
      ))}
      {/* No section of its own: it shares the exercise block one. */}
      <TemplateEditor />
    </View>
  );
}

/** Closed until asked for, so its headings stay out of the kit page. */
function TemplateEditor() {
  const showToast = useToast();
  const [open, setOpen] = useState(false);

  return (
    <View style={styles.buttons}>
      <Button
        testID="kit-template-editor-toggle"
        variant="secondary"
        label={open ? 'Hide template editor view' : 'Show template editor view'}
        onPress={() => setOpen(!open)}
      />
      {open ? (
        <View style={styles.editorSample}>
          <TemplateEditorView
            testID="kit-template-editor"
            title="Edit template"
            unitSystem="metric"
            draft={KIT_TEMPLATE_DRAFT}
            onBack={() => showToast({ message: 'Leaves the editor' })}
            // The kit saves nothing over the network.
            onSave={(payload) => showToast({ message: `${payload.name} saved` })}
            loadExercises={loadKitExercises}
            createExercise={createKitExercise}
          />
        </View>
      ) : null}
    </View>
  );
}

const kitSet = (localId: string, values: Partial<WorkoutBlock['sets'][number]>) => ({
  localId,
  repsInput: '',
  weightInput: '',
  durationInput: '',
  distanceInput: '',
  rpeInput: '',
  ...values,
});

/** A dumbbell exercise with a hint and a set without weight, then a cardio one with a bad time. */
const KIT_WORKOUT_BLOCKS: WorkoutBlock[] = [
  {
    localId: 'kit-incline',
    exerciseId: 'incline',
    exerciseSlug: null,
    exerciseName: 'Incline dumbbell press',
    modality: 'strength',
    muscleGroup: 'chest',
    equipment: 'dumbbell',
    showRpe: true,
    sets: [
      kitSet('kit-incline-1', { repsInput: '8', weightInput: '24', rpeInput: '8.5' }),
      kitSet('kit-incline-2', { repsHint: '6-8' }),
      kitSet('kit-incline-3', { repsInput: '8', weightInput: '24' }),
    ],
  },
  {
    localId: 'kit-treadmill',
    exerciseId: 'treadmill',
    exerciseSlug: null,
    exerciseName: 'Treadmill run',
    modality: 'cardio',
    muscleGroup: 'cardio',
    equipment: 'cardio_machine',
    showRpe: false,
    sets: [kitSet('kit-treadmill-1', { durationInput: '25', distanceInput: '5' })],
  },
];

function WorkoutBlocks() {
  const { palette } = useTheme().firstLight;
  const [blocks, setBlocks] = useState(KIT_WORKOUT_BLOCKS);
  // Starts with one set completed, the next one current, and the others open.
  const [completed, setCompleted] = useState<readonly string[]>(['kit-incline-1']);
  const current = blocks.flatMap((block) => block.sets).find((set) => !completed.includes(set.localId));
  const checkOff = {
    completedSetIds: completed,
    currentSetId: current?.localId ?? null,
    onToggle: (setId: string) =>
      setCompleted((prev) =>
        prev.includes(setId) ? prev.filter((id) => id !== setId) : [...prev, setId],
      ),
    // Stands in for the rest timer, under the set completed last.
    renderBelowSet: (setId: string) =>
      setId === completed[completed.length - 1] ? (
        <Text testID="kit-set-slot" style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>
          The rest timer goes here.
        </Text>
      ) : null,
  };
  const { setErrors } = validateWorkout(
    {
      title: 'Push day',
      dateInput: '',
      timeInput: '',
      performedAtTouched: false,
      durationMinutesInput: '',
      notes: '',
      blocks,
    },
    'metric',
  );
  const update = (id: string, change: (block: WorkoutBlock) => WorkoutBlock) =>
    setBlocks((prev) => prev.map((block) => (block.localId === id ? change(block) : block)));

  return (
    <View testID="kit-workout-blocks">
      {blocks.map((block, index) => (
        <WorkoutExerciseBlock
          key={block.localId}
          block={block}
          index={index}
          blockCount={blocks.length}
          unitSystem="metric"
          setErrors={setErrors}
          warnMissingWeight
          checkOff={checkOff}
          onMove={(direction) =>
            setBlocks((prev) => {
              const next = [...prev];
              const [moved] = next.splice(index, 1);
              next.splice(index + direction, 0, moved);
              return next;
            })
          }
          onRemove={() =>
            setBlocks((prev) => prev.filter((item) => item.localId !== block.localId))
          }
          onToggleRpe={() =>
            update(block.localId, (item) => ({ ...item, showRpe: !item.showRpe }))
          }
          onAddSet={() =>
            update(block.localId, (item) => ({
              ...item,
              sets: [
                ...item.sets,
                {
                  ...item.sets[item.sets.length - 1],
                  localId: `${item.localId}-${Date.now()}`,
                },
              ],
            }))
          }
          onRemoveSet={(setId) =>
            update(block.localId, (item) => ({
              ...item,
              sets: item.sets.filter((set) => set.localId !== setId),
            }))
          }
          onChangeSet={(setId, field, value) =>
            update(block.localId, (item) => ({
              ...item,
              sets: item.sets.map((set) =>
                set.localId === setId ? { ...set, [field]: value } : set,
              ),
            }))
          }
        />
      ))}
      {/* No sections of their own: they share the exercise block one. */}
      <WorkoutEditor />
      <SessionDetail />
    </View>
  );
}

/** Closed until asked for, like the template editor view. */
function WorkoutEditor() {
  const showToast = useToast();
  const [open, setOpen] = useState(false);

  return (
    <View style={styles.buttons}>
      <Button
        testID="kit-workout-editor-toggle"
        variant="secondary"
        label={open ? 'Hide workout editor view' : 'Show workout editor view'}
        onPress={() => setOpen(!open)}
      />
      {open ? (
        <View style={styles.editorSample}>
          <WorkoutEditorView
            testID="kit-workout-editor"
            title="Log workout"
            unitSystem="metric"
            initialSession={KIT_SESSION}
            onBack={() => showToast({ message: 'Leaves the editor' })}
            // The kit saves nothing over the network.
            onSubmit={async (payload) => showToast({ message: `${payload.title} saved` })}
            loadExercises={loadKitExercises}
            createExercise={createKitExercise}
          />
        </View>
      ) : null}
    </View>
  );
}

const kitDetailSet = (
  id: string,
  values: Partial<WorkoutSetResponse>,
): WorkoutSetResponse => ({
  id,
  exercise_id: 'barbell-bench-press',
  exercise_slug: 'barbell-bench-press',
  exercise_name: 'Barbell bench press',
  modality: 'strength',
  muscle_group: 'chest',
  equipment: 'barbell',
  entry_order: 0,
  set_number: 1,
  reps: null,
  weight_kg: null,
  duration_seconds: null,
  distance_km: null,
  rpe: null,
  is_pr: false,
  ...values,
});
const kitRun: Partial<WorkoutSetResponse> = {
  exercise_id: 'kit-treadmill',
  exercise_slug: null,
  exercise_name: 'Treadmill run',
  modality: 'cardio',
  muscle_group: 'cardio',
  equipment: 'cardio_machine',
  entry_order: 1,
};

/** A strength exercise with a record, then a cardio one. */
const KIT_SESSION: WorkoutSessionDetailResponse = {
  id: 'kit-session',
  title: 'Push day',
  performed_at: '2026-12-25T18:30:00Z',
  duration_seconds: 3900,
  notes: 'Slow on the way down.',
  total_volume_kg: 1200,
  total_distance_km: 5,
  pr_count: 1,
  template_id: null,
  created_at: '2026-12-25T19:35:00Z',
  updated_at: '2026-12-25T19:35:00Z',
  sets: [
    kitDetailSet('kit-detail-1', { reps: 8, weight_kg: 70 }),
    kitDetailSet('kit-detail-2', {
      set_number: 2,
      reps: 8,
      weight_kg: 80,
      rpe: 8.5,
      is_pr: true,
    }),
    kitDetailSet('kit-detail-3', { ...kitRun, duration_seconds: 1500, distance_km: 5 }),
  ],
};

const KIT_CARDIO_HISTORY: readonly ExerciseHistoryEntry[] = [
  {
    session_id: 'kit-session',
    session_title: 'Push day',
    performed_at: '2026-12-25T18:30:00Z',
    is_record_event: false,
    sets: [
      {
        set_id: 'kit-detail-3',
        entry_order: 1,
        set_number: 1,
        reps: null,
        weight_kg: null,
        duration_seconds: 1500,
        distance_km: 5,
        rpe: null,
        is_best: true,
      },
    ],
  },
  {
    session_id: 'kit-run-prev',
    session_title: 'Tempo run',
    performed_at: '2026-12-18T07:30:00Z',
    is_record_event: true,
    sets: [
      {
        set_id: 'kit-run-prev-1',
        entry_order: 0,
        set_number: 1,
        reps: null,
        weight_kg: null,
        duration_seconds: 1320,
        distance_km: 4.5,
        rpe: null,
        is_best: true,
      },
    ],
  },
];

// Stable, so the session report trends load once without calling the API.
const loadKitSessionTrend = async (exerciseId: string) => ({
  data: {
    items:
      exerciseId === 'kit-treadmill'
        ? [...KIT_CARDIO_HISTORY]
        : [
            kitHistoryEntry('kit-session', 'Push day', '2026-12-25T18:30:00Z', true, 80),
            ...KIT_HISTORY,
          ],
    total: exerciseId === 'kit-treadmill' ? KIT_CARDIO_HISTORY.length : KIT_HISTORY.length + 1,
    limit: 8,
    offset: 0,
    has_more: false,
  },
});

/** Closed until asked for, like the editor views. */
function SessionDetail() {
  const showToast = useToast();
  const [open, setOpen] = useState(false);

  return (
    <View style={styles.buttons}>
      <Button
        testID="kit-session-detail-toggle"
        variant="secondary"
        label={open ? 'Hide session detail view' : 'Show session detail view'}
        onPress={() => setOpen(!open)}
      />
      {open ? (
        <GestureHandlerRootView style={styles.editorSample}>
          <SessionDetailView
            testID="kit-session-detail"
            session={KIT_SESSION}
            unitSystem="metric"
            justSaved
            loadHistory={loadKitSessionTrend}
            // The kit changes nothing over the network.
            onBack={() => showToast({ message: 'Leaves the session' })}
            onEdit={() => showToast({ message: 'Opens the editor' })}
            onDuplicate={() => showToast({ message: 'Duplicates the session' })}
            onDelete={() => showToast({ message: 'Asks to delete the session' })}
            onSaveAsTemplate={() => showToast({ message: 'Opens a new template' })}
            onOpenExercise={() => showToast({ message: 'Opens the exercise insights' })}
          />
        </GestureHandlerRootView>
      ) : null}
    </View>
  );
}

const KIT_ACTIVITY_HISTORY: ActivityHistoryListResponse = {
  items: [
    {
      kind: 'workout',
      workout: {
        id: 'kit-history-session',
        title: 'Push day',
        performed_at: '2026-12-25T18:30:00Z',
        duration_seconds: 3900,
        set_count: 3,
        exercise_count: 1,
        modalities: ['strength'],
        total_volume_kg: 1920,
        total_distance_km: 0,
        pr_count: 1,
        created_at: '2026-12-25T18:30:00Z',
        updated_at: '2026-12-25T18:30:00Z',
        exercises: [
          {
            entry_order: 0,
            exercise_id: 'barbell-bench-press',
            exercise_slug: 'barbell-bench-press',
            exercise_name: 'Barbell bench press',
            modality: 'strength',
            muscle_group: 'chest',
            equipment: 'barbell',
            set_count: 3,
            min_reps: 6,
            max_reps: 8,
            top_weight_kg: 80,
            top_distance_km: null,
            top_duration_seconds: null,
            has_pr: true,
            sets: [8, 8, 6].map((reps, index) => ({
              set_number: index + 1,
              reps,
              weight_kg: index === 2 ? 80 : 75,
              duration_seconds: null,
              distance_km: null,
              is_pr: index === 2,
            })),
          },
        ],
      },
    },
    {
      kind: 'external_activity',
      external_activity: {
        record_id: 'kit-run',
        activity_type: 'running',
        channel: 'export',
        source: 'samsung_health',
        source_type_code: 1002,
        start_at: '2026-12-24T07:10:00Z',
        end_at: '2026-12-24T07:42:00Z',
        utc_offset_minutes: 60,
        duration_seconds: 1920,
        distance_km: 5.2,
        calories_kcal: null,
        heart_rate_avg: null,
        heart_rate_max: null,
        heart_rate_min: null,
      },
    },
  ],
  total: 2,
  limit: 20,
  offset: 0,
  has_more: true,
};

// Stable, as the sections require: a new function restarts their lists.
const loadKitActivity = async () => ({ data: KIT_ACTIVITY_HISTORY });
const loadKitTemplates = async () => ({ data: [TEMPLATE] });

function WorkoutHistory() {
  const showToast = useToast();
  const [open, setOpen] = useState(false);
  const duplicateLock = useRef<DuplicateLock>('idle');

  return (
    <View style={styles.buttons}>
      <Button
        testID="kit-workout-history-toggle"
        variant="secondary"
        label={open ? 'Hide workout history' : 'Show workout history'}
        onPress={() => setOpen(!open)}
      />
      {open ? (
        <View style={styles.fullWidth}>
          <HistorySection
            duplicateLockRef={duplicateLock}
            unitSystem="metric"
            loadHistory={loadKitActivity}
            // Never answers with a session, so nothing is written over the network.
            duplicate={async () => ({ error: null })}
            onNavigate={(href) => showToast({ message: `Opens ${String(href)}` })}
          />
        </View>
      ) : null}
    </View>
  );
}

function WorkoutTemplates() {
  const showToast = useToast();
  const [open, setOpen] = useState(false);

  return (
    <View style={styles.buttons}>
      <Button
        testID="kit-workout-templates-toggle"
        variant="secondary"
        label={open ? 'Hide workout templates' : 'Show workout templates'}
        onPress={() => setOpen(!open)}
      />
      {open ? (
        <View style={styles.fullWidth}>
          <TemplatesSection
            loadTemplates={loadKitTemplates}
            onNavigate={(href) => showToast({ message: `Opens ${String(href)}` })}
          />
        </View>
      ) : null}
    </View>
  );
}

const KIT_IMPORT_PROGRESS = {
  committed: 12,
  total: 40,
  categories: [
    { category: 'com.samsung.shealth.exercise', committed: 3, total: 3 },
    { category: 'com.samsung.shealth.sleep', committed: 4, total: 10 },
    { category: 'com.samsung.health.heart_rate', committed: 5, total: 27 },
  ],
};

const KIT_IMPORT_STATES = {
  reading: { status: 'reading' },
  uploading: { status: 'uploading', progress: KIT_IMPORT_PROGRESS },
  cancelled: { status: 'cancelled', progress: KIT_IMPORT_PROGRESS },
  superseded: { status: 'superseded' },
  error: {
    status: 'error',
    message: 'Unable to import your data. Check your connection and try again.',
    consentRequired: false,
  },
  done: {
    status: 'done',
    result: {
      categories: [
        {
          category: 'com.samsung.shealth.exercise',
          added: 12,
          updated: 1,
          unchanged: 530,
          skipped: 0,
        },
      ],
      notSent: 1,
    },
  },
} satisfies Record<string, ImportState>;

const KIT_IMPORT_OPTIONS = (Object.keys(KIT_IMPORT_STATES) as (keyof typeof KIT_IMPORT_STATES)[]).map(
  (value) => ({ value, label: value.charAt(0).toUpperCase() + value.slice(1) }),
);

function ImportStates() {
  const showToast = useToast();
  const [status, setStatus] = useState<keyof typeof KIT_IMPORT_STATES>('uploading');

  return (
    <View style={styles.roles}>
      <ChipGroup
        testID="kit-import-state"
        label="Import state"
        options={KIT_IMPORT_OPTIONS}
        value={status}
        onChange={setStatus}
      />
      <ImportStatus
        state={KIT_IMPORT_STATES[status]}
        onCancel={() => setStatus('cancelled')}
        onRetry={() => showToast({ message: 'Retries the import' })}
      />
    </View>
  );
}

function ProfileThemeTiles() {
  const [dark, setDark] = useState<(typeof DARK_THEMES)[number]['id']>('umbra');

  return (
    <View style={styles.roles}>
      <ThemeTiles
        testID="kit-tiles-dark"
        label="Dark theme"
        themes={DARK_THEMES}
        value={dark}
        onChange={setDark}
      />
      <ThemeTiles
        testID="kit-tiles-light"
        label="Light theme, disabled with an error"
        themes={LIGHT_THEMES}
        value="aphelion"
        onChange={noop}
        disabled
        error="Choose a theme."
      />
    </View>
  );
}

function ProfileAvatar() {
  const showToast = useToast();
  const [avatarStyle, setAvatarStyle] = useState<DiceBearStyle>(DEFAULT_DICEBEAR_STYLE);

  return (
    <View style={styles.roles}>
      <AvatarSection
        avatarUrl=""
        displayName="Ada Lovelace"
        email="ada@example.com"
        avatarStyle={avatarStyle}
        onSelectStyle={setAvatarStyle}
        onRegenerate={() => showToast({ message: 'Draws a new avatar' })}
        error="Disallowed avatar URL"
      />
    </View>
  );
}

function ProfilePreferences() {
  const [displayName, setDisplayName] = useState('Ada Lovelace');
  const [locale, setLocale] = useState('it-IT');
  const [timezone, setTimezone] = useState('Europe/Rome');
  const [unitSystem, setUnitSystem] = useState<'metric' | 'imperial'>('metric');
  const [workoutTarget, setWorkoutTarget] = useState('20');
  const [stepTarget, setStepTarget] = useState('10000');

  return (
    <View style={styles.roles}>
      <PreferencesSection
        displayName={displayName}
        setDisplayName={setDisplayName}
        locale={locale}
        setLocale={setLocale}
        timezone={timezone}
        setTimezone={setTimezone}
        unitSystem={unitSystem}
        setUnitSystem={setUnitSystem}
        workoutTarget={workoutTarget}
        setWorkoutTarget={setWorkoutTarget}
        stepTarget={stepTarget}
        setStepTarget={setStepTarget}
        fieldErrors={{ weekly_workout_target: 'Enter a whole number from 1 to 14.' }}
      />
    </View>
  );
}

/** Stands still, so the kit runs no clock. */
function Rest() {
  const [rest, setRest] = useState({ remaining: 72, total: REST_SECONDS });

  return (
    <View style={styles.roles}>
      <RestTimer
        testID="kit-rest-timer"
        {...rest}
        onExtend={() =>
          setRest(({ remaining, total }) => ({
            remaining: remaining + REST_EXTENSION_SECONDS,
            total: Math.max(total, remaining + REST_EXTENSION_SECONDS),
          }))
        }
        onSkip={() => setRest({ remaining: 0, total: REST_SECONDS })}
      />
      <Button
        testID="kit-rest-timer-start"
        variant="secondary"
        label="Start rest"
        onPress={() => setRest({ remaining: REST_SECONDS, total: REST_SECONDS })}
      />
      {/* No section of its own: it shares the rest timer one. */}
      <LiveWorkoutSample />
    </View>
  );
}

/** Closed until asked for, like the editor views, so the clock runs only while it is open. */
function LiveWorkoutSample() {
  const [open, setOpen] = useState(false);

  return (
    <View style={styles.buttons}>
      <Button
        testID="kit-live-workout-toggle"
        variant="secondary"
        label={open ? 'Hide live workout view' : 'Show live workout view'}
        onPress={() => setOpen(!open)}
      />
      {open ? <LiveWorkoutPreview /> : null}
    </View>
  );
}

function LiveWorkoutPreview() {
  const showToast = useToast();
  const start = () =>
    startLiveWorkout(
      {
        unitSystem: 'metric',
        template: {
          ...KIT_TEMPLATE_DRAFT,
          id: 'kit-template',
          created_at: '2026-12-25T08:00:00Z',
          updated_at: '2026-12-25T08:00:00Z',
        },
      },
      Date.now(),
    );
  const [workout, setWorkout] = useState(start);

  return (
    <View style={styles.editorSample}>
      <LiveWorkoutView
        testID="kit-live-workout"
        workout={workout}
        onChange={setWorkout}
        // The kit saves nothing over the network.
        onFinish={async (payload) => showToast({ message: `${payload.title} saved` })}
        onDiscard={() => setWorkout(start())}
        onBack={() => showToast({ message: 'Leaves the workout' })}
        loadExercises={loadKitExercises}
        createExercise={createKitExercise}
      />
    </View>
  );
}

const SECTIONS: readonly { title: string; description: string; Body: ComponentType }[] = [
  {
    title: 'Sky',
    description:
      'Dark: deep space with a thin dawn below the horizon. Light: the sky at dawn with a daytime moon.',
    Body: SkySwatches,
  },
  {
    title: 'Sky background',
    description:
      'Fills a screen behind its content. Dark themes add 64 fixed stars, light themes add none.',
    Body: SkyScene,
  },
  {
    title: 'Spectrum',
    description:
      'Data colors come from real stars and nebulae, one per meaning. A name always goes with the color.',
    Body: SpectrumStars,
  },
  {
    title: 'Typography',
    description:
      'Geologica. Light weights for large numbers, medium for actions. Figures are always tabular.',
    Body: TypeRoles,
  },
  {
    title: 'Icons',
    description: 'One thin stroked path each. Hidden from screen readers unless it has a label.',
    Body: Icons,
  },
  {
    title: 'Button',
    description:
      'A pill in four variants and three sizes. Small is drawn at 36 and touched at 44. Loading keeps the width.',
    Body: Buttons,
  },
  {
    title: 'Icon button',
    description: 'A circle of 44 with one icon. Its name says the action and its object.',
    Body: IconButtons,
  },
  {
    title: 'Text field',
    description:
      'Label above, radius 14, a 1px edge. The error takes the place of the hint and is linked to the field.',
    Body: TextFields,
  },
  {
    title: 'Select field',
    description: 'One value from a long list, chosen in a bottom sheet with a filter.',
    Body: SelectFields,
  },
  {
    title: 'Stepper',
    description:
      'One tap is one step, holding repeats. The number can be typed, with a comma or a point.',
    Body: Steppers,
  },
  {
    title: 'Chips',
    description: 'A row of pills with one selected. The selected chip is lit.',
    Body: Chips,
  },
  {
    title: 'Segmented control',
    description: 'Two to four equal segments in one pill. The selection slides to the choice.',
    Body: Segments,
  },
  {
    title: 'Dialog',
    description: 'Only for actions that lose data. The safe action comes first.',
    Body: Dialogs,
  },
  {
    title: 'Bottom sheet',
    description: 'Closes by dragging the handle, the backdrop, Back, or Escape. Centered from 960px.',
    Body: Sheets,
  },
  {
    title: 'Toast',
    description:
      'One at a time, for four seconds, announced politely. It stays while it has focus.',
    Body: Toasts,
  },
  {
    title: 'Skeleton',
    description: 'Shapes of the coming content. Static, with no shimmer.',
    Body: Skeletons,
  },
  {
    title: 'Load error',
    description: 'Takes the place of what failed to load and is announced politely.',
    Body: LoadErrors,
  },
  {
    title: 'Form error',
    description: 'One announced sentence for an error of the whole form, above the main action.',
    Body: FormErrors,
  },
  {
    title: 'Text link',
    description: 'Underlined, in ink, for a move to another screen.',
    Body: TextLinks,
  },
  {
    title: 'Avatar',
    description:
      'A circle with a picture, or initials while it loads, when it fails, or without one.',
    Body: Avatars,
  },
  {
    title: 'Day planet',
    description:
      'The lit area is the share of the calorie target. A ring leaves once when it reaches 90%.',
    Body: Planet,
  },
  {
    title: 'Macro orbits',
    description:
      'One moon per macro on the front half. Choose a moon or a name to make it the main number.',
    Body: Macros,
  },
  {
    title: 'Set stars',
    description:
      'One node per set, grouped by exercise. Height is its volume. A completed set becomes a star.',
    Body: Stars,
  },
  {
    title: 'Exercise trend',
    description:
      'One point per session, records as stars. Tap, drag sideways, or use the arrow keys.',
    Body: Trend,
  },
  {
    title: 'Moon phases',
    description:
      'The lit area is the daily score. Today has a ring, a day to come is dashed, no score is empty.',
    Body: Moons,
  },
  {
    title: 'Access screen',
    description:
      'Logo, drawing, title, and sentence on a screen centered from 960px. The crescent is decorative.',
    Body: AuthScreenSample,
  },
  {
    title: 'Empty state',
    description: 'The Horizon Ring empty-state figure. Says what is missing and how to add it.',
    Body: Empty,
  },
  {
    title: 'Logo',
    description: 'A four-point star in ink, with or without the wordmark.',
    Body: Logos,
  },
  {
    title: 'Dock',
    description:
      'Four sections and one action: the current dock, then proposals A, B, and C to choose from.',
    Body: Docks,
  },
  {
    title: 'Quick log sheet',
    description:
      'Food or a workout, opened once the sheet has closed. Food takes the meal that fits the hour.',
    Body: QuickLog,
  },
  {
    title: 'Active workout pill',
    description:
      'The ring shows the rest left, or the sets done without one. The name gives way to the time.',
    Body: Pills,
  },
  {
    title: 'Screen',
    description:
      'Sky, safe areas, and one scroll. One column; from 960px the side content is a second one.',
    Body: ScreenSample,
  },
  {
    title: 'Home day',
    description:
      'Calories left or over, with a moon and a cell per macro. Choose one to make it the main number.',
    Body: Day,
  },
  {
    title: 'Home meals',
    description:
      'The four meals of today with foods and calories. Each has its own button to add food.',
    Body: Meals,
  },
  {
    title: 'Home workout',
    description:
      'The template used least recently, with a star per set, or what was done today.',
    Body: HomeWorkout,
  },
  {
    title: 'Home week',
    description:
      'The alignment score with a moon per day, then the training totals. Choose a day to read it.',
    Body: Week,
  },
  {
    title: 'Briefing score',
    description:
      'The weekly score, its change, and the pillar weights, or what to log in a week without one.',
    Body: BriefingScore,
  },
  {
    title: 'Briefing pillars',
    description:
      'The score and details of the three pillars, or the action that fills what is missing.',
    Body: BriefingPillars,
  },
  {
    title: 'Briefing days',
    description:
      'A moon per day, then the chosen day with its links. A day to come has a text and no links.',
    Body: BriefingDays,
  },
  {
    title: 'Briefing targets',
    description: 'The sheet with the two weekly targets. Here it saves nothing.',
    Body: BriefingTargets,
  },
  {
    title: 'Log food',
    description: 'The diary day, and the sheets to log and edit a food. Here they save nothing.',
    Body: LogFood,
  },
  {
    title: 'Apply saved meal',
    description:
      'The sheet for applying a saved meal, and the saved meals list. Here they save nothing.',
    Body: ApplySavedMeal,
  },
  {
    title: 'Food lookup',
    description:
      'Search, barcode lookup, Custom Foods, and Open Food Facts results kept independent.',
    Body: FoodLookup,
  },
  {
    title: 'Custom food form',
    description: 'The fields of a private food, per 100 g, and the list. Here they save nothing.',
    Body: CustomFoodForm,
  },
  {
    title: 'Saved meal food picker',
    description: 'The sheet for adding a food to a saved meal. Here it searches sample foods.',
    Body: SavedMealFoodPicker,
  },
  {
    title: 'Saved meal items',
    description: 'Live macro totals and the foods of a saved meal, with reorder and remove.',
    Body: SavedMealItems,
  },
  {
    title: 'Saved meal editor',
    description: 'The whole create and edit form of a saved meal. Here it saves nothing.',
    Body: SavedMealEditorPreview,
  },
  {
    title: 'Exercise artwork',
    description: 'The drawing of an exercise, in ink only. A custom exercise has a simple glyph.',
    Body: Artworks,
  },
  {
    title: 'Custom exercise',
    description: 'The sheet to create or edit a custom exercise. Here it saves nothing.',
    Body: CustomExercise,
  },
  {
    title: 'Exercise picker',
    description: 'The sheet to search and add an exercise. Here it loads samples and saves nothing.',
    Body: ExercisePicker,
  },
  {
    title: 'Exercise history',
    description: 'The sessions of one exercise, newest first. Here it loads samples.',
    Body: ExerciseHistory,
  },
  {
    title: 'Template exercise block',
    description: 'The target sets of one exercise in the template editor. Here it saves nothing.',
    Body: TemplateBlocks,
  },
  {
    title: 'Workout exercise block',
    description:
      'The sets of one exercise, with optional RPE and check-off. Here it saves nothing.',
    Body: WorkoutBlocks,
  },
  {
    title: 'Workout history',
    description: 'Sessions and External Activities with their set stars. Here it loads samples.',
    Body: WorkoutHistory,
  },
  {
    title: 'Workout templates',
    description: 'The saved templates, each ready to start. Here it loads samples.',
    Body: WorkoutTemplates,
  },
  {
    title: 'Import status',
    description:
      'A Samsung Health import: progress by category and overall, its notes, errors, and counts.',
    Body: ImportStates,
  },
  {
    title: 'Theme tiles',
    description: 'The themes of one scheme, each with its sky and light. Here it saves nothing.',
    Body: ProfileThemeTiles,
  },
  {
    title: 'Avatar section',
    description: 'The account and its avatar choice. Here it draws initials only.',
    Body: ProfileAvatar,
  },
  {
    title: 'Preferences section',
    description: 'Name, region, units, and targets. Here it saves nothing.',
    Body: ProfilePreferences,
  },
  {
    title: 'Rest timer',
    description: 'The countdown under a completed set, to extend or skip. Here the time stands still.',
    Body: Rest,
  },
  {
    title: 'Meal figures',
    description:
      'Static Hairline figures for the four meals at 32, 48, and 80px. Switch themes above to compare.',
    Body: MealFigures,
  },
  {
    title: 'Muscle figures',
    description:
      'Static Hairline training objects for the eight muscle groups at 32, 48, and 80px. Switch themes above to compare.',
    Body: MuscleFigures,
  },
  {
    title: 'Empty figures',
    description:
      'Static Hairline figures for empty states and photoless food thumbnails. Switch themes above to compare.',
    Body: EmptyFigures,
  },
];

export function KitScreen() {
  const { palette } = useTheme().firstLight;
  const { width } = useWindowDimensions();
  const margin = width >= BREAKPOINTS.wide ? SCREEN_MARGIN.wide : SCREEN_MARGIN.phone;

  return (
    <View testID="kit-screen" style={[styles.screen, { backgroundColor: palette.sky }]}>
      <Sky testID="kit-backdrop" />
      <SafeAreaView style={styles.screen}>
        <ScrollView
          testID="kit-scroll"
          // A first tap on a button, such as "clear", is not spent on closing the keyboard.
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.content, { paddingHorizontal: margin }]}
        >
          <View style={styles.column}>
            <View style={styles.block}>
              <Text accessibilityRole="header" style={[TYPE_ROLES.display, { color: palette.ink }]}>
                Light is what you have done
              </Text>
              <Text style={[TYPE_ROLES.body, { color: palette.inkSecondary }]}>
                Shadow is what is left. First Light design system kit, development builds only.
              </Text>
            </View>
            <ThemePicker />
            {SECTIONS.map(({ title, description, Body }) => (
              <View key={title} style={styles.block}>
                <Text accessibilityRole="header" style={[TYPE_ROLES.heading, { color: palette.ink }]}>
                  {title}
                </Text>
                <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>
                  {description}
                </Text>
                <Body />
              </View>
            ))}
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const STAR_SIZE = 72;

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    paddingVertical: SPACING.xxl,
  },
  column: {
    width: '100%',
    maxWidth: LAYOUT.phoneMaxWidth,
    alignSelf: 'center',
    gap: SPACING.xxxl,
  },
  block: {
    gap: SPACING.sm,
  },
  themes: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  theme: {
    minHeight: MIN_TOUCH_TARGET,
    minWidth: MIN_TOUCH_TARGET,
    paddingHorizontal: SPACING.lg,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADIUS.pill,
    borderWidth: LINE_WIDTH,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: SPACING.lg,
    paddingTop: SPACING.sm,
  },
  skyCell: {
    width: '25%',
    paddingRight: SPACING.md,
    gap: SPACING.sm,
  },
  skyChip: {
    height: 84,
    borderRadius: RADIUS.control,
    borderWidth: LINE_WIDTH,
  },
  screenSample: {
    height: 264,
    overflow: 'hidden',
    borderRadius: RADIUS.card,
    borderWidth: LINE_WIDTH,
  },
  authSample: {
    height: 560,
    overflow: 'hidden',
    borderRadius: RADIUS.card,
    borderWidth: LINE_WIDTH,
  },
  // Taller than the left dock, so the full-height bar of proposal C shows.
  leftDockSample: {
    height: 480,
    flexDirection: 'row',
  },
  // A fixed height, as for the screen sample: the editor scrolls inside it.
  editorSample: {
    width: '100%',
    height: 640,
  },
  skyScene: {
    height: 264,
    overflow: 'hidden',
    borderRadius: RADIUS.card,
    borderWidth: LINE_WIDTH,
  },
  starCell: {
    width: '33.33%',
    paddingRight: SPACING.sm,
  },
  star: {
    width: STAR_SIZE,
    height: STAR_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  starGlow: {
    ...StyleSheet.absoluteFill,
    borderRadius: RADIUS.pill,
    opacity: 0.14,
  },
  starCore: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    borderRadius: RADIUS.pill,
  },
  moonCell: {
    width: '25%',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  iconCell: {
    width: '20%',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  figureCell: {
    width: '25%',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  emptyFigureCell: {
    width: '50%',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: SPACING.xs,
  },
  buttons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.md,
  },
  skeleton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.lg,
    paddingTop: SPACING.sm,
  },
  skeletonLines: {
    flex: 1,
    gap: SPACING.md,
  },
  fullWidth: {
    width: '100%',
  },
  roles: {
    gap: SPACING.lg,
    paddingTop: SPACING.sm,
  },
});
