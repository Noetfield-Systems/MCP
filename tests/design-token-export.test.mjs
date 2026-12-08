import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {exportDesignTokens,colorRoles} from '../public/design-token-export.mjs';
const catalog=JSON.parse(await readFile(new URL('../public/design-system-tokens.json',import.meta.url),'utf8'));
test('portable export preserves all five approved editions and every color',()=>{
 const before=JSON.stringify(catalog), result=exportDesignTokens(catalog), themes=result.foundry.theme;
 assert.deepEqual(Object.keys(themes),catalog.themes.map(t=>t.id));
 assert.equal(Object.hasOwn(themes,'nocturne'),false);
 assert.equal(themes.atelier.canvas.$value.hex,'#eae6de');
 for(const theme of catalog.themes) for(const role of colorRoles) {
  const v=themes[theme.id][role].$value;
  assert.equal(v.hex,theme[role].toLowerCase());
  assert.equal(v.colorSpace,'srgb');assert.equal(v.alpha,1);
  assert.equal('#'+v.components.map(x=>Math.round(x*255).toString(16).padStart(2,'0')).join(''),v.hex);
 }
 assert.equal(JSON.stringify(catalog),before);
});
test('invalid colors and duplicate theme IDs fail instead of inventing values',()=>{
 assert.throws(()=>exportDesignTokens({themes:[{...catalog.themes[0],canvas:'invalid'}]}),TypeError);
 assert.throws(()=>exportDesignTokens({themes:[catalog.themes[0],catalog.themes[0]]}),TypeError);
 assert.throws(()=>exportDesignTokens({themes:[]}),TypeError);
});
