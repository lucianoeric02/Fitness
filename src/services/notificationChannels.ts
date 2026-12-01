import { Capacitor } from '@capacitor/core';

/**
 * Android notification channels (Android 8+). Without them everything lands
 * in a default channel that some launchers (e.g. HyperOS) show silently.
 * - rest-timer: high importance (heads-up + vibration) for the end of rest.
 * - reminders: default importance for water/workout/weigh-in/meal/review.
 * Users can still change each channel in Android settings.
 */
export const REST_CHANNEL = 'rest-timer';
export const REMINDER_CHANNEL = 'reminders';

export async function ensureNotificationChannels(): Promise<void> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    await LocalNotifications.createChannel({ id: REST_CHANNEL, name: 'Timer de descanso', description: 'Aviso de fim do descanso entre séries', importance: 5, vibration: true, visibility: 1 });
    await LocalNotifications.createChannel({ id: REMINDER_CHANNEL, name: 'Lembretes', description: 'Água, treino, pesagem, refeições e revisão semanal', importance: 4, vibration: true, visibility: 1 });
  } catch (e) {
    console.warn('Notification channels not created', e);
  }
}
