// Bridge between the OpenAI Responses API (/v1/responses) and the Chat Completions API this
// gateway actually implements on top of web sessions.
//
// Why it exists: several harnesses (OpenBot, Qoder's desktop app, Codex-style clients) can be
// configured to speak either protocol. Supporting the Responses shape means the user never has
// to care which one their harness picked. Everything here is pure translation so it can be
// tested without a browser.

const OUTPUT_ID_PREFIX = 'msg_';

export function normalizeResponsesInput(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { error: 'Le corps doit être un objet JSON.' };
  }
  const messages = [];
  const instructions = typeof payload.instructions === 'string' ? payload.instructions.trim() : '';
  if (instructions) messages.push({ role: 'system', content: instructions });

  const input = payload.input ?? payload.messages;
  if (typeof input === 'string') {
    messages.push({ role: 'user', content: input });
  } else if (Array.isArray(input)) {
    for (const item of input) {
      if (!item || typeof item !== 'object') return { error: 'Élément d’input invalide.' };
      if (item.type === 'function_call_output') {
        messages.push({ role: 'tool', tool_call_id: String(item.call_id || ''), content: stringifyContent(item.output) });
        continue;
      }
      if (item.type === 'function_call') {
        messages.push({
          role: 'assistant',
          content: '',
          tool_calls: [{
            id: String(item.call_id || item.id || ''),
            type: 'function',
            function: { name: String(item.name || ''), arguments: typeof item.arguments === 'string' ? item.arguments : JSON.stringify(item.arguments ?? {}) },
          }],
        });
        continue;
      }
      if (item.role) {
        messages.push({ role: String(item.role), content: stringifyContent(item.content) });
        continue;
      }
      if (typeof item.text === 'string') {
        messages.push({ role: 'user', content: item.text });
        continue;
      }
      return { error: `Élément d’input non pris en charge : ${String(item.type || 'inconnu')}.` };
    }
  } else if (input != null) {
    return { error: 'Le champ input doit être une chaîne ou un tableau.' };
  }

  if (!messages.length) return { error: 'Le champ input est requis.' };
  if (typeof payload.model !== 'string' || !payload.model.trim()) return { error: 'Le champ model est requis.' };
  if (messages.length > 1000) return { error: 'Trop de messages.' };

  const body = {
    model: payload.model,
    messages,
    stream: Boolean(payload.stream),
  };
  if (Array.isArray(payload.tools)) {
    body.tools = payload.tools
      .filter(tool => tool && typeof tool === 'object')
      .map(tool => {
        if (tool.type === 'function' && tool.name) {
          return { type: 'function', function: { name: String(tool.name), description: String(tool.description || ''), parameters: tool.parameters } };
        }
        // Chat-completions-shaped tool passed through unchanged.
        if (tool.function?.name) return tool;
        return undefined;
      })
      .filter(Boolean);
  }
  if (typeof payload.temperature === 'number') body.temperature = payload.temperature;
  if (typeof payload.max_output_tokens === 'number') body.max_tokens = payload.max_output_tokens;
  if (payload.parallel_tool_calls === false) body.parallel_tool_calls = false;
  return { body, instructions };
}

function stringifyContent(content) {
  if (content == null) return '';
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.map(part => {
      if (typeof part === 'string') return part;
      if (part && typeof part === 'object') {
        if (typeof part.text === 'string') return part.text;
        if (typeof part.content === 'string') return part.content;
      }
      return '';
    }).join('');
  }
  if (typeof content === 'object') {
    if (typeof content.text === 'string') return content.text;
    return JSON.stringify(content);
  }
  return String(content);
}

export function newResponseState({ model, requestId }) {
  return {
    id: requestId,
    model,
    outputId: `${OUTPUT_ID_PREFIX}${requestId.replace(/^resp_/, '')}`,
    createdAt: Math.floor(Date.now() / 1000),
    text: '',
    toolCalls: [],
    started: false,
    completed: false,
  };
}

function responseObject(state, status) {
  return {
    id: state.id,
    object: 'response',
    created_at: state.createdAt,
    status,
    model: state.model,
    output: status === 'completed' ? completedOutput(state) : [],
    parallel_tool_calls: true,
    tool_choice: 'auto',
    tools: [],
  };
}

function completedOutput(state) {
  const output = [];
  if (state.text) {
    output.push({
      type: 'message',
      id: state.outputId,
      role: 'assistant',
      status: 'completed',
      content: [{ type: 'output_text', text: state.text, annotations: [] }],
    });
  }
  for (const call of state.toolCalls) {
    output.push({
      type: 'function_call',
      id: call.id,
      call_id: call.id,
      name: call.function.name,
      arguments: typeof call.function.arguments === 'string' ? call.function.arguments : JSON.stringify(call.function.arguments ?? {}),
      status: 'completed',
    });
  }
  return output;
}

export function chatCompletionToResponse(chat, { model, requestId }) {
  const state = newResponseState({ model, requestId });
  const message = chat?.choices?.[0]?.message ?? {};
  state.text = typeof message.content === 'string' ? message.content : '';
  state.toolCalls = Array.isArray(message.tool_calls) ? message.tool_calls : [];
  const usage = chat?.usage ?? {};
  return {
    ...responseObject(state, 'completed'),
    output_text: state.text,
    usage: {
      input_tokens: Number(usage.prompt_tokens || 0),
      output_tokens: Number(usage.completion_tokens || 0),
      total_tokens: Number(usage.total_tokens || 0),
    },
  };
}

// Turns one Chat Completions SSE payload into the Responses events the client expects.
export function chatChunkToResponseEvents(chunk, state) {
  const events = [];
  if (!state.started) {
    state.started = true;
    events.push({ event: 'response.created', data: { type: 'response.created', response: responseObject(state, 'in_progress') } });
    events.push({
      event: 'response.output_item.added',
      data: {
        type: 'response.output_item.added',
        output_index: 0,
        item: { id: state.outputId, type: 'message', role: 'assistant', status: 'in_progress', content: [] },
      },
    });
    events.push({
      event: 'response.content_part.added',
      data: { type: 'response.content_part.added', item_id: state.outputId, output_index: 0, content_index: 0, part: { type: 'output_text', text: '', annotations: [] } },
    });
  }

  const delta = chunk?.choices?.[0]?.delta ?? {};
  if (typeof delta.content === 'string' && delta.content) {
    state.text += delta.content;
    events.push({
      event: 'response.output_text.delta',
      data: { type: 'response.output_text.delta', item_id: state.outputId, output_index: 0, content_index: 0, delta: delta.content },
    });
  }
  if (Array.isArray(delta.tool_calls)) {
    for (const call of delta.tool_calls) {
      const index = Number(call.index ?? state.toolCalls.length);
      const existing = state.toolCalls[index] ??= { id: call.id || `call_${index}`, type: 'function', function: { name: '', arguments: '' } };
      if (call.id) existing.id = call.id;
      if (call.function?.name) existing.function.name = call.function.name;
      if (typeof call.function?.arguments === 'string') existing.function.arguments += call.function.arguments;
    }
  }
  return events;
}

export function responseCompletedEvents(state, usage) {
  const events = [];
  if (!state.started) {
    // A provider that returned no text at all still needs a well-formed lifecycle.
    state.started = true;
    events.push({ event: 'response.created', data: { type: 'response.created', response: responseObject(state, 'in_progress') } });
  }
  events.push({ event: 'response.output_text.done', data: { type: 'response.output_text.done', item_id: state.outputId, output_index: 0, content_index: 0, text: state.text } });
  events.push({
    event: 'response.output_item.done',
    data: {
      type: 'response.output_item.done',
      output_index: 0,
      item: { id: state.outputId, type: 'message', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: state.text, annotations: [] }] },
    },
  });
  const total = Number(usage?.total_tokens || 0);
  const usageOut = total
    ? { input_tokens: Number(usage.prompt_tokens || 0), output_tokens: Number(usage.completion_tokens || 0), total_tokens: total }
    : undefined;
  const completed = { ...responseObject(state, 'completed'), output_text: state.text };
  if (usageOut) completed.usage = usageOut;
  events.push({ event: 'response.completed', data: { type: 'response.completed', response: completed } });
  state.completed = true;
  return events;
}

export function responsesSseFrame({ event, data }) {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}
