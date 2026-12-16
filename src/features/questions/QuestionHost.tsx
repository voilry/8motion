/**
 * Polls for eligible question cards while Space is visible. Hidden entirely
 * while one is open or while a quest is running (the service re-checks).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';

import { getDatabase } from '@/data/db/singleton';
import { nextQuestion, type PresentedQuestion } from '@/services/questions';
import { QuestionCard } from './QuestionCard';

const POLL_MS = 30_000;

export function QuestionHost({ onAnswered }: { onAnswered?: () => void }) {
  const [question, setQuestion] = useState<PresentedQuestion | null>(null);
  const openRef = useRef(false);

  const refresh = useCallback(() => {
    if (openRef.current) return;
    try {
      const next = nextQuestion(getDatabase(), new Date());
      if (next.status === 'question') {
        openRef.current = true;
        setQuestion(next.question);
      }
    } catch {
      // An unreadable question is not worth interrupting the day.
    }
  }, []);

  useEffect(() => {
    const initial = setTimeout(refresh, 250);
    const id = setInterval(refresh, POLL_MS);
    return () => {
      clearTimeout(initial);
      clearInterval(id);
    };
  }, [refresh]);

  const dismiss = useCallback(() => {
    openRef.current = false;
    setQuestion(null);
    onAnswered?.();
    // Permit the next eligible card after the current one closes.
    setTimeout(refresh, 250);
  }, [onAnswered, refresh]);

  return question ? (
    <QuestionCard key={question.row.id} question={question} onDone={dismiss} />
  ) : null;
}
