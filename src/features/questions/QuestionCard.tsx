/**
 * QuestionCard — design.md 15.13.
 *
 * One question, one tap (or a short drag for ranking), a quiet Skip. The
 * reason and memory target are deliberately not shown. This sheet is only
 * offered when no quest is running; the service enforces that as well.
 */
import React, { useMemo, useState } from 'react';
import { LayoutChangeEvent, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Check, CaretUpDown } from 'phosphor-react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { colors } from '@/theme/colors';
import { radii } from '@/theme/radii';
import { spacing } from '@/theme/spacing';
import { Button } from '@/ui/Button';
import { Input } from '@/ui/Input';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import { haptics } from '@/ui/haptics';
import {
  answerQuestion,
  skipQuestion,
  validateAnswer,
  type PresentedQuestion,
  type QuestionAnswer,
} from '@/services/questions';
import { getDatabase } from '@/data/db/singleton';

export interface QuestionCardProps {
  question: PresentedQuestion;
  onDone: () => void;
}

export function QuestionCard({ question, onDone }: QuestionCardProps) {
  const row = question.row;
  const [single, setSingle] = useState<string | null>(null);
  const [multi, setMulti] = useState<string[]>([]);
  const [slider, setSlider] = useState(Math.round((question.min + question.max) / 2));
  const [ranking, setRanking] = useState(question.options);
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const answer: QuestionAnswer | null =
    row.type === 'single'
      ? single
      : row.type === 'multi'
        ? multi
        : row.type === 'ranking'
          ? ranking
          : row.type === 'slider'
            ? slider
            : row.type === 'text'
              ? text
              : null;
  const valid = answer !== null && validateAnswer(row, answer);

  const submit = () => {
    if (!valid || submitting) return;
    setSubmitting(true);
    const result = answerQuestion(getDatabase(), row.id, answer);
    if (result.ok) {
      haptics.select();
      onDone();
      return;
    }
    setSubmitting(false);
    setError(
      result.reason === 'quest_running'
        ? 'Finish the offered quest first.'
        : result.reason === 'cap_reached'
          ? 'That is enough questions for today.'
          : 'The System could not save that answer. Try again.',
    );
  };

  const skip = () => {
    if (submitting) return;
    setSubmitting(true);
    const result = skipQuestion(getDatabase(), row.id);
    if (result.ok) {
      haptics.select();
      onDone();
      return;
    }
    setSubmitting(false);
    setError(
      result.reason === 'quest_running'
        ? 'Finish the offered quest first.'
        : 'The System could not skip that. Try again.',
    );
  };

  let controls: React.ReactNode = null;
  if (row.type === 'single') {
    controls = (
      <OptionStack
        options={question.options}
        selected={single ? [single] : []}
        onSelect={(value) => {
          haptics.select();
          setSingle(value);
          setError(null);
        }}
      />
    );
  } else if (row.type === 'multi') {
    controls = (
      <OptionStack
        options={question.options}
        selected={multi}
        multi
        onSelect={(value) => {
          haptics.select();
          setMulti((current) =>
            current.includes(value)
              ? current.filter((item) => item !== value)
              : [...current, value],
          );
          setError(null);
        }}
      />
    );
  } else if (row.type === 'ranking') {
    controls = <RankingList options={ranking} onChange={setRanking} />;
  } else if (row.type === 'slider') {
    controls = (
      <SliderControl min={question.min} max={question.max} value={slider} onChange={setSlider} />
    );
  } else if (row.type === 'text') {
    controls = (
      <Input
        label="Your answer"
        value={text}
        onChangeText={(value) => {
          setText(value);
          setError(null);
        }}
        multiline
        maxLength={500}
        autoCapitalize="sentences"
        accessibilityLabel="Answer"
      />
    );
  }

  return (
    <Sheet
      visible
      onClose={skip}
      draggable={false}
      dismissOnBackdrop={false}
      accessibilityLabel="Question"
    >
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={styles.content}>
          <Text variant="displayM" tone="primary">
            {row.prompt}
          </Text>
          <View style={styles.controls}>{controls}</View>
          {error ? (
            <Text variant="body" tone="secondary">
              {error}
            </Text>
          ) : null}
          <View style={styles.actions}>
            <Button label="Skip" variant="quiet" onPress={skip} disabled={submitting} />
            <Button label="Answer" onPress={submit} disabled={!valid || submitting} />
          </View>
        </View>
      </ScrollView>
    </Sheet>
  );
}

function OptionStack({
  options,
  selected,
  onSelect,
  multi = false,
}: {
  options: string[];
  selected: string[];
  onSelect: (value: string) => void;
  multi?: boolean;
}) {
  return (
    <View style={styles.options}>
      {options.map((option) => {
        const active = selected.includes(option);
        return (
          <Pressable
            key={option}
            accessibilityRole="button"
            accessibilityLabel={option}
            accessibilityState={{ selected: active }}
            onPress={() => onSelect(option)}
            style={({ pressed }) => [
              styles.option,
              active && styles.optionActive,
              pressed && styles.pressed,
            ]}
          >
            <Text variant="body" tone={active ? 'ink' : 'primary'}>
              {option}
            </Text>
            {active && multi ? <Check size={20} color={colors.ink} weight="bold" /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

function SliderControl({
  min,
  max,
  value,
  onChange,
}: {
  min: number;
  max: number;
  value: number;
  onChange: (value: number) => void;
}) {
  const [width, setWidth] = useState(1);
  const span = Math.max(1, max - min);
  const fraction = (value - min) / span;
  const fromX = (x: number) =>
    Math.max(min, Math.min(max, Math.round(min + (x / Math.max(1, width)) * span)));
  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .onBegin((event) => onChange(fromX(event.x)))
        .onUpdate((event) => onChange(fromX(event.x))),
    // onChange closes over the current bounds/width; the gesture is rebuilt when it changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [width, min, max, onChange],
  );

  const move = (direction: -1 | 1) =>
    onChange(
      Math.max(min, Math.min(max, value + direction * Math.max(1, Math.round(span / 20)))),
    );

  return (
    <View style={styles.sliderBlock}>
      <View style={styles.sliderEnds}>
        <Text variant="label" tone="quiet">
          {min}
        </Text>
        <Text variant="displayL" tone="primary">
          {value}
        </Text>
        <Text variant="label" tone="quiet">
          {max}
        </Text>
      </View>
      <GestureDetector gesture={gesture}>
        <View
          onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}
          style={styles.sliderTouch}
          accessibilityRole="adjustable"
          accessibilityLabel="Answer on a scale"
          accessibilityValue={{ min, max, now: value }}
          accessibilityActions={[
            { name: 'increment', label: 'Higher' },
            { name: 'decrement', label: 'Lower' },
          ]}
          onAccessibilityAction={(event) => {
            if (event.nativeEvent.actionName === 'increment') move(1);
            else if (event.nativeEvent.actionName === 'decrement') move(-1);
          }}
        >
          <View style={styles.sliderTrack}>
            <View style={[styles.sliderFill, { width: `${fraction * 100}%` }]} />
            <View style={[styles.sliderThumb, { left: `${fraction * 100}%` }]} />
          </View>
        </View>
      </GestureDetector>
    </View>
  );
}

function RankingList({
  options,
  onChange,
}: {
  options: string[];
  onChange: (next: string[]) => void;
}) {
  const [dragging, setDragging] = useState<string | null>(null);
  const moveBy = (key: string, delta: number) => {
    const from = options.indexOf(key);
    const to = Math.max(0, Math.min(options.length - 1, from + delta));
    if (from === to) return;
    const next = [...options];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item!);
    onChange(next);
  };

  return (
    <View style={styles.ranking}>
      {options.map((option, index) => (
        <View key={option} style={styles.rankRow}>
          <Text variant="label" tone="quiet" style={styles.rankNumber}>
            {index + 1}
          </Text>
          <Text variant="body" tone="primary" style={styles.rankText} numberOfLines={2}>
            {option}
          </Text>
          <GestureDetector
            gesture={Gesture.Pan()
              .runOnJS(true)
              .activeOffsetY([-5, 5])
              .onBegin(() => setDragging(option))
              .onEnd((event) => {
                const rows = Math.round(event.translationY / 64);
                if (rows !== 0) moveBy(option, rows);
                setDragging(null);
              })}
          >
            <Pressable
              accessibilityRole="adjustable"
              accessibilityLabel={`Move ${option}`}
              accessibilityHint="Drag or swipe to reorder"
              accessibilityActions={[
                { name: 'increment', label: 'Move up' },
                { name: 'decrement', label: 'Move down' },
              ]}
              onAccessibilityAction={(event) => {
                if (event.nativeEvent.actionName === 'increment') moveBy(option, -1);
                else if (event.nativeEvent.actionName === 'decrement') moveBy(option, 1);
              }}
              style={[styles.dragHandle, dragging === option && styles.dragHandleActive]}
            >
              <CaretUpDown size={22} color={colors.text1} />
            </Pressable>
          </GestureDetector>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.base,
    paddingBottom: spacing.md,
  },
  controls: {
    marginTop: spacing.xs,
  },
  options: {
    gap: spacing.sm,
  },
  option: {
    minHeight: 56,
    borderRadius: radii.full,
    backgroundColor: colors.surface2,
    paddingHorizontal: spacing.base,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  optionActive: {
    backgroundColor: colors.bone,
  },
  pressed: {
    opacity: 0.86,
  },
  sliderBlock: {
    gap: spacing.base,
  },
  sliderEnds: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sliderTouch: {
    minHeight: 48,
    justifyContent: 'center',
  },
  sliderTrack: {
    height: 32,
    borderRadius: radii.full,
    backgroundColor: colors.surface3,
    justifyContent: 'center',
    overflow: 'visible',
  },
  sliderFill: {
    height: '100%',
    borderRadius: radii.full,
    backgroundColor: colors.ember,
  },
  sliderThumb: {
    position: 'absolute',
    width: 40,
    height: 40,
    marginLeft: -20,
    borderRadius: radii.full,
    backgroundColor: colors.bone,
  },
  ranking: {
    gap: spacing.sm,
  },
  rankRow: {
    minHeight: 56,
    borderRadius: radii.lg,
    backgroundColor: colors.surface2,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    gap: spacing.sm,
  },
  rankNumber: {
    minWidth: 24,
    textAlign: 'center',
  },
  rankText: {
    flex: 1,
  },
  dragHandle: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.full,
  },
  dragHandleActive: {
    backgroundColor: colors.surface3,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
});
