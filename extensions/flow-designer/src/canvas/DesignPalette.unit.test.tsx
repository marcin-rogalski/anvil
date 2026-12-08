import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { CapabilityGroup } from '../flowEditing';
import { DesignPalette } from './DesignPalette';

const GROUPS: readonly CapabilityGroup[] = [
  {
    namespace: 'demo',
    capabilities: [
      {
        id: 'demo.echo',
        description: 'Echoes its input.',
        permissions: [],
        inputSchema: { type: 'object', properties: { text: { type: 'string' } } },
        outputSchema: { type: 'object', properties: { text: { type: 'string' } } },
      },
    ],
  },
];

describe('DesignPalette', () => {
  it('draws one node card per capability, named by its id', () => {
    const markup = renderToStaticMarkup(<DesignPalette groups={GROUPS} />);
    expect(markup.match(/class="dp-item"/g)).toHaveLength(1);
    expect(markup).toContain('demo.echo');
    expect(markup).toContain('>demo<');
  });
});
