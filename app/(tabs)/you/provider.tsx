/**
 * AI provider — mock or a live OpenAI-compatible endpoint. The key is
 * write-only: it goes to the device keystore and nowhere else. It is never
 * shown, never logged, never stored in the database, and never exported.
 */
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { spacing } from '@/theme/spacing';
import { getDatabase } from '@/data/db/singleton';
import {
  clearStoredApiKey,
  readProviderStatus,
  saveProviderConfiguration,
  testProviderConnection,
  type AiProviderKind,
  type AiProviderStatus,
} from '@/services/providerSettings';
import { createExpoSecureStore } from '@/services/secureStore';
import { logger } from '@/services/logger';
import { Button } from '@/ui/Button';
import { Input } from '@/ui/Input';
import { Notice } from '@/ui/Notice';
import { Text } from '@/ui/Text';
import { Segmented } from '@/ui/Switch';
import { Group, Note, SettingsScreen } from '@/features/settings/SettingsKit';

function testFailureCopy(code: string | undefined): string {
  switch (code) {
    case 'auth':
      return 'The endpoint rejected the key. Check it and try again.';
    case 'timeout':
    case 'network':
      return 'Could not reach the endpoint. Check the URL and connection, then try again.';
    case 'not_found':
      return 'Nothing answered at that URL. Check the base URL and try again.';
    case 'rate_limited':
      return 'The endpoint is rate limiting. Wait a moment and try again.';
    case 'invalid_response':
      return 'The endpoint did not return a chat reply. Check the model and URL.';
    case 'server':
    case 'bad_request':
      return 'The endpoint rejected the request. Check the model and URL, then try again.';
    default:
      return 'Could not reach the endpoint. Check the URL and connection, then try again.';
  }
}

export default function ProviderScreen() {
  const db = React.useMemo(() => getDatabase(), []);
  const store = React.useMemo(() => createExpoSecureStore(), []);

  const [provider, setProvider] = useState<AiProviderKind>('mock');
  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [status, setStatus] = useState<AiProviderStatus | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    readProviderStatus(db, store)
      .then((next) => {
        if (cancelled) return;
        setStatus(next);
        setProvider(next.provider);
        setBaseUrl(next.baseUrl);
        setModel(next.model);
      })
      .catch(() => {
        if (!cancelled) setStatus(null);
      });
    return () => {
      cancelled = true;
    };
  }, [db, store]);

  const onSave = async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const trimmedKey = apiKey.trim();
      const saved = await saveProviderConfiguration(db, store, {
        provider,
        baseUrl,
        model,
        // Blank means "keep the saved key"; only a typed value is sent.
        ...(trimmedKey.length > 0 ? { apiKey: trimmedKey } : {}),
      });
      setApiKey('');
      setStatus(saved);
      setNotice('Saved.');
    } catch (err) {
      logger.warn('provider', 'save failed', { error: String(err) });
      setError('Could not save the provider. Check the fields, then try again.');
    } finally {
      setSaving(false);
    }
  };

  const onTest = async () => {
    if (testing) return;
    setTesting(true);
    setError(null);
    try {
      const result = await testProviderConnection(store, { baseUrl, model });
      if (result.ok) {
        setNotice(
          `Reached ${result.model ?? model}${result.latencyMs != null ? ` in ${result.latencyMs} ms` : ''}.`,
        );
      } else {
        logger.warn('provider', 'test failed', {
          code: result.errorCode,
          error: result.error,
        });
        setNotice(testFailureCopy(result.errorCode));
      }
    } catch (err) {
      logger.warn('provider', 'test threw', { error: String(err) });
      setNotice(testFailureCopy('network'));
    } finally {
      setTesting(false);
    }
  };

  const onClearKey = async () => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    if (clearing) return;
    setClearing(true);
    try {
      await clearStoredApiKey(store);
      setConfirmClear(false);
      setStatus(await readProviderStatus(db, store));
      setNotice('Key cleared.');
    } catch (err) {
      logger.warn('provider', 'clear key failed', { error: String(err) });
      setError('Could not clear the key. Try again.');
    } finally {
      setClearing(false);
    }
  };

  const isLive = provider === 'live';

  return (
    <SettingsScreen title="AI provider">
      <Notice message={notice} onDone={() => setNotice(null)} />

      <Group label="Provider">
        <View style={styles.segmentWrap}>
          <Segmented
            options={[
              { value: 'mock', label: 'Mock' },
              { value: 'live', label: 'Live' },
            ]}
            value={provider}
            onChange={(value) => {
              setProvider(value);
              setError(null);
            }}
            accessibilityLabel="AI provider"
          />
        </View>
      </Group>

      {isLive ? (
        <Group label="Endpoint" bare>
          <Input
            label="Base URL"
            value={baseUrl}
            onChangeText={(text) => {
              setBaseUrl(text);
              setError(null);
            }}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            keyboardType="url"
            placeholder="https://api.example.com/v1"
          />
          <Input
            label="Model"
            value={model}
            onChangeText={(text) => {
              setModel(text);
              setError(null);
            }}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            placeholder="gpt-4o-mini"
          />
          <Input
            label="API key"
            value={apiKey}
            onChangeText={(text) => {
              setApiKey(text);
              setError(null);
              setConfirmClear(false);
            }}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            secureTextEntry
            placeholder={status?.hasKey ? 'Blank keeps the saved key' : 'Paste your key'}
          />
          <Note>
            The key is stored in the device keystore. It is never shown again, never written to the
            database, and never included in exports.
          </Note>
          <View style={styles.statusBlock}>
            <Text variant="body" tone="secondary">
              {status?.hasKey ? 'Key saved' : 'No key saved'}
            </Text>
            <Text variant="body" tone="secondary">
              {status?.liveReady ? 'Live and ready' : 'Not ready yet'}
            </Text>
          </View>
          <View style={styles.actions}>
            <Button
              label={testing ? 'Testing…' : 'Test connection'}
              variant="secondary"
              onPress={onTest}
              disabled={testing}
            />
            <Pressable
              onPress={onClearKey}
              disabled={clearing}
              accessibilityRole="button"
              accessibilityState={{ disabled: clearing }}
              accessibilityLabel={
                confirmClear ? 'Confirm clearing the saved key' : 'Clear saved key'
              }
              style={({ pressed }) => [styles.clearKey, pressed && styles.clearKeyPressed]}
            >
              <Text variant="label" tone="clay">
                {confirmClear ? 'Tap again to clear the key' : 'Clear saved key'}
              </Text>
            </Pressable>
          </View>
        </Group>
      ) : (
        <Group label="Mock">
          <Note>
            Mock plays the whole game offline with scripted plans. Switch to Live and add an
            endpoint to plan with a real model.
          </Note>
        </Group>
      )}

      {error ? (
        <Text variant="body" tone="clay" style={styles.error}>
          {error}
        </Text>
      ) : null}

      <Group>
        <Button label={saving ? 'Saving…' : 'Save'} onPress={onSave} disabled={saving} />
      </Group>
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  segmentWrap: {
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
  },
  statusBlock: {
    gap: spacing.xs,
    paddingHorizontal: spacing.xs,
  },
  actions: {
    gap: spacing.sm,
  },
  clearKey: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearKeyPressed: {
    opacity: 0.6,
  },
  error: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.base,
  },
});
