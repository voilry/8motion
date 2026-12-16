/**
 * Awakening orchestrator (agent.md T6.1–T6.7).
 *
 * One focus per scene, no step dots — the Core's slow growth is the progress.
 * Every choice is persisted the moment it is made (saveAwakeningDraft /
 * changeMode / changePersona / writeSchedule), so a killed process resumes
 * exactly where the user left off: `draft.step` is the scene pointer.
 *
 *   0  opening
 *   1–5 assessment questions (fixed, fixed order)
 *   6  the letter (full-screen bone page)
 *   7  goals (1–2)
 *   8  mode
 *   9  persona
 *   10 permissions — Sight (usage)
 *   11 permissions — Awake (battery)
 *   12 permissions — Voice (notifications)
 *   13 permissions — Body (health)
 *   14 schedule
 *   15 the planning pulse → plan reveal
 */
import React, { useCallback, useMemo, useState } from 'react';

import type { AwakeningDraft } from '@/services/onboarding';
import { loadAwakeningDraft, saveAwakeningDraft } from '@/services/onboarding';
import { getDatabase } from '@/data/db/singleton';
import {
  AssessmentScene,
  FinalScene,
  GoalsScene,
  LetterScene,
  ModeScene,
  OpeningScene,
  PermissionScene,
  PersonaScene,
  ScheduleScene,
} from './scenes';
import { PERMISSION_SCENES } from './content';

export const AWAKENING_STEPS = {
  opening: 0,
  questionStart: 1,
  questionCount: 5,
  letter: 6,
  goals: 7,
  mode: 8,
  persona: 9,
  permissionStart: 10,
  schedule: 14,
  final: 15,
} as const;

export const AWAKENING_TOTAL_STEPS = 16;

export function AwakeningScreen() {
  const db = useMemo(() => getDatabase(), []);
  const [draft, setDraft] = useState<AwakeningDraft>(() => loadAwakeningDraft(db));

  const step = Math.min(Math.max(0, draft.step), AWAKENING_TOTAL_STEPS - 1);

  const patch = useCallback(
    (p: Partial<Omit<AwakeningDraft, 'version'>>) => {
      setDraft(saveAwakeningDraft(db, p));
    },
    [db],
  );

  const goTo = useCallback((next: number) => patch({ step: next }), [patch]);
  const back = useCallback(() => {
    if (step > 0 && step !== AWAKENING_STEPS.final) patch({ step: step - 1 });
  }, [patch, step]);

  const sceneProps = { db, draft, patch, goTo, back, step, total: AWAKENING_TOTAL_STEPS };
  const S = AWAKENING_STEPS;

  if (step === S.opening) return <OpeningScene {...sceneProps} />;
  if (step >= S.questionStart && step < S.questionStart + S.questionCount) {
    return <AssessmentScene key={step} {...sceneProps} />;
  }
  if (step === S.letter) return <LetterScene {...sceneProps} />;
  if (step === S.goals) return <GoalsScene {...sceneProps} />;
  if (step === S.mode) return <ModeScene {...sceneProps} />;
  if (step === S.persona) return <PersonaScene {...sceneProps} />;
  if (step >= S.permissionStart && step < S.schedule) {
    const spec = PERMISSION_SCENES[step - S.permissionStart];
    if (spec) return <PermissionScene key={spec.key} spec={spec} {...sceneProps} />;
  }
  if (step === S.schedule) return <ScheduleScene {...sceneProps} />;
  return <FinalScene {...sceneProps} />;
}
