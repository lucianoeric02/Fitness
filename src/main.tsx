import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import '@fontsource-variable/inter';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import './styles/index.css';
import { router } from './app/router';
import { StorageErrorScreen } from './components/StorageErrorScreen';
import { ToastProvider } from './components/ui/Toast';
import { db, requestPersistentStorage } from './data/db';
import { ensureExerciseCatalog } from './data/repos/exercises';
import { ensureNutritionData } from './data/repos/foods';
import { ensureDefaultReminders } from './data/repos/planning';
import { ensureNotificationChannels } from './services/notificationChannels';

const root = createRoot(document.getElementById('root')!);

async function boot() {
  // Open (and migrate) the local database before rendering, so a storage or
  // migration failure is shown clearly instead of an endless loading state.
  try {
    await db.open();
  } catch (error) {
    console.error('Database open failed', error);
    root.render(<StorageErrorScreen error={error} />);
    return;
  }
  void requestPersistentStorage();
  void ensureNotificationChannels();
  root.render(
    <StrictMode>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </StrictMode>,
  );
  // Starter data: installed once, offline, removable in Dados e backup.
  await ensureExerciseCatalog().catch((e) => console.error('Catalog seed failed', e));
  await ensureNutritionData().catch((e) => console.error('Nutrition seed failed', e));
  await ensureDefaultReminders().catch((e) => console.error('Reminder seed failed', e));
}

void boot();
