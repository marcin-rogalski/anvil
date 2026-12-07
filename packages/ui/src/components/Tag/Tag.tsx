import type { ReactNode } from 'react';

export type TagTone = 'neutral' | 'accent' | 'success' | 'danger' | 'attention';

export function Tag({
  tone = 'neutral',
  children,
}: {
  tone?: TagTone | undefined;
  children: ReactNode;
}) {
  return (
    <span className="anvil-tag" data-tone={tone}>
      {children}
    </span>
  );
}
