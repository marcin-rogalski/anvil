import { describe, expect, it } from 'vitest';
import { SeamIncompleteError, WriteSeamUsecase } from './WriteSeamUsecase.mjs';

const complete = [
  '# seam',
  '## Domain types',
  'TeamRole',
  '## Usecases',
  'ResolveRole',
  '## Ports',
  'TeamRoleStorePort',
  '## Scenarios',
  'a journey',
].join('\n');

function usecaseWithSavingTo(saved) {
  return new WriteSeamUsecase({
    seams: {
      findSeam: () => undefined,
      saveSeam: (change, document) => saved.push([change, document]),
    },
  });
}

describe('WriteSeamUsecase', () => {
  it('saves the document when it holds every section', () => {
    const saved = [];
    usecaseWithSavingTo(saved).writeSeam('ai-team', complete);
    expect(saved).toEqual([['ai-team', complete]]);
  });

  it('throws and saves nothing when a section is missing', () => {
    const saved = [];
    const incomplete = complete.replace('## Ports', '## Adapters');
    expect(() => usecaseWithSavingTo(saved).writeSeam('ai-team', incomplete)).toThrow(
      SeamIncompleteError,
    );
    expect(saved).toEqual([]);
  });
});
