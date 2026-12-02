import Ajv2020 from 'ajv/dist/2020';
import { HttpMethod } from '@activepieces/pieces-common';
import { httpClient } from './secure-http';

import { endpoints, serviceName, taskPath, type EndpointSpec } from './contracts';

type Values = Record<string, unknown>;
type JsonSchema = Record<string, unknown>;
type PreparedRequest = {
  method: HttpMethod;
  path: string;
  body: Values;
  query: Values;
  headers: Record<string, string>;
  readOnly: boolean;
  asynchronous: boolean;
  operation: string;
};

export type ActionResult = {
  status: 'pending' | 'succeeded' | 'failed' | 'partial' | 'not_found';
  success: boolean;
  task_id: string;
  trace_id: string;
  media_urls: string[];
  data: unknown;
  result: unknown;
};

const ajv = new Ajv2020({ strict: false, allErrors: false });
const completed = new Set(['complete', 'completed', 'succeeded', 'succeed', 'success', 'finished']);
const failed = new Set(['failed', 'error', 'cancelled', 'canceled', 'rejected']);
const pending = new Set(['pending', 'queued', 'running', 'processing', 'submitted', 'in_progress']);
const mediaKeys = new Set(['video_url']);
const sensitiveKeys = new Set([
  'request', 'request_body', 'user_id', 'actor_user_id', 'credential_id', 'authorization_id',
  'application_id', 'api_key', 'access_token', 'refresh_token', 'authorization', 'headers',
  'supplier', 'supplier_id', 'provider_route', 'upstream', 'upstream_model', 'actual_model', 'secret',
]);
const sensitivePattern = /(^internal(?:_|$)|supplier|upstream|(?:^|_)secret(?:_|$))/i;

function object(value: unknown): Values {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Values
    : {};
}

function string(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function parseResponse(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch { return {}; }
}

function coerce(value: unknown, name: string, schema: JsonSchema): unknown {
  const type = schema.type;
  const alternatives = [...(Array.isArray(schema.oneOf) ? schema.oneOf : []),
    ...(Array.isArray(schema.anyOf) ? schema.anyOf : [])].map(object);
  const possible = new Set(alternatives.map((item) => item.type));
  if (Array.isArray(type)) type.forEach((item) => possible.add(item));
  if (typeof type === 'string') possible.add(type);
  if (typeof value === 'string' && (possible.has('array') || possible.has('object'))) {
    const trimmed = value.trim();
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      try { return JSON.parse(trimmed); } catch { throw new Error(`${name} must be valid JSON.`); }
    }
    if (possible.has('array') && object(schema.items).type === 'string') {
      return trimmed.split('\n').map((part) => part.trim()).filter(Boolean);
    }
    if (possible.has('object')) throw new Error(`${name} must be a JSON object.`);
  }
  if (typeof value === 'string' && (possible.has('number') || possible.has('integer'))) {
    const number = Number(value);
    if (!Number.isFinite(number)) throw new Error(`${name} must be a number.`);
    return number;
  }
  if (typeof value === 'string' && possible.has('boolean') && ['true', 'false'].includes(value.toLowerCase())) {
    return value.toLowerCase() === 'true';
  }
  return value;
}

function checkSchema(value: unknown, schema: JsonSchema, context: string): void {
  const validate = ajv.compile(schema);
  if (!validate(value)) {
    const error = validate.errors?.[0];
    const location = error?.instancePath ? `${context}${error.instancePath}` : context;
    throw new Error(`Invalid ${location}: does not meet the API ${error?.keyword ?? 'schema'} constraint.`);
  }
}

function allowsProperty(schema: JsonSchema, name: string, values: Values): boolean {
  if (name in object(schema.properties)) return true;
  for (const group of ['oneOf', 'anyOf', 'allOf']) {
    for (const entry of Array.isArray(schema[group]) ? schema[group] as unknown[] : []) {
      const branch = object(entry);
      const props = object(branch.properties);
      const matches = ['action', 'mode'].every((key) => {
        const property = object(props[key]);
        if (!(key in values) || (!('enum' in property) && !('const' in property))) return true;
        return Array.isArray(property.enum) ? property.enum.includes(values[key]) : property.const === values[key];
      });
      if (matches && allowsProperty(branch, name, values)) return true;
    }
  }
  return false;
}

function adapt(_service: string, params: Values, _endpoint: EndpointSpec): Values {
  return { ...params };
}

function parseTaskIds(value: unknown): string[] {
  let items: unknown = value;
  if (typeof value === 'string') {
    const text = value.trim();
    if (text.startsWith('[')) {
      try { items = JSON.parse(text); } catch { throw new Error('Task IDs must be a JSON array or a list.'); }
    } else items = text.split(/[,\n]/).map((part) => part.trim()).filter(Boolean);
  }
  if (!Array.isArray(items) || items.length < 1 || items.length > 50 ||
      items.some((item) => typeof item !== 'string' || !item.trim())) {
    throw new Error('Provide 1 to 50 task IDs.');
  }
  const ids = items.map((item) => (item as string).trim());
  if (ids.some((id, index) => ids.slice(0, index).some((other) => sameTaskId(id, other)))) {
    throw new Error('Task IDs must be unique.');
  }
  return ids;
}

function validUrl(value: unknown): boolean {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    const url = new URL(value.trim());
    return ['http:', 'https:'].includes(url.protocol) && Boolean(url.hostname) && !url.username && !url.password;
  } catch { return false; }
}

function finalize(_service: string, body: Values, endpoint: EndpointSpec): void {
  if (endpoint.operation !== 'generate') return;
  const action = string(body.action);
  const models: Record<string, string[]> = {
    generate: ['happyhorse-1.0-t2v', 'happyhorse-1.1-t2v'],
    image_to_video: ['happyhorse-1.0-i2v', 'happyhorse-1.1-i2v'],
    reference_to_video: ['happyhorse-1.0-r2v', 'happyhorse-1.1-r2v'],
    video_edit: ['happyhorse-1.0-video-edit'],
  };
  if (!models[action]?.includes(string(body.model))) throw new Error('Choose a model supported by this action.');
  if (action !== 'image_to_video' && (typeof body.prompt !== 'string' || !body.prompt.trim())) {
    throw new Error('A description is required.');
  }
  if (action === 'image_to_video') {
    if (!validUrl(body.image_url)) throw new Error('Provide a valid first-frame image URL.');
    body.image_url = string(body.image_url).trim();
  }
  if (action === 'video_edit') {
    if (!validUrl(body.video_url)) throw new Error('Provide a valid input video URL.');
    body.video_url = string(body.video_url).trim();
  }
  if (action === 'reference_to_video' || action === 'video_edit') {
    const images = body.image_urls;
    const max = action === 'reference_to_video' ? 9 : 5;
    if ((action === 'reference_to_video' && !Array.isArray(images)) ||
        (images !== undefined && (!Array.isArray(images) || images.length > max || !images.every(validUrl))) ||
        (action === 'reference_to_video' && Array.isArray(images) && images.length === 0)) {
      throw new Error(`Provide ${action === 'reference_to_video' ? '1 to 9' : 'up to 5'} valid reference image URLs.`);
    }
    if (Array.isArray(images)) body.image_urls = images.map((value) => string(value).trim());
  }
  if (body.callback_url !== undefined) {
    if (!validUrl(body.callback_url)) throw new Error('Provide a valid callback URL.');
    body.callback_url = string(body.callback_url).trim();
  }
  if (action !== 'image_to_video') delete body.image_url;
  if (!['reference_to_video', 'video_edit'].includes(action)) delete body.image_urls;
  if (action !== 'video_edit') { delete body.video_url; delete body.audio_setting; }
  if (['image_to_video', 'video_edit'].includes(action)) delete body.ratio;
  if (action === 'video_edit') delete body.duration;
}

export function prepareRequest(tool: string, props: Values): PreparedRequest {
  let endpoint = endpoints[tool];
  if (!endpoint) throw new Error('Unsupported action.');
  const input = Object.fromEntries(Object.entries(props).filter(([, value]) => value !== undefined && value !== null));
  if (endpoint.operation === 'batch') input.ids = parseTaskIds(input.ids);
  if (endpoint.selector) {
    const choice = string(input.action) || endpoint.selector_default || '';
    const selected = endpoint.selector[choice];
    if (!selected || !endpoints[selected]) throw new Error('Unsupported operation.');
    endpoint = endpoints[selected];
  }
  const params = adapt(serviceName, input, endpoint);
  const values: Values = { ...(endpoint.defaults ?? {}), ...params, ...(endpoint.fixed ?? {}) };
  const body: Values = {};
  for (const [name, schema] of Object.entries(endpoint.properties)) {
    if (name in values && values[name] !== '') body[name] = coerce(values[name], name, schema);
    else if (name in values && (endpoint.allow_empty ?? []).includes(name)) body[name] = values[name];
  }
  const queryAction = (endpoint.query_actions ?? []).includes(string(values.action));
  if (!queryAction && 'async' in endpoint.properties && allowsProperty(endpoint.schema, 'async', values)) body.async = true;
  if ('stream' in endpoint.properties && allowsProperty(endpoint.schema, 'stream', values)) body.stream = false;
  if ('response_format' in endpoint.properties && endpoint.media_response) body.response_format = 'url';
  let path = endpoint.path;
  const query: Values = {};
  const headers: Record<string, string> = {};
  for (const parameter of endpoint.parameters ?? []) {
    const inputName = parameter.name.toLowerCase() === 'idempotency-key' ? 'idempotency_key' : parameter.name;
    const value = values[inputName];
    if (value === undefined || value === null || value === '') {
      if (parameter.required) throw new Error(`${inputName} is required.`);
      continue;
    }
    const coerced = coerce(value, inputName, parameter.schema ?? {});
    checkSchema(coerced, parameter.schema ?? {}, inputName);
    if (parameter.in === 'path') path = path.replace(`{${parameter.name}}`, encodeURIComponent(String(coerced)));
    else if (parameter.in === 'query') query[parameter.name] = coerced;
    else if (parameter.in === 'header') headers[parameter.name] = String(coerced);
  }
  finalize(serviceName, body, endpoint);
  checkSchema(body, endpoint.schema, 'parameters');
  if (endpoint.destructive || ['delete', 'archive'].includes(string(body.action))) {
    if (params.confirm !== true) throw new Error('Set Confirm to true for deletion or archive.');
  }
  return {
    method: endpoint.method as HttpMethod,
    path,
    body,
    query,
    headers,
    readOnly: endpoint.method === 'GET' || endpoint.read_only === true || queryAction,
    asynchronous: endpoint.asynchronous === true || body.async === true,
    operation: endpoint.operation,
  };
}

async function request(token: string, prepared: PreparedRequest): Promise<unknown> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(prepared.query)) query.set(key, String(value));
  const suffix = query.size ? `?${query.toString()}` : '';
  try {
    const response = await httpClient.sendRequest<unknown>({
      method: prepared.method,
      url: `https://api.acedata.cloud${prepared.path}${suffix}`,
      headers: {
        Authorization: `Bearer ${token.trim().replace(/^Bearer\s+/i, '')}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...prepared.headers,
      },
      body: prepared.method === HttpMethod.GET || prepared.method === HttpMethod.DELETE ? undefined : prepared.body,
      retries: prepared.readOnly ? 2 : 0,
    });
    return response.body;
  } catch (error) {
    const status = object(object(error).response).status;
    const detail = typeof status === 'number' ? `HTTP ${status}` : 'network error';
    throw new Error(`Ace Data Cloud ${detail}. Check service access and request history before resubmitting.`);
  }
}

function clean(value: unknown, hideMedia = false): unknown {
  if (hideMedia && typeof value === 'string' && /https?:\/\//i.test(value)) return null;
  if (Array.isArray(value)) return value.map((child) => clean(child, hideMedia));
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(object(value))
    .filter(([key]) => !sensitiveKeys.has(key.toLowerCase()) && !sensitivePattern.test(key))
    .filter(([key]) => !hideMedia || !/(^url$|_urls?$)/i.test(key))
    .map(([key, child]) => [key, key === 'error' && child ? 'Operation failed; inspect its task or trace ID.' : clean(child, hideMedia)]));
}

function urls(value: unknown): string[] {
  if (Array.isArray(value)) return [...new Set(value.flatMap(urls))];
  if (value === null || typeof value !== 'object') return [];
  return [...new Set(Object.entries(object(value)).flatMap(([key, child]) =>
    mediaKeys.has(key) && typeof child === 'string' && /^https?:\/\//.test(child) ? [child] : urls(child)))];
}

function states(value: unknown): { states: string[]; errors: boolean } {
  if (Array.isArray(value)) {
    const parts = value.map(states);
    return { states: parts.flatMap((part) => part.states), errors: parts.some((part) => part.errors) };
  }
  if (value === null || typeof value !== 'object') return { states: [], errors: false };
  const item = object(value);
  const own = ['state', 'status'].map((key) => string(item[key]).toLowerCase()).filter(Boolean);
  const children = ['data', 'content', 'task'].map((key) => states(item[key]));
  return {
    states: [...own, ...children.flatMap((part) => part.states)],
    errors: Boolean(item.error) || (item.success === false && !own.some((state) => pending.has(state))) || children.some((part) => part.errors),
  };
}

export function normalizeResult(body: unknown, taskId: string, options: { retrieved?: boolean; synchronous?: boolean; partialAllowed?: boolean } = {}): ActionResult {
  const envelope = object(body);
  if (options.retrieved && Object.keys(envelope).length === 0) {
    throw new Error('Task not found. Check the original task ID and its retention window.');
  }
  const result = parseResponse(options.retrieved && 'response' in envelope ? envelope.response : body);
  const value = object(result);
  const returnedId = string(envelope.id);
  const resultId = string(value.task_id);
  if (options.retrieved && taskId && (!returnedId && !resultId ||
      (returnedId && !sameTaskId(returnedId, taskId)) || (resultId && !sameTaskId(resultId, taskId)))) {
    throw new Error('The response did not match the requested original task.');
  }
  const envelopeTrace = string(envelope.trace_id);
  const resultTrace = string(value.trace_id);
  if (options.retrieved && envelopeTrace && resultTrace && envelopeTrace !== resultTrace) {
    throw new Error('The response did not match the original task trace.');
  }
  const taskRecord = options.retrieved && ('id' in envelope || 'response' in envelope || 'created_at' in envelope || 'finished_at' in envelope);
  const hasFinish = envelope.finished_at !== undefined && envelope.finished_at !== null && envelope.finished_at !== '';
  const unfinished = taskRecord && !hasFinish;
  const outerState = string(envelope.status || envelope.state).toLowerCase();
  const inspected = states(result);
  const media = urls(clean(result));
  const failure = Boolean(envelope.error) || failed.has(outerState) || inspected.errors || inspected.states.some((state) => failed.has(state));
  const explicitPending = unfinished || pending.has(outerState) || inspected.states.some((state) => pending.has(state));
  const terminalStates = inspected.states.length === 0 || inspected.states.every((state) => completed.has(state));
  const synchronous = options.synchronous === true && !taskId;
  const done = !explicitPending && !failure && media.length > 0 && terminalStates && (synchronous || Boolean(options.retrieved && hasFinish));
  if (options.retrieved && hasFinish && !explicitPending && !failure && terminalStates && media.length === 0) {
    throw new Error('The finished task has no final video. Inspect the original task and trace.');
  }
  let status: ActionResult['status'] = 'pending';
  if (failure && !explicitPending) status = 'failed';
  else if (done) status = 'succeeded';
  const data = 'data' in value ? value.data : 'content' in value ? value.content : result;
  return {
    status,
    success: status === 'succeeded',
    task_id: taskId,
    trace_id: resultTrace || envelopeTrace,
    media_urls: status === 'succeeded' ? media : [],
    data: clean(data, status !== 'succeeded'),
    result: clean(result, status !== 'succeeded'),
  };
}

function sameTaskId(a: string, b: string): boolean {
  const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  return uuid.test(a) && uuid.test(b) ? a.toLowerCase() === b.toLowerCase() : a === b;
}

function taskId(body: unknown): string {
  const value = object(body);
  return string(value.task_id) || string(object(value.task).id);
}

export async function invoke(tool: string, props: Values, token: string): Promise<ActionResult> {
  if (!token.trim()) throw new Error('An Ace Data Cloud API key is required.');
  const endpoint = endpoints[tool];
  if (!endpoint) throw new Error('Unsupported action.');
  const partialAllowed = false;
  if (endpoint.operation === 'task') {
    const id = string(props.task_id || props.id).trim();
    const trace = string(props.trace_id).trim();
    if (!id && !trace) throw new Error('A task ID or supported trace ID is required.');
    const lookup: Values = { action: 'retrieve' };
    if (id) lookup.id = id;
    if (trace && 'trace_id' in endpoint.properties) lookup.trace_id = trace;
    const wait = Number(props.wait_seconds ?? 0);
    if (!Number.isInteger(wait) || wait < 0 || wait > 240) throw new Error('Wait seconds must be between 0 and 240.');
    const deadline = Date.now() + wait * 1000;
    while (true) {
      const response = await request(token, { method: HttpMethod.POST, path: taskPath, body: lookup, query: {}, headers: {}, readOnly: true, asynchronous: false, operation: 'task' });
      const result = normalizeResult(response, id || string(object(response).id), { retrieved: true, partialAllowed });
      if (result.status !== 'pending' || Date.now() >= deadline) return result;
      await new Promise((resolve) => setTimeout(resolve, Math.min(5000, Math.max(0, deadline - Date.now()))));
    }
  }
  const prepared = prepareRequest(tool, props);
  const response = await request(token, prepared);
  if (prepared.operation === 'batch') {
    const value = object(response);
    const items = Array.isArray(response) ? response : Array.isArray(value.items) ? value.items : Array.isArray(value.tasks) ? value.tasks : Array.isArray(value.data) ? value.data : null;
    if (!items) throw new Error('The batch response did not contain a task list.');
    const ids = parseTaskIds(props.ids);
    const matched: Array<{ id: string; item: unknown }> = [];
    for (const item of items) {
      if (item === null) continue;
      const id = string(object(item).id) || taskId(item);
      if (!id || !ids.some((requested) => sameTaskId(requested, id)) || matched.some((entry) => sameTaskId(entry.id, id))) {
        throw new Error('The batch response did not match the requested original tasks.');
      }
      matched.push({ id, item });
    }
    const results = ids.map((id) => {
      const entry = matched.find((candidate) => sameTaskId(candidate.id, id));
      return entry ? normalizeResult(entry.item, id, { retrieved: true, partialAllowed }) :
        { status: 'not_found' as const, success: false, task_id: id, trace_id: '', media_urls: [], data: null, result: null };
    });
    const status: ActionResult['status'] = results.every((item) => item.status === 'succeeded') ? 'succeeded' :
      results.some((item) => item.status === 'pending') ? 'pending' :
      results.every((item) => item.status === 'failed') ? 'failed' : 'partial';
    return { status, success: status === 'succeeded', task_id: '', trace_id: '', media_urls: results.flatMap((item: ActionResult) => item.media_urls), data: results, result: { items: results } };
  }
  const id = taskId(response);
  if (prepared.asynchronous && !id) throw new Error('No task ID was returned. Inspect request history before submitting again.');
  return normalizeResult(response, id, { synchronous: !prepared.asynchronous, partialAllowed });
}
