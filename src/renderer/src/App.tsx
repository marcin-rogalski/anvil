import { useEffect, useState } from 'react';
import { Placeholder } from '@anvil/ui';
import { GalleryRoute } from './gallery/GalleryRoute';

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

  return (
    <main>
      <h1>Anvil</h1>
      <p>
        <a href="#gallery">Open the design system gallery</a>
      </p>
      <Placeholder />
    </main>
  );
}
