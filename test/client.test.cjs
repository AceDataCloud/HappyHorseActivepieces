const assert = require('node:assert/strict');
const test = require('node:test');
const { prepareRequest, normalizeResult } = require('../dist/src/lib/client.js');
test('creation rejects missing prompt and invalid public parameters', () => {
  assert.throws(() => prepareRequest('happyhorse_generate_video', {}), /description|model|Invalid/);
  assert.throws(() => prepareRequest('happyhorse_generate_video', {prompt:'Test', model:'unapproved-model'}), /model|Invalid/);
  assert.throws(() => prepareRequest('happyhorse_generate_video', {prompt:'Test', model:'happyhorse-1.1-t2v',duration:2}), /Invalid/);
});
test('pending preview cannot be exposed as final output', () => {
  const result=normalizeResult({id:'same-id',finished_at:null,response:{state:'succeeded',data:[{video_url:'https://example.com/preview.mp4'}]}},'same-id',{retrieved:true});
  assert.equal(result.status,'pending');assert.deepEqual(result.media_urls,[]);assert.doesNotMatch(JSON.stringify(result),/preview\.mp4/);
});
test('terminal failure preserves failed state and hides media', () => {
  const result=normalizeResult({id:'same-id',finished_at:'2026-10-18',response:{state:'failed',error:'private',video_url:'https://example.com/preview.mp4'}},'same-id',{retrieved:true});
  assert.equal(result.status,'failed');assert.deepEqual(result.media_urls,[]);assert.equal(JSON.stringify(result).includes('private'),false);assert.doesNotMatch(JSON.stringify(result),/preview\.mp4/);
});
