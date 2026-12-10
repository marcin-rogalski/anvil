export class SeamNotFoundError extends Error {
  constructor(change) {
    super(`seam not found: ${change}`);
    this.name = 'SeamNotFoundError';
    this.change = change;
  }
}

export class GetSeamUsecase {
  #seams;

  constructor(deps) {
    this.#seams = deps.seams;
  }

  getSeam(change) {
    const found = this.#seams.findSeam(change);
    if (found === undefined) {
      throw new SeamNotFoundError(change);
    }
    return found;
  }
}
