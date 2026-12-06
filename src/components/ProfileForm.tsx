import { createThemedStyles, useTheme } from '../themeContext';
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { nextProfileColor } from '../db/profileMigration';
import { useProfileStore } from '../store/profileStore';
import { fonts, radii, spacing } from '../theme';
import { isValidHeightCm, type Gender, type ProfileRecord, type UserProfile } from '../types';
import { estimateMaxHr, isValidMaxHr, MAX_MAX_HR, MIN_MAX_HR } from '../utils/heartRateZones';
import { GradientButton } from './GradientButton';
import { SectionCard } from './SectionCard';

const FIELDS = {
  name: { label: 'Имя', placeholder: 'Например, Настя', keyboardType: 'default' },
  weight: { label: 'Вес, кг', placeholder: '70', keyboardType: 'decimal-pad' },
  height: { label: 'Рост, см', placeholder: '175', keyboardType: 'decimal-pad' },
  age: { label: 'Возраст, лет', placeholder: '35', keyboardType: 'number-pad' },
  maxHr: { label: 'Макс. пульс, уд/мин', placeholder: '180', keyboardType: 'number-pad' },
} as const;

type Field = keyof typeof FIELDS;
type Draft = Record<Field, string> & { gender: Gender | null };

interface Props {
  /** Вызывается после успешного сохранения на первом запуске. */
  onComplete?: () => void;
  /** Создаёт ещё один профиль (с пустой формой), а не правит активный. */
  createNew?: boolean;
}

/** Самое длинное имя профиля: дальше не помещается в карточку выбора. */
const MAX_NAME_LENGTH = 20;

/** Заполняет поля из локального профиля, включая профили предыдущих версий. */
function draftFromProfile(profile: (UserProfile & Partial<Pick<ProfileRecord, 'name'>>) | null): Draft {
  return {
    name: profile?.name ?? '',
    weight: profile ? String(profile.weightKg) : '',
    height: profile?.heightCm === undefined ? '' : String(profile.heightCm),
    age: profile ? String(profile.age) : '',
    maxHr: profile?.maxHrBpm === undefined ? '' : String(profile.maxHrBpm),
    gender: profile?.gender ?? null,
  };
}

/** Общая форма профиля. При первом запуске сохраняется кнопкой, в настройках по уходу из поля. */
export function ProfileForm({ onComplete, createNew = false }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const onboarding = onComplete !== undefined;
  const activeProfile = useProfileStore((state) => state.profile);
  const activeId = useProfileStore((state) => state.activeId);
  const profiles = useProfileStore((state) => state.profiles);
  const updateProfile = useProfileStore((state) => state.updateProfile);
  const createProfile = useProfileStore((state) => state.createProfile);
  const updateProfileById = useProfileStore((state) => state.updateProfileById);
  const switchProfile = useProfileStore((state) => state.switchProfile);
  /** Профиль, уже созданный этой формой: повторное нажатие после сбоя правит его, а не плодит копии. */
  const createdId = useRef<number | null>(null);
  /** Черновик хранит ввод сразу и обновляет видимые значения полей. */
  const activeRecord = profiles.find((p) => p.id === activeId) ?? null;
  const profile = activeRecord ?? activeProfile;
  const [draft, setDraft] = useState<Draft>(() => draftFromProfile(createNew ? null : profile));
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [focusedField, setFocusedField] = useState<Field | null>(null);
  /** Ссылки нужны для фокуса на первом ошибочном поле и сами не влияют на отрисовку. */
  const inputs = useRef<Partial<Record<Field, TextInput | null>>>({});
  /** Отмечает первое чтение профиля, чтобы ответы автосохранения не затирали ввод. */
  const profileLoaded = useRef(profile !== null || createNew);

  useEffect(() => {
    if (!profile || profileLoaded.current) return;
    profileLoaded.current = true;
    const stored = draftFromProfile(profile);
    setDraft((current) => ({
      name: current.name || stored.name,
      weight: current.weight || stored.weight,
      height: current.height || stored.height,
      age: current.age || stored.age,
      maxHr: current.maxHr || stored.maxHr,
      gender: current.gender ?? stored.gender,
    }));
  }, [profile]);

  const gender = draft.gender ?? (onboarding ? null : 'male');
  const name = draft.name.trim();
  const ownId = onboarding ? createdId.current : activeId;
  const nameTaken = profiles.some((p) => p.id !== ownId && p.name.toLowerCase() === name.toLowerCase());
  const nameError = name === '' ? 'Введите имя.' : nameTaken ? 'Такое имя уже есть.' : undefined;
  const weight = Number(draft.weight.trim().replace(',', '.'));
  const height = Number(draft.height.trim().replace(',', '.'));
  const age = Number(draft.age);
  const maxHr = draft.maxHr.trim() === '' ? undefined : Number(draft.maxHr);
  const weightValid = weight > 0 && weight < 300;
  const heightValid = isValidHeightCm(height) || (!onboarding && !draft.height.trim());
  const ageValid = age > 0 && age < 120;
  const maxHrInvalid = maxHr !== undefined && !isValidMaxHr(maxHr);
  const readyToSave = weightValid && heightValid && ageValid && nameError === undefined;
  const estimatedMaxHr = ageValid && gender ? estimateMaxHr(age, gender) : null;
  const formula = estimatedMaxHr === null
    ? 'По формуле от возраста и пола.'
    : `По формуле от возраста и пола: ${estimatedMaxHr} уд/мин.`;
  const maxHrError = `Введите целое число от ${MIN_MAX_HR} до ${MAX_MAX_HR}.`;
  const errors = {
    name: nameError,
    weight: weightValid ? undefined : 'Введите вес больше нуля и меньше 300 кг.',
    height: heightValid ? undefined : 'Введите рост в сантиметрах.',
    age: ageValid ? undefined : 'Введите возраст от 1 до 119 лет.',
    maxHr: maxHrInvalid ? maxHrError : undefined,
  };

  /** Сохраняет только заполненный профиль и сообщает об ошибке записи на телефоне. */
  async function persistProfile(nextGender = gender): Promise<boolean> {
    if (!readyToSave || nextGender === null) return false;
    setSaveError(false);
    try {
      const params = {
        weightKg: weight,
        ...(isValidHeightCm(height) ? { heightCm: height } : {}),
        age,
        gender: nextGender,
        ...(isValidMaxHr(maxHr) ? { maxHrBpm: maxHr } : {}),
      };
      if (!onboarding) {
        if (activeRecord) await updateProfileById({ ...activeRecord, ...params, name });
        else await updateProfile(params);
      } else if (createdId.current !== null) {
        const existing = useProfileStore.getState().profiles.find((p) => p.id === createdId.current);
        if (existing) await updateProfileById({ ...existing, ...params, name });
        await switchProfile(createdId.current);
      } else {
        const created = await createProfile({
          ...params,
          name,
          color: nextProfileColor(profiles.map((p) => p.color)),
        });
        createdId.current = created.id;
        await switchProfile(created.id);
      }
      return true;
    } catch {
      setSaveError(true);
      return false;
    }
  }

  /** Первый запуск продолжается после сохранения в SQLite. */
  async function handleSubmit() {
    if (saving) return;
    setSubmitted(true);
    const firstInvalid = (Object.keys(FIELDS) as Field[]).find((field) => errors[field] !== undefined);
    if (firstInvalid || gender === null) {
      if (firstInvalid) inputs.current[firstInvalid]?.focus();
      return;
    }
    Keyboard.dismiss();
    setSaving(true);
    const saved = await persistProfile();
    setSaving(false);
    if (saved) onComplete?.();
  }

  /** Поля в настройках сохраняются по мере ввода, как и в прежней форме. */
  function handleBlur(field: Field) {
    setFocusedField((current) => current === field ? null : current);
    if (!onboarding) void persistProfile();
  }

  /** Выбор пола обновляет подсказку пульса и сохраняется сразу в настройках. */
  function handleGenderChange(next: Gender) {
    setDraft((current) => ({ ...current, gender: next }));
    if (!onboarding) void persistProfile(next);
  }

  /** Рисует видимую подпись, поле ввода и сообщение о его состоянии. */
  function renderField(field: Field) {
    const { label, placeholder, keyboardType } = FIELDS[field];
    const optional = field === 'maxHr';
    const sideBySide = field === 'weight' || field === 'height';
    const touched = submitted || (!onboarding && (field === 'name' || draft[field].trim() !== ''));
    const error = touched ? errors[field] : undefined;
    let hint = error;
    if (optional && !error) {
      hint = isValidMaxHr(maxHr) ? 'Зоны пульса рассчитываются по этому значению.' : formula;
    } else if (optional && error && !onboarding) {
      hint = `${error} ${formula}`;
    }
    return (
      <View style={[styles.field, sideBySide && styles.rowField]}>
        <Text style={styles.label}>
          {label}
          {optional ? <Text style={styles.optional}> · необязательно</Text> : null}
        </Text>
        <TextInput
          ref={(input) => { inputs.current[field] = input; }}
          accessibilityLabel={optional ? `${label}, необязательно` : label}
          accessibilityHint={hint}
          style={[styles.input, focusedField === field && styles.inputFocused, error && styles.inputError]}
          value={draft[field]}
          onChangeText={(text) => setDraft((current) => ({ ...current, [field]: text }))}
          onFocus={() => setFocusedField(field)}
          onBlur={() => handleBlur(field)}
          editable={!saving}
          keyboardType={keyboardType}
          autoCapitalize={field === 'name' ? 'words' : undefined}
          maxLength={field === 'name' ? MAX_NAME_LENGTH : undefined}
          placeholder={placeholder}
          placeholderTextColor={colors.textMuted}
        />
        {hint ? (
          <Text accessibilityLiveRegion={error ? 'polite' : 'none'} style={[styles.hint, error ? styles.error : null]}>
            {hint}
          </Text>
        ) : null}
      </View>
    );
  }

  return (
    <View style={styles.form}>
      <SectionCard
        label={onboarding ? undefined : '1. ЛИЧНЫЙ ПРОФИЛЬ'}
        variant={!onboarding && profile && readyToSave ? 'complete' : 'plain'}
      >
        {renderField('name')}
        <View style={styles.row}>
          {renderField('weight')}
          {renderField('height')}
        </View>
        {renderField('age')}
        <View style={styles.field}>
          <Text style={styles.label}>Пол</Text>
          <View style={styles.row}>
            {(['male', 'female'] as const).map((value) => {
              const checked = gender === value;
              return (
                <TouchableOpacity
                  key={value}
                  accessibilityRole="radio"
                  accessibilityState={{ checked, disabled: saving }}
                  style={[styles.segment, checked ? styles.selected : null]}
                  disabled={saving}
                  onPress={() => handleGenderChange(value)}
                >
                  {checked ? <Ionicons accessible={false} name="checkmark" size={16} color={colors.accentStart} /> : null}
                  <Text style={styles.segmentLabel}>{value === 'male' ? 'Мужской' : 'Женский'}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {submitted && gender === null ? (
            <Text accessibilityLiveRegion="polite" style={[styles.hint, styles.error]}>Выберите пол.</Text>
          ) : null}
        </View>
        {renderField('maxHr')}
        {saveError ? (
          <Text accessibilityLiveRegion="polite" style={[styles.hint, styles.error]}>
            Не удалось сохранить профиль. Попробуйте ещё раз.
          </Text>
        ) : null}
      </SectionCard>
      {onboarding ? <GradientButton label="Сохранить профиль" onPress={handleSubmit} loading={saving} /> : null}
    </View>
  );
}

const useStyles = createThemedStyles((colors) => StyleSheet.create({
  form: { gap: spacing.lg },
  row: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  field: {
    gap: spacing.xs + 2,
  },
  rowField: { flex: 1 },
  label: {
    color: colors.textSecondary,
    fontFamily: fonts.bold,
    fontSize: 13,
  },
  optional: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
  },
  input: {
    minHeight: 48,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radii.button,
    borderWidth: 1,
    borderColor: 'transparent',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    color: colors.textPrimary,
    fontFamily: fonts.semibold,
    fontSize: 16,
  },
  inputFocused: { borderColor: colors.accentStart },
  inputError: { borderColor: colors.amber },
  hint: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 17,
  },
  error: { color: colors.amber },
  segment: {
    flex: 1,
    minHeight: 48,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.xs,
    padding: spacing.sm,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radii.button,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  selected: { borderColor: colors.accentStart },
  segmentLabel: {
    flexShrink: 1,
    textAlign: 'center',
    color: colors.textPrimary,
    fontFamily: fonts.semibold,
    fontSize: 14,
  },
}));
