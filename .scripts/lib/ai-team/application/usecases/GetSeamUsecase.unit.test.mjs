import { describe, expect, it } from 'vitest';
import { GetSeamUsecase, SeamNotFoundError } from './GetSeamUsecase.mjs';

describe('GetSeamUsecase', () => {
  it('returns the document the store holds', () => {
    const usecase = new GetSeamUsecase({ seams: { findSeam: () => '# seam\n' } });
    expect(usecase.getSeam('ai-team')).toBe('# seam\n');
  });

  it('throws when the change has no seam', () => {
    const usecase = new GetSeamUsecase({ seams: { findSeam: () => undefined } });
    expect(() => usecase.getSeam('ai-team')).toThrow(SeamNotFoundError);
  });
});
