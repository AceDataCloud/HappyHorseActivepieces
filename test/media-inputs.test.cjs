const assert = require('node:assert/strict');
const test = require('node:test');
const { prepareRequest, invoke, normalizeResult } = require('../dist/src/lib/client.js');
const { generate, imageToVideo, referenceToVideo, videoEdit, getTask, getTasks } = require('../dist/src/lib/actions.js');
const { httpClient } = require('../dist/src/lib/secure-http.js');
const contract = require('./fixtures/public-catalog.json');

const choices = (property) => property.options.options.map(item => item.value);
const video = 'https://example.test/input.mp4';
const image = 'https://example.test/first.png';

test('all public action and model families and ratios are selectable', () => {
  assert.deepEqual(new Set([generate, imageToVideo, referenceToVideo, videoEdit].flatMap(action => choices(action.props.model))), new Set(contract.models));
  for (const action of [generate, referenceToVideo]) assert.deepEqual(new Set(choices(action.props.ratio)), new Set(contract.ratios));
  for (const action of [generate, imageToVideo, referenceToVideo, videoEdit]) assert.deepEqual(new Set(choices(action.props.resolution)), new Set(contract.resolutions));
  assert.deepEqual(new Set(choices(videoEdit.props.audio_setting)), new Set(contract.audio_settings));
  assert.deepEqual(contract.actions, ['generate', 'image_to_video', 'reference_to_video', 'video_edit']);
  assert.deepEqual(contract.task_actions, ['retrieve', 'retrieve_batch']);
  assert(getTask && getTasks);
});

test('first-frame submission allows an optional prompt and inherits the image ratio', () => {
  const request = prepareRequest('happyhorse_image_to_video', { image_url: ` ${image} `, model: 'happyhorse-1.0-i2v',
    duration: 7, resolution: '1080P', ratio: '16:9', watermark: true, seed: 0, callback_url: 'https://example.test/callback' });
  assert.equal(request.path, '/happyhorse/videos'); assert.equal(request.readOnly, false);
  assert.deepEqual(request.body, { action: 'image_to_video', model: 'happyhorse-1.0-i2v', image_url: image,
    duration: 7, resolution: '1080P', watermark: true, seed: 0, callback_url: 'https://example.test/callback', async: true });
  assert.equal(request.body.prompt, undefined);
  assert.throws(() => prepareRequest('happyhorse_image_to_video', { image_url: image, model: 'happyhorse-1.1-t2v' }), /model/);
  for (const image_url of ['', 'not a URL', 'file:///tmp/image.png', 'https://u:p@example.test/a.png']) {
    assert.throws(() => prepareRequest('happyhorse_image_to_video', { image_url }), /image URL/);
  }
});

test('reference generation accepts 1–9 images, matching models and all public ratios', () => {
  const urls = Array.from({ length: 9 }, (_, i) => `https://example.test/${i}.png`);
  const request = prepareRequest('happyhorse_reference_to_video', { prompt: 'A moving scene', image_urls: urls.join('\n'),
    model: 'happyhorse-1.0-r2v', ratio: '4:3', duration: 15, resolution: '720P' });
  assert.deepEqual(request.body, { action: 'reference_to_video', model: 'happyhorse-1.0-r2v', prompt: 'A moving scene',
    image_urls: urls, resolution: '720P', duration: 15, ratio: '4:3', async: true });
  const single = prepareRequest('happyhorse_reference_to_video', { prompt: 'Scene', image_urls: JSON.stringify([image]) });
  assert.deepEqual(single.body.image_urls, [image]);
  for (const image_urls of ['', '[]', 'not-a-url', JSON.stringify([...urls, image]), '["https://example.test/a.png",2]']) {
    assert.throws(() => prepareRequest('happyhorse_reference_to_video', { prompt: 'Scene', image_urls }), /reference image/);
  }
  assert.throws(() => prepareRequest('happyhorse_reference_to_video', { prompt: ' ', image_urls: image }), /description/);
  assert.throws(() => prepareRequest('happyhorse_reference_to_video', { prompt: 'Scene', image_urls: image, model: 'happyhorse-1.0-i2v' }), /model/);
});

test('video editing accepts zero to five references and inherits input duration and ratio', () => {
  const request = prepareRequest('happyhorse_video_edit', { prompt: 'Add clouds', video_url: video,
    image_urls: JSON.stringify([image, 'http://example.test/ref.png']), audio_setting: 'origin',
    duration: 9, ratio: '9:16', resolution: '1080P', seed: 42 });
  assert.deepEqual(request.body, { action: 'video_edit', model: 'happyhorse-1.0-video-edit', prompt: 'Add clouds', video_url: video,
    image_urls: [image, 'http://example.test/ref.png'], resolution: '1080P', audio_setting: 'origin', seed: 42, async: true });
  assert.equal(prepareRequest('happyhorse_video_edit', { prompt: 'Edit', video_url: video }).body.image_urls, undefined);
  assert.equal(prepareRequest('happyhorse_video_edit', { prompt: 'Edit', video_url: video, image_urls: JSON.stringify(Array(5).fill(image)) }).body.image_urls.length, 5);
  assert.throws(() => prepareRequest('happyhorse_video_edit', { prompt: 'Edit', video_url: video, image_urls: JSON.stringify(Array(6).fill(image)) }), /reference image/);
  assert.throws(() => prepareRequest('happyhorse_video_edit', { prompt: 'Edit', video_url: 'bad' }), /video URL/);
  assert.throws(() => prepareRequest('happyhorse_video_edit', { prompt: 'Edit', video_url: video, model: 'happyhorse-1.1-r2v' }), /model/);
  assert.throws(() => prepareRequest('happyhorse_video_edit', { prompt: 'Edit', video_url: video, audio_setting: 'replace' }), /Invalid/);
});

test('invalid optional parameters fail before any submission', () => {
  assert.throws(() => prepareRequest('happyhorse_generate_video', { prompt: 'Video', seed: -1 }), /Invalid/);
  assert.throws(() => prepareRequest('happyhorse_generate_video', { prompt: 'Video', seed: 2147483648 }), /Invalid/);
  assert.throws(() => prepareRequest('happyhorse_generate_video', { prompt: 'Video', callback_url: 'ftp://example.test/callback' }), /callback/);
  assert.throws(() => prepareRequest('happyhorse_image_to_video', { image_url: image, duration: 2 }), /Invalid/);
});

test('each creation makes one request with no automatic paid retry', async () => {
  const original = httpClient.sendRequest, calls = [];
  httpClient.sendRequest = async request => { calls.push(request); return { status: 200, body: { task_id: `task-${calls.length}` } }; };
  try {
    for (const [action, input] of [
      ['happyhorse_generate_video', { prompt: 'Video' }],
      ['happyhorse_image_to_video', { image_url: image }],
      ['happyhorse_reference_to_video', { prompt: 'Video', image_urls: image }],
      ['happyhorse_video_edit', { prompt: 'Edit', video_url: video }],
    ]) {
      const before = calls.length;
      const result = await invoke(action, input, 'offline-test');
      assert.equal(calls.length, before + 1); assert.equal(calls.at(-1).retries, 0);
      assert.equal(result.task_id, `task-${calls.length}`); assert.equal(result.status, 'pending');
    }
    httpClient.sendRequest = async request => { calls.push(request); throw Object.assign(new Error('limited'), { response: { status: 429 } }); };
    await assert.rejects(invoke('happyhorse_video_edit', { prompt: 'Edit', video_url: video }, 'offline-test'), /429/);
    assert.equal(calls.length, 5);
  } finally { httpClient.sendRequest = original; }
});

test('lookup rejects missing or mismatched tasks and never exposes unfinished video previews', () => {
  assert.throws(() => normalizeResult({}, 'task', { retrieved: true }), /not found/);
  assert.throws(() => normalizeResult({ finished_at: 1, response: { data: [{ video_url: video }] } }, 'task', { retrieved: true }), /original task/);
  assert.throws(() => normalizeResult({ id: 'other', finished_at: null }, 'task', { retrieved: true }), /original task/);
  assert.throws(() => normalizeResult({ id: 'task', finished_at: 1, response: { task_id: 'other' } }, 'task', { retrieved: true }), /original task/);
  assert.throws(() => normalizeResult({ id: 'task', finished_at: 1, response: { success: true, data: [{ image_url: image }] } }, 'task', { retrieved: true }), /no final video/);
  const result = normalizeResult({ id: 'task', response: { task_id: 'task', data: [{ state: 'succeeded', video_url: 'https://example.test/preview.mp4', previews: ['https://example.test/preview2.mp4'] }] } }, 'task', { retrieved: true });
  assert.equal(result.status, 'pending'); assert.deepEqual(result.media_urls, []);
  assert.doesNotMatch(JSON.stringify(result), /example\.test\/preview/);
  const nested = normalizeResult({ id: 'task', finished_at: 1, response: { data: [{ state: 'pending', video_url: video }] } }, 'task', { retrieved: true });
  assert.equal(nested.status, 'pending'); assert.doesNotMatch(JSON.stringify(nested), /input\.mp4/);
  const failed = normalizeResult({ id: 'task', finished_at: 1, state: 'failed', response: { data: [{ video_url: video }] } }, 'task', { retrieved: true });
  assert.equal(failed.status, 'failed'); assert.doesNotMatch(JSON.stringify(failed), /input\.mp4/);
});

test('batch lookup preserves requested order and identifies missing tasks without another creation', async () => {
  const original = httpClient.sendRequest, calls = [];
  httpClient.sendRequest = async request => { calls.push(request); return { status: 200, body: { items: [
    { id: 'second', finished_at: null, response: { data: [{ video_url: 'https://example.test/preview.mp4' }] } },
    null,
    { id: 'first', finished_at: 1, response: { task_id: 'first', success: true, data: [{ state: 'succeeded', video_url: 'https://example.test/final.mp4' }] } },
  ] } }; };
  try {
    const result = await invoke('happyhorse_tasks_retrieve_batch', { ids: 'first, second\nmissing' }, 'offline-test');
    assert.equal(calls.length, 1); assert.deepEqual(calls[0].body, { action: 'retrieve_batch', ids: ['first','second','missing'] });
    assert.deepEqual(result.data.map(item => [item.task_id, item.status]), [['first','succeeded'],['second','pending'],['missing','not_found']]);
    assert.equal(result.status, 'pending'); assert.deepEqual(result.media_urls, ['https://example.test/final.mp4']);
    assert.doesNotMatch(JSON.stringify(result), /preview\.mp4/);
    httpClient.sendRequest = async () => ({ status: 200, body: { items: [{ id: 'other', finished_at: null }] } });
    await assert.rejects(invoke('happyhorse_tasks_retrieve_batch', { ids: 'first' }, 'offline-test'), /original tasks/);
  } finally { httpClient.sendRequest = original; }
});

test('batch rejects duplicate, malformed and oversized ID sets', () => {
  for (const ids of ['', 'a,a', '["a",1]', JSON.stringify(Array.from({ length: 51 }, (_, n) => `task-${n}`))]) {
    assert.throws(() => prepareRequest('happyhorse_tasks_retrieve_batch', { ids }));
  }
});

test('all examples keep empty credentials and disable retries', () => {
  const piece = require('../dist/src/index.js').piece;
  for (const [file, action] of [['quickstart.json','happyhorse_generate_video'], ['image-quickstart.json','happyhorse_image_to_video'],
    ['reference-quickstart.json','happyhorse_reference_to_video'], ['edit-quickstart.json','happyhorse_video_edit'],
    ['batch-quickstart.json','happyhorse_tasks_retrieve_batch']]) {
    const first = require('../examples/' + file).flows[0].trigger.nextAction;
    assert.equal(first.settings.actionName, action);
    for (let step = first; step; step = step.nextAction) {
      assert(piece.getAction(step.settings.actionName));
      assert.equal(step.settings.pieceVersion, require('../package.json').version);
      assert.equal(step.settings.input.auth, '');
      assert.equal(step.settings.errorHandlingOptions.retryOnFailure.value, false);
    }
    if (first.nextAction) assert.equal(first.nextAction.settings.input.task_id, "{{step_1['output']['task_id']}}");
  }
});
