/**
 * The awakening scenes. One focus per scene, large tappable type, no step
 * dots — the Core's slow growth is the progress. Everything the user chooses
 * is persisted before the scene advances, so process death resumes mid-flow.
 */
import React, { useEffect, useRef, useState } from 'react';
import { AppState, KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { colors } from '@/theme/colors';
import { spacing } from '@/theme/spacing';
import { radii } from '@/theme/radii';
import { Text } from '@/ui/Text';
import { Button } from '@/ui/Button';
import { Input } from '@/ui/Input';
import { Segmented, Switch } from '@/ui/Switch';
import { haptics } from '@/ui/haptics';
import {
  changeMode,
  changePersona,
  isClockTime,
  readSchedule,
  writeSchedule,
  type ScheduleSettings,
} from '@/services/appSettings';
import { finalizeAwakening, type AwakeningDraft } from '@/services/onboarding';
import { hydrateFromDatabase } from '@/state/hydrate';
import type { SqlDatabase } from '@/data/db/driver';
import {
  ASSESSMENT_QUESTIONS,
  MODE_LOCK_LINE,
  MODE_OPTIONS,
  PERSONA_OPTIONS,
  type PermissionScene as PermissionSpec,
} from './content';
import {
  readPermissions,
  recheckPermission,
  requestPermission,
  writePermission,
  type PermissionState,
} from '@/services/permissions';
import {
  batteryAdapter,
  healthAdapter,
  notificationAdapter,
  usageAccessAdapter,
} from '@/services/permissionAdapters';
import { reconcileNotifications, setupNotificationChannels } from '@/services/notifications';
import { syncAutoRunWorker } from '@/services/autoRunTask';
import { logger } from '@/services/logger';
import { BackButton, SceneScaffold, coreSizeFor } from './scaffold';

export interface SceneProps {
  db: SqlDatabase;
  draft: AwakeningDraft;
  patch: (patch: Partial<Omit<AwakeningDraft, 'version'>>) => void;
  goTo: (step: number) => void;
  back: () => void;
  step: number;
  total: number;
}

/* ------------------------------------------------------------------ */
/* Shared bits                                                        */
/* ------------------------------------------------------------------ */

function ChoicePill({
  label,
  selected,
  onPress,
  testID,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      testID={testID}
      style={({ pressed }) => [
        styles.pill,
        selected && styles.pillSelected,
        pressed && styles.pillPressed,
      ]}
    >
      <Text
        variant="body"
        tone={selected ? 'ink' : 'primary'}
        style={styles.pillText}
        numberOfLines={2}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function Eyebrow({ children }: { children: string }) {
  return (
    <Text variant="caption" tone="quiet" style={styles.eyebrow}>
      {children}
    </Text>
  );
}

/* ------------------------------------------------------------------ */
/* Opening                                                            */
/* ------------------------------------------------------------------ */

export function OpeningScene({ goTo, step, total }: SceneProps) {
  return (
    <SceneScaffold
      coreSize={coreSizeFor(step, total)}
      coreState="idle"
      bottom={<Button label="Begin" onPress={() => goTo(step + 1)} testID="awakening-begin" />}
    >
      <Text variant="displayL" tone="primary" style={styles.centerText} accessibilityRole="header">
        Something woke up.
      </Text>
      <Text variant="bodyL" tone="secondary" style={styles.centerText}>
        It has watched you scroll, sleep and stall. It is not here to judge you. It is here to aim
        you.
      </Text>
    </SceneScaffold>
  );
}

/* ------------------------------------------------------------------ */
/* Assessment                                                         */
/* ------------------------------------------------------------------ */

export function AssessmentScene({ draft, patch, goTo, back, step, total }: SceneProps) {
  const index = step - 1;
  const question = ASSESSMENT_QUESTIONS[index];
  const coreSize = coreSizeFor(step, total);

  if (!question) {
    // Defensive: an out-of-range step should never wedge the flow.
    return (
      <SceneScaffold onBack={back} coreSize={coreSize}>
        <Button label="Continue" onPress={() => goTo(step + 1)} />
      </SceneScaffold>
    );
  }

  const answer = draft.answers[question.prompt] ?? '';
  const commit = (value: string) => {
    patch({ answers: { ...draft.answers, [question.prompt]: value } });
  };
  const advance = () => goTo(step + 1);
  const commitAndAdvance = (value: string) => {
    haptics.select();
    patch({ answers: { ...draft.answers, [question.prompt]: value }, step: step + 1 });
  };

  return (
    <SceneScaffold
      onBack={back}
      coreSize={coreSize}
      bottom={
        question.kind === 'text' ? (
          <Button
            label="Continue"
            onPress={advance}
            disabled={answer.trim().length === 0}
            testID="assessment-continue"
          />
        ) : undefined
      }
    >
      <Eyebrow>{`Question ${index + 1} of ${ASSESSMENT_QUESTIONS.length}`}</Eyebrow>
      <Text variant="displayM" tone="primary" style={styles.centerText} accessibilityRole="header">
        {question.prompt}
      </Text>
      {question.kind === 'choice' ? (
        <View style={styles.choiceList}>
          {question.options?.map((option) => (
            <ChoicePill
              key={option}
              label={option}
              selected={answer === option}
              onPress={() => commitAndAdvance(option)}
              testID={`assessment-option-${option}`}
            />
          ))}
        </View>
      ) : (
        <Input
          label={question.placeholder ?? 'Answer'}
          value={answer}
          onChangeText={commit}
          autoFocus
          maxLength={600}
          multiline
          containerStyle={styles.answerInput}
          testID="assessment-answer"
        />
      )}
    </SceneScaffold>
  );
}

/* ------------------------------------------------------------------ */
/* The letter — the one bone page                                     */
/* ------------------------------------------------------------------ */

export function LetterScene({ draft, patch, goTo, back, step }: SceneProps) {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState(draft.letter);
  const next = step + 1;

  const update = (value: string) => {
    setText(value);
    // Persist on every keystroke: the letter must survive backgrounding.
    patch({ letter: value });
  };

  return (
    <KeyboardAvoidingView
      style={[
        styles.letterRoot,
        { paddingTop: insets.top, paddingBottom: insets.bottom + spacing.lg },
      ]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <StatusBar style="dark" />
      <View style={styles.letterTop}>
        <BackButton onBone onPress={back} />
      </View>
      <View style={styles.letterHead}>
        <Text variant="caption" tone="ink" style={styles.letterEyebrow}>
          The letter
        </Text>
        <Text variant="displayM" tone="ink" style={styles.letterTitle} accessibilityRole="header">
          Write to yourself.
        </Text>
        <Text variant="body" tone="ink" style={styles.letterSub}>
          Where you have been, where you are going. The System reads it once, then keeps it.
        </Text>
      </View>
      <Input
        variant="letter"
        label="Dear me…"
        value={text}
        onChangeText={update}
        maxLength={8000}
        containerStyle={styles.letterInput}
        testID="letter-input"
      />
      <View style={styles.letterActions}>
        <Pressable
          onPress={() => goTo(next)}
          accessibilityRole="button"
          accessibilityLabel="Skip for now"
          hitSlop={8}
          style={styles.skipInk}
          testID="letter-skip"
        >
          <Text variant="label" tone="ink" style={styles.skipInkText}>
            Skip for now
          </Text>
        </Pressable>
        <Pressable
          onPress={() => goTo(next)}
          accessibilityRole="button"
          accessibilityLabel="Continue"
          hitSlop={8}
          style={({ pressed }) => [styles.inkButton, pressed && styles.inkButtonPressed]}
          testID="letter-continue"
        >
          <Text variant="label" tone="primary">
            Continue
          </Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

/* ------------------------------------------------------------------ */
/* Goals — one or two, no more                                        */
/* ------------------------------------------------------------------ */

export function GoalsScene({ draft, patch, back, step, total }: SceneProps) {
  const [first, setFirst] = useState(draft.goals[0] ?? '');
  const [second, setSecond] = useState(draft.goals[1] ?? '');
  const coreSize = coreSizeFor(step, total);

  const persist = (a: string, b: string) => {
    patch({
      goals: [a, b]
        .map((g) => g.trim())
        .filter(Boolean)
        .slice(0, 2),
    });
  };
  const onFirst = (value: string) => {
    setFirst(value);
    persist(value, second);
  };
  const onSecond = (value: string) => {
    setSecond(value);
    persist(first, value);
  };
  const onContinue = () => {
    patch({ goals: [first.trim(), second.trim()].filter(Boolean).slice(0, 2), step: step + 1 });
  };

  return (
    <SceneScaffold
      onBack={back}
      coreSize={coreSize}
      bottom={
        <Button
          label="Continue"
          onPress={onContinue}
          disabled={first.trim().length === 0}
          testID="goals-continue"
        />
      }
    >
      <Eyebrow>Goals</Eyebrow>
      <Text variant="displayM" tone="primary" style={styles.centerText} accessibilityRole="header">
        What should change?
      </Text>
      <Text variant="body" tone="secondary" style={styles.centerText}>
        One or two things. The first plan is built around these.
      </Text>
      <View style={styles.fieldStack}>
        <Input
          label="The first change"
          value={first}
          onChangeText={onFirst}
          maxLength={160}
          autoFocus
          testID="goal-1"
        />
        <Input
          label="One more (optional)"
          value={second}
          onChangeText={onSecond}
          maxLength={160}
          testID="goal-2"
        />
      </View>
    </SceneScaffold>
  );
}

/* ------------------------------------------------------------------ */
/* Mode                                                               */
/* ------------------------------------------------------------------ */

export function ModeScene({ db, draft, patch, goTo, back, step, total }: SceneProps) {
  const coreSize = coreSizeFor(step, total);
  const chosen = draft.mode;

  const choose = (mode: (typeof MODE_OPTIONS)[number]['value']) => {
    if (mode === chosen) return;
    haptics.select();
    const result = changeMode(db, mode);
    if (result.ok) {
      patch({ mode });
    }
  };

  return (
    <SceneScaffold
      onBack={back}
      coreSize={coreSize}
      bottom={<Button label="Continue" onPress={() => goTo(step + 1)} testID="mode-continue" />}
    >
      <Eyebrow>Intensity</Eyebrow>
      <Text variant="displayM" tone="primary" style={styles.centerText} accessibilityRole="header">
        How hard should it push?
      </Text>
      <View style={styles.optionStack}>
        {MODE_OPTIONS.map((option) => {
          const selected = option.value === chosen;
          return (
            <Pressable
              key={option.value}
              onPress={() => choose(option.value)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={option.name}
              style={({ pressed }) => [
                styles.optionCard,
                selected && styles.optionCardSelected,
                pressed && styles.optionCardPressed,
              ]}
              testID={`mode-${option.value}`}
            >
              <Text variant="title" tone={selected ? 'ink' : 'primary'}>
                {option.name}
              </Text>
              <Text variant="body" tone={selected ? 'ink' : 'secondary'}>
                {option.line}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text variant="caption" tone="quiet" style={styles.lockLine}>
        {MODE_LOCK_LINE}
      </Text>
    </SceneScaffold>
  );
}

/* ------------------------------------------------------------------ */
/* Persona                                                            */
/* ------------------------------------------------------------------ */

export function PersonaScene({ db, draft, patch, goTo, back, step, total }: SceneProps) {
  const coreSize = coreSizeFor(step, total);
  const chosen = draft.persona;

  const choose = (persona: (typeof PERSONA_OPTIONS)[number]['value']) => {
    if (persona === chosen) return;
    haptics.select();
    changePersona(db, persona);
    patch({ persona });
  };

  return (
    <SceneScaffold
      onBack={back}
      coreSize={coreSize}
      bottom={<Button label="Continue" onPress={() => goTo(step + 1)} testID="persona-continue" />}
    >
      <Eyebrow>Voice</Eyebrow>
      <Text variant="displayM" tone="primary" style={styles.centerText} accessibilityRole="header">
        Who do you want in your corner?
      </Text>
      <View style={styles.optionStack}>
        {PERSONA_OPTIONS.map((option) => {
          const selected = option.value === chosen;
          return (
            <Pressable
              key={option.value}
              onPress={() => choose(option.value)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={option.name}
              style={({ pressed }) => [
                styles.optionCard,
                selected && styles.optionCardSelected,
                pressed && styles.optionCardPressed,
              ]}
              testID={`persona-${option.value}`}
            >
              <Text variant="title" tone={selected ? 'ink' : 'primary'}>
                {option.name}
              </Text>
              <Text variant="body" tone={selected ? 'ink' : 'secondary'}>
                “{option.preview}”
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text variant="caption" tone="quiet" style={styles.lockLine}>
        Change it anytime. It applies from the next plan.
      </Text>
    </SceneScaffold>
  );
}

/* ------------------------------------------------------------------ */
/* Permissions — Sight, Awake, Voice, Body                            */
/* ------------------------------------------------------------------ */

const PERMISSION_ADAPTERS = {
  usage: usageAccessAdapter,
  battery: batteryAdapter,
  notifications: notificationAdapter,
  health: healthAdapter,
} as const;

export function PermissionScene({
  spec,
  db,
  draft,
  patch,
  goTo,
  back,
  step,
  total,
}: SceneProps & { spec: PermissionSpec }) {
  const coreSize = coreSizeFor(step, total);
  const [states, setStates] = useState(() => readPermissions(db));
  const stored = states[spec.key];
  const [busy, setBusy] = useState(false);

  const persist = (status: PermissionState) => {
    const next = writePermission(db, spec.key, status);
    setStates(next);
    patch({ permissionStates: { ...draft.permissionStates, [spec.key]: status } });
  };

  // Permission state may change in system settings while the app is away;
  // re-read it on mount. An explicit skip is respected and never overwritten.
  useEffect(() => {
    if (readPermissions(db)[spec.key] === 'skipped') return;
    let cancelled = false;
    const recheck = () => {
      void recheckPermission(db, spec.key, PERMISSION_ADAPTERS[spec.key])
        .then((next) => {
          if (cancelled) return;
          setStates((current) => ({ ...current, [spec.key]: next }));
          patch({ permissionStates: { ...draft.permissionStates, [spec.key]: next } });
        })
        .catch(() => undefined);
    };
    recheck();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') recheck();
    });
    return () => {
      cancelled = true;
      subscription.remove();
    };
    // draft is a snapshot; this effect runs only when the scene mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, spec.key]);

  const onAllow = async () => {
    setBusy(true);
    try {
      const status = await requestPermission(db, spec.key, PERMISSION_ADAPTERS[spec.key]);
      setStates((current) => ({ ...current, [spec.key]: status }));
      patch({ permissionStates: { ...draft.permissionStates, [spec.key]: status } });
    } finally {
      setBusy(false);
    }
  };

  const onSkip = () => {
    persist('skipped');
    goTo(step + 1);
  };

  const resultLine =
    stored === 'granted'
      ? 'Granted.'
      : stored === 'denied'
        ? 'Denied. It stays quiet.'
        : stored === 'unavailable'
          ? 'Not available on this device. It stays off.'
          : stored === 'skipped'
            ? 'Skipped for now.'
            : null;

  return (
    <SceneScaffold
      onBack={back}
      coreSize={coreSize}
      bottom={
        stored !== 'unknown' ? (
          <Button
            label="Continue"
            onPress={() => goTo(step + 1)}
            testID={`permission-${spec.key}-continue`}
          />
        ) : (
          <View style={styles.permissionActions}>
            <Button
              label={busy ? 'One moment' : 'Allow'}
              onPress={onAllow}
              disabled={busy}
              testID={`permission-${spec.key}-allow`}
            />
            <Pressable
              onPress={onSkip}
              accessibilityRole="button"
              hitSlop={8}
              style={styles.skipInk}
              testID={`permission-${spec.key}-skip`}
            >
              <Text variant="label" tone="secondary">
                Skip for now
              </Text>
            </Pressable>
          </View>
        )
      }
    >
      <Eyebrow>{`Unlock · ${spec.name}`}</Eyebrow>
      <Text variant="displayM" tone="primary" style={styles.centerText} accessibilityRole="header">
        {spec.title}
      </Text>
      <Text variant="body" tone="secondary" style={styles.centerText}>
        {spec.body}
      </Text>
      {resultLine ? (
        <Text
          variant="body"
          tone={stored === 'granted' ? 'sage' : 'secondary'}
          style={styles.centerText}
        >
          {resultLine}
        </Text>
      ) : null}
      <Text variant="caption" tone="quiet" style={styles.centerText}>
        Optional. The plan works without it.
      </Text>
    </SceneScaffold>
  );
}

/* ------------------------------------------------------------------ */
/* Schedule                                                           */
/* ------------------------------------------------------------------ */

interface ScheduleFields {
  completeDayTime: string;
  revealTime: string;
  boundaryHour: string;
  quietStart: string;
  quietEnd: string;
  planLength: '1' | '2';
  autoRun: boolean;
}

function parseBoundary(value: string): number | null {
  if (!/^\d{1,2}$/.test(value.trim())) return null;
  const hour = Number(value.trim());
  return Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : null;
}

function fieldsValid(f: ScheduleFields): boolean {
  return (
    isClockTime(f.completeDayTime) &&
    isClockTime(f.revealTime) &&
    isClockTime(f.quietStart) &&
    isClockTime(f.quietEnd) &&
    parseBoundary(f.boundaryHour) !== null
  );
}

export function ScheduleScene({ db, goTo, back, step, total }: SceneProps) {
  const coreSize = coreSizeFor(step, total);
  const [fields, setFields] = useState<ScheduleFields>(() => {
    const current = readSchedule(db);
    return {
      completeDayTime: current.completeDayTime,
      revealTime: current.morningRevealTime,
      boundaryHour: String(current.dayBoundaryHour),
      quietStart: current.quietHours.start,
      quietEnd: current.quietHours.end,
      planLength: String(current.planLengthDays) as '1' | '2',
      autoRun: current.autoRun,
    };
  });

  const persistSchedule = (next: ScheduleFields) => {
    const boundary = parseBoundary(next.boundaryHour);
    if (boundary === null) return;
    const nextSettings: ScheduleSettings = {
      completeDayTime: next.completeDayTime,
      planLengthDays: next.planLength === '2' ? 2 : 1,
      morningRevealTime: next.revealTime,
      dayBoundaryHour: boundary,
      quietHours: { start: next.quietStart, end: next.quietEnd },
      autoRun: next.autoRun,
    };
    try {
      writeSchedule(db, nextSettings);
    } catch {
      // Invalid intermediate states are simply not persisted.
    }
  };

  const update = (patchFields: Partial<ScheduleFields>) => {
    setFields((prev) => {
      const next = { ...prev, ...patchFields };
      if (fieldsValid(next)) {
        persistSchedule(next);
      }
      return next;
    });
  };

  const completeDayError = isClockTime(fields.completeDayTime)
    ? null
    : 'Use 24-hour time, like 21:30.';
  const revealError = isClockTime(fields.revealTime) ? null : 'Use 24-hour time, like 07:00.';
  const boundaryError =
    parseBoundary(fields.boundaryHour) !== null ? null : 'An hour from 0 to 23.';
  const quietStartError = isClockTime(fields.quietStart) ? null : 'Use 24-hour time.';
  const quietEndError = isClockTime(fields.quietEnd) ? null : 'Use 24-hour time.';
  const valid = fieldsValid(fields);

  return (
    <SceneScaffold
      onBack={back}
      coreSize={coreSize}
      bottom={
        <Button
          label="Continue"
          onPress={() => goTo(step + 1)}
          disabled={!valid}
          testID="schedule-continue"
        />
      }
    >
      <Eyebrow>The shape of days</Eyebrow>
      <Text variant="displayM" tone="primary" style={styles.centerText} accessibilityRole="header">
        When does the day open and close?
      </Text>

      <View style={styles.fieldStack}>
        <View style={styles.fieldRow}>
          <Input
            label="Complete Day at"
            value={fields.completeDayTime}
            onChangeText={(v) => update({ completeDayTime: v })}
            keyboardType="numbers-and-punctuation"
            maxLength={5}
            autoCapitalize="none"
            autoCorrect={false}
            containerStyle={styles.fieldHalf}
            testID="schedule-complete-day"
          />
          <Input
            label="Morning reveal"
            value={fields.revealTime}
            onChangeText={(v) => update({ revealTime: v })}
            keyboardType="numbers-and-punctuation"
            maxLength={5}
            autoCapitalize="none"
            autoCorrect={false}
            containerStyle={styles.fieldHalf}
            testID="schedule-reveal"
          />
        </View>
        {completeDayError ? (
          <Text variant="caption" tone="clay">
            {completeDayError}
          </Text>
        ) : null}
        {revealError ? (
          <Text variant="caption" tone="clay">
            {revealError}
          </Text>
        ) : null}

        <Input
          label="The day rolls over at"
          value={fields.boundaryHour}
          onChangeText={(v) => update({ boundaryHour: v })}
          keyboardType="number-pad"
          maxLength={2}
          containerStyle={styles.boundaryInput}
          testID="schedule-boundary"
        />
        {boundaryError ? (
          <Text variant="caption" tone="clay">
            {boundaryError}
          </Text>
        ) : null}

        <View style={styles.fieldRow}>
          <Input
            label="Quiet from"
            value={fields.quietStart}
            onChangeText={(v) => update({ quietStart: v })}
            keyboardType="numbers-and-punctuation"
            maxLength={5}
            autoCapitalize="none"
            autoCorrect={false}
            containerStyle={styles.fieldHalf}
            testID="schedule-quiet-start"
          />
          <Input
            label="Quiet until"
            value={fields.quietEnd}
            onChangeText={(v) => update({ quietEnd: v })}
            keyboardType="numbers-and-punctuation"
            maxLength={5}
            autoCapitalize="none"
            autoCorrect={false}
            containerStyle={styles.fieldHalf}
            testID="schedule-quiet-end"
          />
        </View>
        {quietStartError ? (
          <Text variant="caption" tone="clay">
            {quietStartError}
          </Text>
        ) : null}
        {quietEndError ? (
          <Text variant="caption" tone="clay">
            {quietEndError}
          </Text>
        ) : null}

        <View style={styles.settingBlock}>
          <Text variant="label" tone="secondary">
            Days per plan
          </Text>
          <Segmented
            accessibilityLabel="Days per plan"
            options={[
              { value: '1', label: 'One day' },
              { value: '2', label: 'Two days' },
            ]}
            value={fields.planLength}
            onChange={(v) => update({ planLength: v as '1' | '2' })}
          />
        </View>

        <View style={styles.settingRow}>
          <View style={styles.settingRowText}>
            <Text variant="body" tone="primary">
              Close the day on its own
            </Text>
            <Text variant="caption" tone="quiet">
              At Complete Day time. Best effort — the phone decides.
            </Text>
          </View>
          <Switch
            value={fields.autoRun}
            onValueChange={(v) => update({ autoRun: v })}
            accessibilityLabel="Close the day automatically"
          />
        </View>
      </View>
    </SceneScaffold>
  );
}

/* ------------------------------------------------------------------ */
/* Final — the planning pulse                                         */
/* ------------------------------------------------------------------ */

export function FinalScene({ db, back }: SceneProps) {
  const router = useRouter();
  const [status, setStatus] = useState<'idle' | 'working' | 'failed'>('idle');
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const running = useRef(false);

  const enter = async () => {
    if (running.current) return;
    running.current = true;
    setStatus('working');
    setErrorDetail(null);
    try {
      const result = await finalizeAwakening(db, { now: new Date() });
      if (result.status === 'completed' || result.status === 'fallback') {
        hydrateFromDatabase(db);
        void setupNotificationChannels()
          .then(() => reconcileNotifications(db))
          .catch(() => undefined);
        void syncAutoRunWorker(db).catch(() => undefined);
        router.replace({
          pathname: '/plan-reveal',
          params: result.revealDate ? { date: result.revealDate } : {},
        });
        return;
      }
      setErrorDetail(
        result.status === 'already_running'
          ? 'The System is already awake. Give it a moment.'
          : 'The plan did not come together.',
      );
      setStatus('failed');
    } catch (err) {
      logger.warn('awakening', 'plan finalization failed', { error: String(err) });
      setErrorDetail('The plan did not save. Your answers are safe; try again.');
      setStatus('failed');
    } finally {
      running.current = false;
    }
  };

  const failed = status === 'failed';

  return (
    <SceneScaffold
      onBack={status === 'working' ? undefined : back}
      coreSize={184}
      coreState="planning"
      bottom={
        <Button
          label={status === 'working' ? 'Planning…' : failed ? 'Try again' : 'Enter'}
          onPress={enter}
          disabled={status === 'working'}
          testID="awakening-enter"
        />
      }
    >
      <Eyebrow>The awakening</Eyebrow>
      <Text variant="displayM" tone="primary" style={styles.centerText} accessibilityRole="header">
        {failed ? 'The System stalled.' : 'Everything is in.'}
      </Text>
      <Text variant="body" tone="secondary" style={styles.centerText}>
        {failed
          ? 'Nothing is lost. The answers are saved.'
          : 'Five answers and a letter. The System is writing your first plan — small, strong, built from almost nothing.'}
      </Text>
      {failed && errorDetail ? (
        <Text variant="caption" tone="clay" style={styles.centerText}>
          {errorDetail}
        </Text>
      ) : null}
    </SceneScaffold>
  );
}

/* ------------------------------------------------------------------ */
/* Styles                                                             */
/* ------------------------------------------------------------------ */

const styles = StyleSheet.create({
  centerText: {
    textAlign: 'center',
  },
  eyebrow: {
    textAlign: 'center',
  },
  choiceList: {
    alignSelf: 'stretch',
    gap: spacing.sm,
  },
  pill: {
    alignSelf: 'stretch',
    backgroundColor: colors.surface2,
    borderRadius: radii.full,
    paddingVertical: spacing.base,
    paddingHorizontal: spacing.lg,
    minHeight: 56,
    justifyContent: 'center',
  },
  pillSelected: {
    backgroundColor: colors.bone,
  },
  pillPressed: {
    opacity: 0.85,
  },
  pillText: {
    textAlign: 'center',
  },
  answerInput: {
    alignSelf: 'stretch',
  },
  fieldStack: {
    alignSelf: 'stretch',
    gap: spacing.base,
    marginTop: spacing.sm,
  },
  fieldRow: {
    flexDirection: 'row',
    gap: spacing.base,
  },
  fieldHalf: {
    flex: 1,
  },
  boundaryInput: {
    alignSelf: 'stretch',
  },
  settingBlock: {
    alignSelf: 'stretch',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.base,
    marginTop: spacing.sm,
  },
  settingRowText: {
    flex: 1,
    gap: spacing.xs,
  },
  optionStack: {
    alignSelf: 'stretch',
    gap: spacing.sm,
  },
  optionCard: {
    backgroundColor: colors.surface2,
    borderRadius: radii.lg,
    paddingVertical: spacing.base,
    paddingHorizontal: spacing.lg,
    minHeight: 64,
    justifyContent: 'center',
    gap: 2,
  },
  optionCardSelected: {
    backgroundColor: colors.bone,
  },
  optionCardPressed: {
    opacity: 0.9,
  },
  lockLine: {
    textAlign: 'center',
    marginTop: spacing.xs,
  },
  permissionActions: {
    gap: spacing.xs,
    alignItems: 'center',
  },
  skipInk: {
    paddingVertical: spacing.sm,
    alignSelf: 'center',
  },
  skipInkText: {
    opacity: 0.75,
  },
  letterRoot: {
    flex: 1,
    backgroundColor: colors.bone,
    paddingHorizontal: spacing.lg,
  },
  letterTop: {
    height: 48,
    justifyContent: 'center',
    marginHorizontal: -spacing.sm,
  },
  letterHead: {
    paddingTop: spacing.sm,
    paddingBottom: spacing.base,
    gap: spacing.xs,
  },
  letterEyebrow: {
    opacity: 0.6,
  },
  letterTitle: {
    color: colors.ink,
  },
  letterSub: {
    color: colors.ink,
    opacity: 0.75,
  },
  letterInput: {
    flex: 1,
    backgroundColor: 'transparent',
    borderRadius: radii.lg,
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  letterActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.base,
    paddingTop: spacing.base,
  },
  inkButton: {
    backgroundColor: colors.ink,
    borderRadius: radii.full,
    height: 52,
    paddingHorizontal: spacing['2xl'],
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 140,
  },
  inkButtonPressed: {
    opacity: 0.85,
  },
});
