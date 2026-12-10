import assert from 'node:assert/strict';

const SOURCE_SHA_PATTERN = /^[a-f0-9]{40}$/i;

/**
 * Resolve only an explicit MCP application-source SHA supplied by the caller.
 * GITHUB_SHA is deliberately not a fallback: in cross-repository workflows it
 * identifies the orchestrator repository, not the checked-out Foundry source.
 */
export function expectedProductionSourceSha(env = process.env) {
  const expected = env.FOUNDRY_EXPECTED_SHA;
  const deployed = env.FOUNDRY_EXPECTED_DEPLOY_SHA;
  const sourceSha = expected || deployed;

  assert.match(String(sourceSha || ''), SOURCE_SHA_PATTERN,
    'FOUNDRY_EXPECTED_SHA or FOUNDRY_EXPECTED_DEPLOY_SHA must contain the exact 40-character MCP source SHA');
  if (expected !== undefined && deployed !== undefined) {
    assert.match(expected, SOURCE_SHA_PATTERN, 'FOUNDRY_EXPECTED_SHA must be a 40-character MCP source SHA');
    assert.match(deployed, SOURCE_SHA_PATTERN, 'FOUNDRY_EXPECTED_DEPLOY_SHA must be a 40-character MCP source SHA');
    assert.equal(expected, deployed,
      'FOUNDRY_EXPECTED_SHA and FOUNDRY_EXPECTED_DEPLOY_SHA must consume the same immutable deploy-step output');
  }
  return sourceSha;
}

export function assertProductionSourceSha(actual, env = process.env) {
  const expected = expectedProductionSourceSha(env);
  assert.equal(actual, expected, 'runtime application source SHA must match the immutable MCP deployment SHA');
  return expected;
}
