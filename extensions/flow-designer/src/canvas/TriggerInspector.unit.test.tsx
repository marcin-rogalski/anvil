import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { triggerSummary } from '../triggerEditing';
import { DIGEST_TRIGGER } from './canvasFixtures';
import { TriggerInspector } from './TriggerInspector';

describe('TriggerInspector', () => {
  it('names the trigger, summarises it, and carries the editor set to it', () => {
    const markup = renderToStaticMarkup(
      <TriggerInspector trigger={DIGEST_TRIGGER} onChange={() => {}} />,
    );
    expect(markup).toContain('>Trigger<');
    expect(markup).toContain(triggerSummary(DIGEST_TRIGGER));
    expect(markup).toContain('designer-trigger-editor');
    expect(markup).toMatch(/<option value="cron" selected="">/);
  });
});
