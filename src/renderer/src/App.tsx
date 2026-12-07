import { useEffect, useState } from 'react';
import { Button, ErrorState, ThemeProvider } from '@anvil/ui';
import { GalleryRoute } from './gallery/GalleryRoute';
import { ShellLayout } from './shell/ShellLayout';
import { useAppPreferences } from './shell/appPreferences';
import { useEffectiveTheme } from './useEffectiveTheme';
import { findExtensionIdFromRoute, findSettingsSectionIdFromRoute } from './shell/settingsSections';

function currentRoute(): string {
  return window.location.hash.replace(/^#/, '');
}

export function App() {
  const [route, setRoute] = useState(currentRoute);
  const storedTheme = useAppPreferences()?.theme ?? 'dark';
  const theme = useEffectiveTheme(storedTheme);

  useEffect(() => {
    const onHashChange = () => setRoute(currentRoute());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  if (route === 'gallery') {
    return <GalleryRoute />;
  }

  if (route === 'crashed') {
    return (
      <main
        style={{
          display: 'grid',
          placeItems: 'center',
          alignContent: 'center',
          gap: '16px',
          minHeight: '100vh',
        }}
      >
        <ErrorState
          title="The view crashed"
          message="The renderer process ended. The log, the flows and the listeners kept running."
          hint="The crash is recorded in the log as app.crashed."
        />
        <Button
          variant="primary"
          onClick={() => {
            window.location.hash = '';
            window.location.reload();
          }}
        >
          Reload
        </Button>
      </main>
    );
  }

  const navigate = (next: string): void => {
    window.location.hash = next;
  };

  // The gallery switches themes itself, so the stored theme wraps only the app's routes.
  return (
    <ThemeProvider theme={theme}>
      <ShellLayout
        settingsSectionId={findSettingsSectionIdFromRoute(route)}
        settingsExtensionId={findExtensionIdFromRoute(route)}
        onNavigate={navigate}
      />
    </ThemeProvider>
  );
}
