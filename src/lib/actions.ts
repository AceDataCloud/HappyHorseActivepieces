import { createAction, Property } from '@activepieces/pieces-framework';
import { pieceAuth } from './auth';
import { invoke } from './client';

const model = (family: 't2v' | 'i2v' | 'r2v') => Property.StaticDropdown({
  displayName: 'Model', description: 'Check the current price before creating a task.', required: true,
  defaultValue: `happyhorse-1.1-${family}`, options: { options: [
    { label: 'HappyHorse 1.1', value: `happyhorse-1.1-${family}` },
    { label: 'HappyHorse 1.0', value: `happyhorse-1.0-${family}` },
  ] },
});
const resolution = Property.StaticDropdown({ displayName: 'Resolution', description: 'Resolution changes cost.',
  required: true, defaultValue: '720P', options: { options: ['720P', '1080P'].map(value => ({ label: value, value })) } });
const duration = Property.Number({ displayName: 'Duration in seconds', description: 'Whole seconds from 3 to 15. Duration changes cost.',
  required: true, defaultValue: 3 });
const ratio = Property.StaticDropdown({ displayName: 'Aspect ratio', description: 'Output video shape.',
  required: true, defaultValue: '16:9', options: { options: ['16:9', '9:16', '1:1', '4:3', '3:4'].map(value => ({ label: value, value })) } });
const watermark = Property.Checkbox({ displayName: 'Add watermark', required: false, defaultValue: false });
const seed = Property.Number({ displayName: 'Seed', description: 'Optional integer from 0 to 2147483647.', required: false });
const callback_url = Property.ShortText({ displayName: 'Callback URL', required: false,
  description: 'Optional HTTP(S) endpoint that receives the completed task result. Keep the result private.' });

export const generate = createAction({
  name: 'happyhorse_generate_video', displayName: 'Create HappyHorse task',
  description: 'Create a video from text once; then query its task ID. Creation may be billable.', auth: pieceAuth,
  props: {
    model: model('t2v'),
    prompt: Property.LongText({ displayName: 'Video description', description: 'Describe the video. Creation returns a task ID, not a finished video.', required: true }),
    duration, resolution, ratio, watermark, seed, callback_url,
  },
  async run(context) { return invoke('happyhorse_generate_video', context.propsValue, context.auth.secret_text); },
});

export const imageToVideo = createAction({
  name: 'happyhorse_image_to_video', displayName: 'Animate a HappyHorse image',
  description: 'Create a video from a first-frame image; then query its original task ID.', auth: pieceAuth,
  props: {
    model: model('i2v'),
    image_url: Property.ShortText({ displayName: 'First-frame image URL', description: 'Publicly accessible HTTP(S) image URL.', required: true }),
    prompt: Property.LongText({ displayName: 'Video description', description: 'Optional motion or scene description.', required: false }),
    duration, resolution, watermark, seed, callback_url,
  },
  async run(context) { return invoke('happyhorse_image_to_video', context.propsValue, context.auth.secret_text); },
});

export const referenceToVideo = createAction({
  name: 'happyhorse_reference_to_video', displayName: 'Create HappyHorse video from references',
  description: 'Use 1–9 reference images to create a video; then query its original task ID.', auth: pieceAuth,
  props: {
    model: model('r2v'),
    prompt: Property.LongText({ displayName: 'Video description', required: true }),
    image_urls: Property.LongText({ displayName: 'Reference image URLs', required: true,
      description: '1–9 publicly accessible HTTP(S) image URLs, one per line or a JSON array.' }),
    duration, resolution, ratio, watermark, seed, callback_url,
  },
  async run(context) { return invoke('happyhorse_reference_to_video', context.propsValue, context.auth.secret_text); },
});

export const videoEdit = createAction({
  name: 'happyhorse_video_edit', displayName: 'Edit a HappyHorse video',
  description: 'Edit one video; billing uses the combined input and output duration. Query the original task ID.', auth: pieceAuth,
  props: {
    model: Property.StaticDropdown({ displayName: 'Model', required: true, defaultValue: 'happyhorse-1.0-video-edit',
      options: { options: [{ label: 'HappyHorse 1.0 Video Edit', value: 'happyhorse-1.0-video-edit' }] } }),
    prompt: Property.LongText({ displayName: 'Edit description', required: true }),
    video_url: Property.ShortText({ displayName: 'Input video URL', description: 'Publicly accessible HTTP(S) video URL.', required: true }),
    image_urls: Property.LongText({ displayName: 'Reference image URLs', required: false,
      description: 'Optional: up to 5 publicly accessible HTTP(S) image URLs, one per line or a JSON array.' }),
    resolution,
    audio_setting: Property.StaticDropdown({ displayName: 'Audio', required: true, defaultValue: 'auto',
      description: 'Choose automatic audio or preserve the input video audio.',
      options: { options: [{ label: 'Automatic', value: 'auto' }, { label: 'Keep original', value: 'origin' }] } }),
    watermark, seed, callback_url,
  },
  async run(context) { return invoke('happyhorse_video_edit', context.propsValue, context.auth.secret_text); },
});

export const getTask = createAction({
  name: 'happyhorse_task_retrieve', displayName: 'Get HappyHorse task', description: 'Read one existing task ID. Pending previews are not final media.', auth: pieceAuth,
  props: { task_id: Property.ShortText({displayName:'Task ID',description:'Map the task_id from creation; do not rerun creation while polling.',required:true}), wait_seconds:Property.Number({displayName:'Wait up to seconds',description:'0 reads once; up to 240 waits for the same task.',required:false,defaultValue:0}) },
  async run(context) { return invoke('happyhorse_task_retrieve',context.propsValue,context.auth.secret_text); },
});

export const getTasks = createAction({
  name: 'happyhorse_tasks_retrieve_batch', displayName: 'Get HappyHorse tasks',
  description: 'Read up to 50 existing task IDs in one request. Missing tasks are identified individually.', auth: pieceAuth,
  props: { ids: Property.LongText({ displayName: 'Task IDs', required: true,
    description: '1–50 original task IDs, one per line, comma-separated, or a JSON array.' }) },
  async run(context) { return invoke('happyhorse_tasks_retrieve_batch', context.propsValue, context.auth.secret_text); },
});
