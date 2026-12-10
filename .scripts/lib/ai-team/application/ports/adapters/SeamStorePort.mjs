/**
 * The seam store: one seam document per change. `findSeam` returns undefined
 * when the change has no seam document.
 * @typedef {object} SeamStorePort
 * @property {(change: string) => (string | undefined)} findSeam
 * @property {(change: string, document: string) => void} saveSeam
 */
