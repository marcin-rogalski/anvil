export class SeamIncompleteError extends Error {
  constructor(change, missingSections) {
    super(`seam ${change} is missing sections: ${missingSections.join(', ')}`);
    this.name = 'SeamIncompleteError';
    this.change = change;
    this.missingSections = missingSections;
  }
}

export class WriteSeamUsecase {
  static #requiredSections = ['Domain types', 'Usecases', 'Ports', 'Scenarios'];

  #seams;

  constructor(deps) {
    this.#seams = deps.seams;
  }

  writeSeam(change, document) {
    const lines = document.split('\n');
    const missing = WriteSeamUsecase.#requiredSections.filter(
      (section) => !lines.some((line) => line.trim() === `## ${section}`),
    );
    if (missing.length > 0) {
      throw new SeamIncompleteError(change, missing);
    }
    this.#seams.saveSeam(change, document);
  }
}
