// Portable DTCG color export derived from the existing Foundry catalog. No runtime theme mutation.
export const colorRoles = Object.freeze(['canvas','surface','raised','rail','border','control','text','muted','accent','primary','onPrimary','selection','success','warning','danger','art']);
function toColor(hex) {
  if (typeof hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(hex)) throw new TypeError('Expected six-digit sRGB hex color');
  return {colorSpace:'srgb',components:[1,3,5].map(i=>Number.parseInt(hex.slice(i,i+2),16)/255),alpha:1,hex:hex.toLowerCase()};
}
export function exportDesignTokens(catalog) {
  if (!catalog || !Array.isArray(catalog.themes) || !catalog.themes.length) throw new TypeError('Expected Foundry theme catalog');
  const themes=Object.create(null);
  for (const theme of catalog.themes) {
    if (!theme || typeof theme.id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(theme.id) || Object.hasOwn(themes,theme.id)) throw new TypeError('Invalid or duplicate theme ID');
    const group={$description:theme.name+' — '+theme.mode,$type:'color'};
    for (const role of colorRoles) group[role]={$value:toColor(theme[role])};
    themes[theme.id]=group;
  }
  return {foundry:{ $description:'Derived from Foundry catalog '+catalog.version+'; not a computed CSS snapshot',theme:themes }};
}
