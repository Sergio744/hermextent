import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeResponsesInput,
  chatCompletionToResponse,
  newResponseState,
  chatChunkToResponseEvents,
  responseCompletedEvents,
  responsesSseFrame,
} from '../responses-bridge.mjs';

test('responses input is translated to chat messages', () => {
  const simple = normalizeResponsesInput({ model: 'glm-intl-web:GLM-5-Turbo', input: 'Bonjour' });
  assert.equal(simple.error, undefined);
  assert.deepEqual(simple.body.messages, [{ role: 'user', content: 'Bonjour' }]);
  assert.equal(simple.body.model, 'glm-intl-web:GLM-5-Turbo');

  const withInstructions = normalizeResponsesInput({
    model: 'deepseek-web:deepseek-chat',
    instructions: 'Sois bref.',
    input: [{ role: 'user', content: [{ type: 'input_text', text: 'Salut' }] }],
  });
  assert.deepEqual(withInstructions.body.messages, [
    { role: 'system', content: 'Sois bref.' },
    { role: 'user', content: 'Salut' },
  ]);

  const tools = normalizeResponsesInput({
    model: 'glm-intl-web:GLM-5-Turbo',
    input: 'liste les fichiers',
    tools: [{ type: 'function', name: 'ls', description: 'liste', parameters: { type: 'object', properties: {} } }],
  });
  assert.deepEqual(tools.body.tools, [{ type: 'function', function: { name: 'ls', description: 'liste', parameters: { type: 'object', properties: {} } } }]);
});

test('responses input rejects what cannot be represented', () => {
  assert.match(normalizeResponsesInput({ model: 'x:y' }).error, /input/);
  assert.match(normalizeResponsesInput({ input: 'hi' }).error, /model/);
  assert.match(normalizeResponsesInput({ model: 'x:y', input: [{ type: 'computer_call' }] }).error, /non pris en charge/);
  assert.match(normalizeResponsesInput({ model: 'x:y', input: 42 }).error, /tableau/);
});

test('tool call round trip survives the Responses translation', () => {
  const normalized = normalizeResponsesInput({
    model: 'glm-intl-web:GLM-5-Turbo',
    input: [
      { role: 'user', content: 'lis package.json' },
      { type: 'function_call', call_id: 'call_1', name: 'read_file', arguments: '{"path":"package.json"}' },
      { type: 'function_call_output', call_id: 'call_1', output: '{"name":"x"}' },
    ],
  });
  assert.equal(normalized.body.messages[1].tool_calls[0].function.name, 'read_file');
  assert.equal(normalized.body.messages[2].role, 'tool');
  assert.equal(normalized.body.messages[2].tool_call_id, 'call_1');
});

test('a chat completion becomes a completed Responses object', () => {
  const response = chatCompletionToResponse(
    { choices: [{ message: { role: 'assistant', content: 'Voilà.' } }], usage: { prompt_tokens: 7, completion_tokens: 3, total_tokens: 10 } },
    { model: 'glm-intl-web:GLM-5-Turbo', requestId: 'resp_test' },
  );
  assert.equal(response.object, 'response');
  assert.equal(response.status, 'completed');
  assert.equal(response.output_text, 'Voilà.');
  assert.equal(response.output[0].content[0].type, 'output_text');
  assert.deepEqual(response.usage, { input_tokens: 7, output_tokens: 3, total_tokens: 10 });
});

test('streamed chat chunks produce the full Responses event sequence', () => {
  const state = newResponseState({ model: 'm', requestId: 'resp_stream' });
  const frames = [];
  const collect = events => { for (const event of events) frames.push(responsesSseFrame(event)); };
  collect(chatChunkToResponseEvents({}, state));
  collect(chatChunkToResponseEvents({ choices: [{ delta: { content: 'Bon' } }] }, state));
  collect(chatChunkToResponseEvents({ choices: [{ delta: { content: 'jour' } }] }, state));
  collect(responseCompletedEvents(state, { prompt_tokens: 2, completion_tokens: 2, total_tokens: 4 }));

  const raw = frames.join('');
  assert.match(raw, /event: response\.created/);
  assert.match(raw, /event: response\.output_text\.delta/);
  assert.match(raw, /"delta":"Bon"/);
  assert.match(raw, /event: response\.output_text\.done/);
  assert.match(raw, /event: response\.completed/);
  assert.match(raw, /"output_text":"Bonjour"/);
  assert.match(raw, /"total_tokens":4/);
  assert.equal(state.completed, true);
});
