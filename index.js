/**
 * Custom Expo entry. Background tasks must be defined when the JS bundle
 * evaluates so a headless WorkManager launch can find the task before any
 * route or root layout mounts; expo-router's entry then registers the app.
 */
import './src/services/autoRunTask';
import 'expo-router/entry';
