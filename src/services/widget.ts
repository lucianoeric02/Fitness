import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { WidgetSnapshot } from '@/domain/calc/widget';

/** Local native plugin (android/app/src/main/java/com/irontrack/app/IronWidgetPlugin.java). */
interface IronWidgetPlugin {
  update(options: { snapshot: string }): Promise<void>;
  consumeLaunchRoute(): Promise<{ route?: string | null }>;
  addListener(event: 'navigate', cb: (data: { route: string }) => void): Promise<PluginListenerHandle>;
}

const IronWidget = registerPlugin<IronWidgetPlugin>('IronWidget');
const supported = () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

/** Sends the snapshot to the home-screen widget (no-op outside Android). */
export async function pushWidgetSnapshot(snapshot: WidgetSnapshot): Promise<void> {
  if (!supported()) return;
  await IronWidget.update({ snapshot: JSON.stringify(snapshot) });
}

/** Routes the app was opened with from a widget tap (cold start), and later taps (warm). */
export async function listenWidgetNavigation(navigate: (route: string) => void): Promise<() => void> {
  if (!supported()) return () => undefined;
  const allowed = /^\/(treino|nutricao|mais\/hidratacao|mais\/objetivos)?$/;
  const go = (route?: string | null) => route && allowed.test(route) && navigate(route);
  const first = await IronWidget.consumeLaunchRoute().catch(() => ({ route: null }));
  go(first.route);
  const handle = await IronWidget.addListener('navigate', (d) => go(d.route));
  return () => void handle.remove();
}
