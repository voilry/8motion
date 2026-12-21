/**
 * Root layout (agent.md T5.1).
 *
 * Boot order: fonts → SQLite (open + migrate) → missed-day reconciliation →
 * memory tree self-heal → expiry sweep → store hydration → sealed events → UI.
 * The splash screen is held until the boot either finishes or fails; nothing
 * renders a half-initialized app.
 */
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Stack, usePathname, useRouter, useRootNavigationState } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';

import { colors } from '@/theme/colors';
import { spacing } from '@/theme/spacing';
import { useAppFonts } from '@/ui/fonts';
import { Text } from '@/ui/Text';
import { Notice } from '@/ui/Notice';
import { Core } from '@/ui/core/Core';
import { getDatabase } from '@/data/db/singleton';
import { PlansRepo } from '@/data/repositories/plans';
import { reconcileOnOpen, type ReconcileResult } from '@/services/dayLifecycle';
import { appDayFor } from '@/services/appSettings';
import { needsAwakening } from '@/services/onboarding';
import { applyActiveOverride } from '@/services/overrides';
import { sweepExpiredQuests } from '@/services/questActions';
import {
  getInitialNotificationRoute,
  installNotificationHandler,
  isLocalDateString,
  reconcileNotifications,
  recheckNotificationPermission,
  resolveNotificationLaunchRoute,
  setupNotificationChannels,
  subscribeNotificationResponses,
  type NotificationRoute,
} from '@/services/notifications';
import { catchUpNavigation, runAppOpenCatchUp } from '@/services/autoRun';
import { syncAutoRunWorker } from '@/services/autoRunTask';
import {
  evaluateSealedEvents,
  subscribeSealedEvents,
  type FiredSealedEvent,
} from '@/services/sealedEvents';
import {
  dismissBigMoment,
  pendingBigMoments,
  subscribeBigMoments,
  type BigMoment,
} from '@/services/bigMoments';
import { Moment } from '@/ui/Moment';
import { sound } from '@/ui/sound';
import { ensureMemoryTree } from '@/ai/memory/seed';
import { createExpoMemoryFs } from '@/services/memoryFs';
import { hydrateFromDatabase } from '@/state/hydrate';
import { useSettingsStore } from '@/state/settingsStore';
import { logger } from '@/services/logger';
import { drainSystemEvents, syncSystemEyes } from '@/services/nativeWatch';
import { prepareBundledModel } from '@/intelligence/nativeAssets';
import { nativeIntelligence } from '@/intelligence/runtime';

SplashScreen.preventAutoHideAsync();

type BootState =
  | { status: 'booting' }
  | {
      status: 'ready';
      reconcile: ReconcileResult;
      pendingRevealDate: string | null;
      dueCloseDate: string | null;
      notificationRoute: NotificationRoute | null;
      sealedFired: FiredSealedEvent[];
      onboarding: boolean;
    }
  | { status: 'error'; error: unknown };

export default function RootLayout() {
  const router = useRouter();
  const { ready: fontsReady } = useAppFonts();
  const [boot, setBoot] = useState<BootState>({ status: 'booting' });
  const [bootNonce, setBootNonce] = useState(0);
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  const readyRef = useRef(false);
  const queuedTapRoutesRef = useRef<NotificationRoute[]>([]);
  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);
  // Sealed content that revealed itself: announced one at a time.
  const [sealedQueue, setSealedQueue] = useState<FiredSealedEvent[]>([]);
  const enqueueSealed = useCallback((fired: FiredSealedEvent[]) => {
    setSealedQueue((q) => [
      ...q,
      ...fired.filter((f) => !q.some((s) => (s.questId ?? s.eventId) === (f.questId ?? f.eventId))),
    ]);
  }, []);

  // Any evaluation point announces through the same queue.
  useEffect(() => subscribeSealedEvents(enqueueSealed), [enqueueSealed]);

  // Big moments (T7.7): one three-beat Moment at a time, queued by services.
  const [moment, setMoment] = useState<BigMoment | null>(null);
  useEffect(
    () =>
      subscribeBigMoments((m) => {
        setMoment((current) => current ?? m);
      }),
    [],
  );
  useEffect(() => {
    if (moment) sound.bigMoment();
  }, [moment]);
  const finishMoment = useCallback(() => {
    setMoment((current) => {
      if (current) dismissBigMoment(current.id);
      return pendingBigMoments()[0] ?? null;
    });
  }, []);

  // Install the handler and the warm tap listener together at mount. Taps
  // arriving while boot is still running are queued instead of lost in the
  // gap between reading the launch response and subscribing.
  useEffect(() => {
    try {
      installNotificationHandler(getDatabase());
    } catch (err) {
      logger.warn('boot', 'notification handler unavailable', { error: String(err) });
    }
    return subscribeNotificationResponses((route) => {
      if (!readyRef.current) {
        queuedTapRoutesRef.current.push(route);
        return;
      }
      try {
        if (needsAwakening(getDatabase())) return;
      } catch (error) {
        logger.warn('notifications', 'tap routing check failed', { error: String(error) });
        return;
      }
      router.push({ pathname: route.pathname, params: route.params } as never);
    });
  }, [router]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const db = getDatabase();
        const now = new Date();
        const onboarding = needsAwakening(db);
        const reconcile: ReconcileResult = onboarding
          ? {
              today: appDayFor(db, now),
              newlyMissed: [],
              penaltyApplied: false,
              penalty: null,
              planIdForToday: null,
              todayCreated: false,
              pendingCloseDate: null,
            }
          : reconcileOnOpen(db, now);
        const memoryFs = createExpoMemoryFs();
        await ensureMemoryTree(memoryFs);
        // Model copy/version maintenance is off the critical boot path. ORT
        // remains lazy for onboarding; existing users rebuild in background.
        void (async () => {
          if (onboarding) await prepareBundledModel();
          else await nativeIntelligence(db, memoryFs).prepare();
        })().catch((error) => {
          logger.warn(
            'intelligence',
            'background model preparation failed; lexical fallback remains available',
            {
              error: String(error),
            },
          );
        });
        if (!onboarding) {
          sweepExpiredQuests(db);
          try {
            drainSystemEvents(db, now);
            await syncSystemEyes(db, now);
          } catch (error) {
            logger.warn('native-watch', 'boot reconciliation failed', { error: String(error) });
          }
          applyActiveOverride(db, now);
        }
        const catchUp = onboarding ? null : await runAppOpenCatchUp(db, { now });
        hydrateFromDatabase(db);
        const sealedFired = onboarding ? [] : evaluateSealedEvents(db, now);
        // A plan whose reveal was deferred wakes up today.
        const pendingDate = useSettingsStore.getState().values['reveal_pending_date'];
        const today = appDayFor(db, now);
        const storedPendingReveal =
          !onboarding &&
          isLocalDateString(pendingDate) &&
          pendingDate <= today &&
          new PlansRepo(db).activeForDate(pendingDate) !== undefined
            ? pendingDate
            : null;
        const pendingRevealDate = catchUp?.revealNowDate ?? storedPendingReveal;
        const initialNotificationRoute = onboarding ? null : await getInitialNotificationRoute();
        const queuedTapRoutes = onboarding ? [] : queuedTapRoutesRef.current.splice(0);
        const notificationRoute = onboarding
          ? null
          : resolveNotificationLaunchRoute(initialNotificationRoute, queuedTapRoutes);
        if (!onboarding) {
          try {
            await setupNotificationChannels();
            await reconcileNotifications(db, { now, force: true });
            await syncAutoRunWorker(db);
          } catch (error) {
            logger.warn('boot', 'background scheduling setup failed', { error: String(error) });
          }
        }
        if (!cancelled) {
          enqueueSealed(sealedFired);
          setBoot({
            status: 'ready',
            reconcile,
            pendingRevealDate,
            dueCloseDate: catchUp?.dueCompleteDayDate ?? null,
            notificationRoute,
            sealedFired,
            onboarding,
          });
        }
      } catch (error) {
        logger.error('boot', 'app boot failed', { error: String(error) });
        if (!cancelled) setBoot({ status: 'error', error });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [bootNonce, enqueueSealed]);

  // Taps queued while boot was running are delivered once navigation is ready.
  // An onboarding session absorbs stale taps; taps after it completes still
  // work because the listener checks live onboarding state.
  useEffect(() => {
    if (boot.status !== 'ready') return;
    readyRef.current = true;
    const queued = boot.onboarding ? [] : queuedTapRoutesRef.current.splice(0);
    if (boot.onboarding) queuedTapRoutesRef.current = [];
    const route = resolveNotificationLaunchRoute(null, queued);
    if (!route) return;
    router.push({ pathname: route.pathname, params: route.params } as never);
  }, [boot, router]);

  // Sealed content is also evaluated when the app comes back to the foreground
  // (T5.7): the condition may have become true while the app slept. Notifications
  // and auto-run catch-up are reconciled on resume as well. The onboarding
  // check is live so completing awakening in this process still enables it.
  useEffect(() => {
    if (boot.status !== 'ready') return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      void (async () => {
        const db = getDatabase();
        try {
          if (needsAwakening(db)) return;
          const now = new Date();
          drainSystemEvents(db, now);
          // Fired events announce themselves through the sealed subscription.
          evaluateSealedEvents(db, now);
          await syncSystemEyes(db, now);
          await recheckNotificationPermission(db).catch(() => undefined);
          const catchUp = await runAppOpenCatchUp(db, { now });
          hydrateFromDatabase(db);
          await reconcileNotifications(db, { now });
          await syncAutoRunWorker(db);
          const target = catchUpNavigation(catchUp, pathnameRef.current);
          if (target) router.push(target as never);
        } catch (err) {
          logger.warn('sealed', 'foreground evaluation failed', { error: String(err) });
        }
      })();
    });
    return () => sub.remove();
  }, [boot.status, router]);

  const ready = fontsReady && boot.status !== 'booting';

  // Boot-aware initial routing. expo-router has no dynamic initialRouteName,
  // so the default mount is replaced in a layout effect, before first paint.
  const navState = useRootNavigationState();
  const routed = useRef(false);
  const bootTarget = useMemo(
    () =>
      boot.status === 'ready'
        ? boot.onboarding
          ? ({ pathname: '/awakening' } as const)
          : boot.notificationRoute
            ? boot.notificationRoute
            : boot.reconcile.newlyMissed.length > 0 || boot.reconcile.pendingCloseDate
              ? ({ pathname: '/return', params: returnParams(boot.reconcile) } as const)
              : boot.pendingRevealDate
                ? ({ pathname: '/plan-reveal', params: { date: boot.pendingRevealDate } } as const)
                : boot.dueCloseDate
                  ? ({ pathname: '/complete-day', params: { date: boot.dueCloseDate } } as const)
                  : null
        : null,
    [boot],
  );
  useLayoutEffect(() => {
    if (!ready || routed.current) return;
    if (!navState?.key) return; // navigation container not mounted yet
    routed.current = true;
    if (bootTarget) router.replace(bootTarget as never);
    SplashScreen.hideAsync().catch(() => {});
  }, [ready, navState?.key, bootTarget, router]);

  if (!ready) {
    // Keep the splash visible; render the plain background behind it.
    return <View style={styles.root} />;
  }

  if (boot.status === 'error') {
    return <BootError onRetry={() => setBootNonce((n) => n + 1)} />;
  }

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.space },
            animation: 'fade',
          }}
        >
          <Stack.Screen name="awakening" options={{ animation: 'fade', gestureEnabled: false }} />
          <Stack.Screen name="(tabs)" />
          <Stack.Screen
            name="quest/[questId]"
            options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }}
          />
          <Stack.Screen
            name="complete-day"
            options={{ presentation: 'fullScreenModal', animation: 'fade', gestureEnabled: false }}
          />
          <Stack.Screen name="plan-reveal" options={{ animation: 'fade', gestureEnabled: false }} />
          <Stack.Screen
            name="interrupt"
            options={{ presentation: 'fullScreenModal', animation: 'fade', gestureEnabled: false }}
          />
          <Stack.Screen name="return" options={{ animation: 'fade', gestureEnabled: false }} />
          <Stack.Screen
            name="gate"
            options={{ presentation: 'fullScreenModal', animation: 'fade', gestureEnabled: false }}
          />
        </Stack>
        {moment && (
          <Moment
            key={moment.id}
            intensity={moment.intensity}
            color={moment.color}
            onDone={finishMoment}
          >
            <Text variant="displayM" tone="primary" style={styles.momentTitle}>
              {moment.title}
            </Text>
            {moment.body && (
              <Text variant="bodyL" tone="secondary" style={styles.momentBody}>
                {moment.body}
              </Text>
            )}
          </Moment>
        )}
        {sealedQueue.length > 0 ? (
          <Notice
            key={sealedQueue[0]!.eventId}
            message={
              sealedQueue[0]!.title
                ? `The System stirs — ${sealedQueue[0]!.title}`
                : 'The System stirs.'
            }
            onDone={() => setSealedQueue((q) => q.slice(1))}
          />
        ) : null}
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/** Route params for the Return screen (strings only; expo-router contract). */
function returnParams(reconcile: ReconcileResult): Record<string, string> {
  const p = reconcile.penalty;
  return {
    days: String(reconcile.newlyMissed.length),
    xp: String(p?.xpLost ?? 0),
    gold: String(p?.goldLost ?? 0),
    shields: String(p?.shieldsUsed ?? 0),
    pending: reconcile.pendingCloseDate ?? '',
    forfeited: p?.streakForfeited ? '1' : '0',
    rankDropped: p?.rankDropped ? '1' : '0',
  };
}

function BootError({ onRetry }: { onRetry: () => void }) {
  return (
    <View style={[styles.root, styles.errorWrap]}>
      <Core state="resting" size={120} />
      <Text variant="displayM" tone="primary" style={styles.errorTitle}>
        Something broke.
      </Text>
      <Text variant="body" tone="secondary" style={styles.errorBody}>
        Your data is safe. Close the app and open it again.
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={onRetry}
        style={({ pressed }) => [styles.retry, pressed && styles.retryPressed]}
      >
        <Text variant="label" tone="ink">
          Try again
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.space,
  },
  errorWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    gap: spacing.base,
  },
  errorTitle: {
    marginTop: spacing.lg,
  },
  errorBody: {
    textAlign: 'center',
  },
  retry: {
    marginTop: spacing.md,
    backgroundColor: colors.bone,
    borderRadius: 999,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm + 2,
  },
  retryPressed: {
    backgroundColor: colors.boneDim,
  },
  momentTitle: {
    textAlign: 'center',
  },
  momentBody: {
    textAlign: 'center',
    paddingHorizontal: spacing.xl,
  },
});
