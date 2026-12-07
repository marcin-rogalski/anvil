import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { TriggerEditor } from './TriggerEditor';

const noop = (): void => {};

describe('TriggerEditor', () => {
  it('previews a cron expression in plain words', () => {
    const html = renderToStaticMarkup(
      <TriggerEditor trigger={{ kind: 'cron', cron: '*/5 * * * *' }} onChange={noop} />,
    );
    expect(html).toContain('every 5 minutes');
    expect(html).toContain('Cron expression');
  });

  it('says a manual trigger has nothing to configure', () => {
    const html = renderToStaticMarkup(
      <TriggerEditor trigger={{ kind: 'manual' }} onChange={noop} />,
    );
    expect(html).toContain('A manual flow starts only when you run it.');
  });

  it('offers the http method, path and named field rows', () => {
    const html = renderToStaticMarkup(
      <TriggerEditor
        trigger={{ kind: 'http', method: 'POST', path: '/hooks/x', query: { q: 'string' } }}
        onChange={noop}
      />,
    );
    expect(html).toContain('/hooks/x');
    expect(html).toContain('Method');
    expect(html).toContain('Query fields');
    expect(html).toContain('aria-label="Query field name, row 1"');
  });

  it('asks for the event type and keeps the filter as JSON', () => {
    const html = renderToStaticMarkup(
      <TriggerEditor trigger={{ kind: 'event', type: '', filter: { a: 1 } }} onChange={noop} />,
    );
    expect(html).toContain('Event type');
    expect(html).toContain('a type is required');
    expect(html).toContain('&quot;a&quot;: 1');
  });
});
