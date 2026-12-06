import { useEffect, useState } from 'react';
import { GalleryRoute } from './gallery/GalleryRoute';
import { ShellLayout } from './shell/ShellLayout';

function currentRoute(): string {
  return window.location.hash.replace(/^#/, '');
}

export function App() {
  const [route, setRoute] = useState(currentRoute);

  useEffect(() => {
    const onHashChange = () => setRoute(currentRoute());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  if (route === 'gallery') {
    return <GalleryRoute />;
  }

  return <ShellLayout />;
}
