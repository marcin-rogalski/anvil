import { defineCapability, defineExtension, z } from '@anvil/sdk';

// Web search goes through the oMLX stack, which owns the search provider and turns pages
// into markdown. Both tools are gated by their approved manifests, and each capability
// refuses any call the log holds no decision for — the directory is not the only door, and
// a query or a url is a channel out.

const SEARCH_TOOL = 'websearch.search';
const FETCH_TOOL = 'websearch.fetchPage';
const REQUEST_TIMEOUT_MS = 60_000;

const settingsSchema = z.object({
  baseUrl: z.url().default('http://127.0.0.1:8099'),
});

function deepEqual(left, right) {
  if (left === right) return true;
  if (typeof left !== 'object' || typeof right !== 'object' || left === null || right === null) {
    return false;
  }
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  const leftKeys = Object.keys(left);
  if (leftKeys.length !== Object.keys(right).length) return false;
  return leftKeys.every((key) => deepEqual(left[key], right[key]));
}

// A decision the log holds for one exact call: the gate froze it under this tool name and
// these arguments, so a call that is not that call did not pass the gate.
function isApprovedCall(payload, name, callArguments) {
  if (typeof payload !== 'object' || payload === null) return false;
  const subject = payload.subject;
  if (typeof subject !== 'object' || subject === null) return false;
  if (subject.operationId !== 'context.executeTool') return false;
  const snapshot = payload.payloadSnapshot;
  if (typeof snapshot !== 'object' || snapshot === null) return false;
  if (snapshot.name !== name) return false;
  return deepEqual(snapshot.arguments ?? {}, callArguments ?? {});
}

async function hasApprovedDecision(ctx, name, callArguments) {
  const decisions = await ctx.listFacts({
    types: ['approval.approved'],
    order: 'desc',
    limit: 100,
  });
  return decisions.some(
    (fact) => fact.source === 'approval' && isApprovedCall(fact.payload, name, callArguments),
  );
}

// The stack answers HTTP 200 with the outcome in the payload; a failure rides inside it.
async function postToStack(baseUrl, path, body) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`the stack answered ${response.status}`);
  return await response.json();
}

const websearchSearch = defineCapability({
  id: 'websearch.search',
  description: 'Searches the web and answers the top results as titles, links and snippets.',
  // The directory's action convention: extras at the top, the call's arguments under `arguments`.
  // The manifest's input schema requires a query; the capability schema says the same.
  input: z.object({
    arguments: z.object({ query: z.string().min(1) }),
  }),
  output: z.object({
    state: z.enum(['completed', 'failed']),
    reason: z.string().optional(),
    text: z.string().optional(),
  }),
  run: async (input, ctx) => {
    const callArguments = input.arguments ?? {};
    if (!(await hasApprovedDecision(ctx, SEARCH_TOOL, callArguments))) {
      return {
        state: 'failed',
        reason: `${SEARCH_TOOL} has no approved decision for this call`,
      };
    }
    const { baseUrl } = settingsSchema.parse(ctx.settings ?? {});
    let payload;
    try {
      payload = await postToStack(baseUrl, '/v1/web/search', { query: callArguments.query });
    } catch (error) {
      return { state: 'failed', reason: `the search stack could not answer: ${error.message}` };
    }
    // A 200 is not a promise of a readable body; the guard keeps a malformed one a reason
    // the model reads, not a runner failure it cannot.
    if (typeof payload !== 'object' || payload === null) {
      return { state: 'failed', reason: 'the stack answered with no readable payload' };
    }
    if (!payload.ok) {
      return { state: 'failed', reason: payload.error?.message ?? 'the search failed' };
    }
    const results = Array.isArray(payload.results) ? payload.results : [];
    if (results.length === 0) {
      return { state: 'completed', text: 'No results.' };
    }
    const text = results
      .map((result, index) => `${index + 1}. ${result.title} — ${result.url}\n   ${result.snippet}`)
      .join('\n');
    return { state: 'completed', text };
  },
});

const websearchFetchPage = defineCapability({
  id: 'websearch.fetchPage',
  description: 'Fetches a public web page and answers its content as markdown.',
  input: z.object({
    arguments: z.object({ url: z.string().min(1) }),
  }),
  output: z.object({
    state: z.enum(['completed', 'failed']),
    reason: z.string().optional(),
    text: z.string().optional(),
  }),
  run: async (input, ctx) => {
    const callArguments = input.arguments ?? {};
    if (!(await hasApprovedDecision(ctx, FETCH_TOOL, callArguments))) {
      return {
        state: 'failed',
        reason: `${FETCH_TOOL} has no approved decision for this call`,
      };
    }
    const { baseUrl } = settingsSchema.parse(ctx.settings ?? {});
    let payload;
    try {
      payload = await postToStack(baseUrl, '/v1/web/fetch', { url: callArguments.url });
    } catch (error) {
      return { state: 'failed', reason: `the page could not be fetched: ${error.message}` };
    }
    if (typeof payload !== 'object' || payload === null) {
      return { state: 'failed', reason: 'the stack answered with no readable payload' };
    }
    if (!payload.ok) {
      return { state: 'failed', reason: payload.error?.message ?? 'the page could not be fetched' };
    }
    const content = payload.content ?? '';
    const text =
      content === ''
        ? 'The page carried no readable text.'
        : payload.truncated
          ? `${content}\n[page truncated]`
          : content;
    return { state: 'completed', text };
  },
});

export default defineExtension({
  id: 'anvil.websearch',
  version: '1.0.0',
  api: '^1',
  settings: settingsSchema,
  capabilities: [websearchSearch, websearchFetchPage],
});
