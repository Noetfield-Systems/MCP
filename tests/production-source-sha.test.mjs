import test from 'node:test';
import assert from 'node:assert/strict';
import {assertProductionSourceSha, expectedProductionSourceSha} from '../scripts/production-source-sha.mjs';

const SOURCE_SHA = '0ca3bf041d44bbc9f622bc8c31c22b140caa07e6';
const OTHER_SHA = '08153e17040e1de40594cea4d5a4f45a992c8de1';

test('accepts the immutable MCP deploy output when both expected SHA variables agree', () => {
  const env = {FOUNDRY_EXPECTED_SHA: SOURCE_SHA, FOUNDRY_EXPECTED_DEPLOY_SHA: SOURCE_SHA};
  assert.equal(expectedProductionSourceSha(env), SOURCE_SHA);
  assert.equal(assertProductionSourceSha(SOURCE_SHA, env), SOURCE_SHA);
});

test('accepts one explicit MCP expected SHA for the canonical MCP repository workflow', () => {
  assert.equal(expectedProductionSourceSha({FOUNDRY_EXPECTED_SHA: SOURCE_SHA}), SOURCE_SHA);
  assert.equal(expectedProductionSourceSha({FOUNDRY_EXPECTED_DEPLOY_SHA: SOURCE_SHA}), SOURCE_SHA);
});

test('never falls back to the orchestrator GITHUB_SHA', () => {
  assert.throws(() => expectedProductionSourceSha({GITHUB_SHA: SOURCE_SHA}), /FOUNDRY_EXPECTED_SHA/);
});

test('rejects missing or malformed application SHA values', () => {
  assert.throws(() => expectedProductionSourceSha({}), /40-character MCP source SHA/);
  assert.throws(() => expectedProductionSourceSha({FOUNDRY_EXPECTED_SHA: 'abc'}), /40-character MCP source SHA/);
});

test('rejects independently computed or mismatched expected SHA values', () => {
  assert.throws(() => expectedProductionSourceSha({FOUNDRY_EXPECTED_SHA: SOURCE_SHA, FOUNDRY_EXPECTED_DEPLOY_SHA: OTHER_SHA}), /same immutable deploy-step output/);
});

test('rejects runtime readback that does not equal the immutable deploy output', () => {
  assert.throws(() => assertProductionSourceSha(OTHER_SHA, {FOUNDRY_EXPECTED_SHA: SOURCE_SHA, FOUNDRY_EXPECTED_DEPLOY_SHA: SOURCE_SHA}), /runtime application source SHA/);
});
