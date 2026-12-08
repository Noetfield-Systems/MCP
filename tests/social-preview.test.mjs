import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const cases=[["public/index.html","social-preview.png"]];
for(const [file,image] of cases)test('crawler metadata '+file,()=>{
 const html=readFileSync(resolve(file),'utf8').split('</head>')[0];
 const read=(key)=>{const tags=[...html.matchAll(/<meta\b[^>]*(?:name|property)="([^"]+)"[^>]*content="([^"]*)"[^>]*>/g)].filter(m=>m[1]===key);assert.equal(tags.length,1,key+' unique');return tags[0][2]};
 const canonical=html.match(/<link\b[^>]*rel="canonical"[^>]*href="([^"]+)"/)[1];
 assert.equal(read('author'),'Noetfield Systems Inc.');assert.equal(read('publisher'),'Noetfield Systems Inc.');assert.equal(read('publish_date'),'2026-12-07');assert.equal(read('article:published_time'),'2026-12-07');assert.equal(read('article:publisher'),'https://noetfield.com/');
 assert.equal(read('og:type'),'website');assert.equal(read('og:url'),canonical);assert.ok(read('og:site_name'));assert.ok(read('og:title'));assert.ok(read('og:description').length>=100);assert.equal(read('description'),read('og:description'));
 assert.equal(read('og:image'),new URL('/'+image,canonical).href);assert.equal(read('og:image:secure_url'),read('og:image'));assert.equal(read('og:image:width'),'1200');assert.equal(read('og:image:height'),'630');assert.equal(read('og:image:type'),'image/png');assert.ok(read('og:image:alt'));assert.equal(read('twitter:card'),'summary_large_image');assert.equal(read('twitter:image'),read('og:image'));
 const png=readFileSync(resolve('public',image));assert.deepEqual([...png.subarray(0,8)],[137,80,78,71,13,10,26,10]);assert.equal(png.readUInt32BE(16),1200);assert.equal(png.readUInt32BE(20),630);assert.ok(png.length<300000);
});
