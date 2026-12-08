import test from 'node:test';
import assert from 'node:assert/strict';
import { ChatStore } from '../../src/chat/store.ts';
import { chatClient, type ChatClient, type ChatRequest } from '../../src/chat/client.ts';
import { chatStorageKey } from '../../src/chat/storage.ts';
import type { ChatStorage } from '../../src/chat/types.ts';
import { deriveTopicTitle } from '../../shared/topic-title.ts';

function memoryStorage(): ChatStorage {
  const entries = new Map<string, string>();
  return {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => {
      entries.set(key, value);
    },
  };
}

async function until(predicate: () => boolean) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.fail('Expected chat state was not reached');
}

test('unconfigured chat stores only user text and never calls the adapter', () => {
  const storage = memoryStorage();
  const store = new ChatStore(
    {
      configured: false,
      stream() {
        assert.fail('No adapter call is allowed');
      },
    },
    storage,
  );
  assert.equal(store.send(null, '  '), null);
  const id = store.send(null, ' Hello ');
  assert.ok(id);
  assert.equal(store.getSnapshot().conversations[0].messages[0].content, 'Hello');
  assert.equal(store.getSnapshot().conversations[0].messages[0].delivery, 'local');
  assert.equal(store.getSnapshot().conversations[0].messages.length, 1);
  assert.equal(store.getSnapshot().requests[id].phase, 'unconfigured');
  const restored = new ChatStore(chatClient, storage);
  assert.equal(restored.getSnapshot().conversations[0].id, id);
});

test('configured adapter streams into the correct conversation and persists the result', async () => {
  const storage = memoryStorage();
  const client: ChatClient = {
    configured: true,
    async *stream(request) {
      assert.equal(request.messages[0].content, 'Integration test input');
      yield { type: 'delta', text: 'Test fixture ' };
      yield { type: 'delta', text: 'only.' };
      yield { type: 'done' };
    },
  };
  const store = new ChatStore(client, storage);
  const id = store.send(null, 'Integration test input')!;
  await until(() => store.getSnapshot().requests[id]?.phase === 'complete');
  const messages = store.getSnapshot().conversations[0].messages;
  assert.equal(messages.length, 2);
  assert.equal(messages[1].role, 'assistant');
  assert.equal(messages[1].content, 'Test fixture only.');
  assert.equal(messages[1].interrupted, false);
  assert.equal(
    new ChatStore(client, storage).getSnapshot().conversations[0].messages[1].content,
    'Test fixture only.',
  );
});

test('stop aborts the request and late events cannot modify the conversation', async () => {
  let release: (() => void) | undefined;
  let receivedRequest: ChatRequest | undefined;
  const paused = new Promise<void>((resolve) => {
    release = resolve;
  });
  const client: ChatClient = {
    configured: true,
    async *stream(request) {
      receivedRequest = request;
      yield { type: 'delta', text: 'Partial fixture.' };
      await paused;
      yield { type: 'delta', text: ' This must be ignored.' };
    },
  };
  const store = new ChatStore(client, memoryStorage());
  const id = store.send(null, 'Start test')!;
  await until(() => store.getSnapshot().requests[id]?.phase === 'generating');
  store.stop(id);
  assert.equal(receivedRequest?.signal.aborted, true);
  release?.();
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(store.getSnapshot().requests[id].phase, 'stopped');
  assert.equal(store.getSnapshot().conversations[0].messages[1].content, 'Partial fixture.');
  assert.equal(store.getSnapshot().conversations[0].messages[1].interrupted, true);
});

test('a failed request is retryable without duplicating the user message', async () => {
  let attempt = 0;
  const client: ChatClient = {
    configured: true,
    async *stream() {
      attempt++;
      if (attempt === 1) throw new Error('Test-only connection failure');
      yield { type: 'delta', text: 'Retry fixture.' };
    },
  };
  const store = new ChatStore(client, memoryStorage());
  const id = store.send(null, 'Keep this question')!;
  await until(() => store.getSnapshot().requests[id]?.phase === 'error');
  store.retry(id);
  await until(() => store.getSnapshot().requests[id]?.phase === 'complete');
  assert.equal(
    store.getSnapshot().conversations[0].messages.filter((message) => message.role === 'user')
      .length,
    1,
  );
  assert.equal(store.getSnapshot().conversations[0].messages[1].content, 'Retry fixture.');
});

test('empty backend results are reported as errors, not fabricated answers', async () => {
  const client: ChatClient = {
    configured: true,
    async *stream() {
      yield { type: 'done' };
    },
  };
  const store = new ChatStore(client, memoryStorage());
  const id = store.send(null, 'A question')!;
  await until(() => store.getSnapshot().requests[id]?.phase === 'error');
  assert.equal(store.getSnapshot().conversations[0].messages.length, 1);
});

test('conversations can be renamed and deleted with persistence', () => {
  const storage = memoryStorage();
  const store = new ChatStore({ configured: false, stream: () => assert.fail('No adapter') }, storage);
  const id = store.send(null, 'A conversation to keep tidy')!;
  assert.equal(store.rename(id, '  A   clearer title  '), true);
  assert.equal(store.getSnapshot().conversations[0].title, 'A clearer title');
  assert.equal(store.rename(id, '   '), false);
  assert.equal(store.rename('missing-id', 'Nothing here'), false);
  assert.equal(new ChatStore(chatClient, storage).getSnapshot().conversations[0].title, 'A clearer title');
  assert.equal(store.delete(id), true);
  assert.equal(store.getSnapshot().conversations.length, 0);
  assert.equal(store.getSnapshot().requests[id], undefined);
  assert.equal(new ChatStore(chatClient, storage).getSnapshot().conversations.length, 0);
  assert.equal(store.delete(id), false);
});

test('deleting a conversation stops its running request', async () => {
  let release: (() => void) | undefined;
  const paused = new Promise<void>((resolve) => {
    release = resolve;
  });
  let signal: AbortSignal | undefined;
  const store = new ChatStore(
    {
      configured: true,
      async *stream(request) {
        signal = request.signal;
        yield { type: 'delta', text: 'Partial fixture.' };
        await paused;
      },
    },
    memoryStorage(),
  );
  const id = store.send(null, 'Start then delete')!;
  await until(() => store.getSnapshot().requests[id]?.phase === 'generating');
  store.delete(id);
  assert.equal(signal?.aborted, true);
  assert.equal(store.getSnapshot().conversations.length, 0);
  release?.();
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(store.getSnapshot().conversations.length, 0);
});

test('corrupt storage and write failures do not prevent local use', () => {
  const storage = memoryStorage();
  storage.setItem(chatStorageKey, '{malformed');
  const store = new ChatStore(chatClient, storage);
  assert.equal(store.getSnapshot().conversations.length, 0);
  const failed = new ChatStore(chatClient, {
    getItem: () => null,
    setItem: () => {
      throw new Error('Quota');
    },
  });
  assert.ok(failed.send(null, 'Keep this in memory'));
  assert.equal(failed.getSnapshot().storageAvailable, false);
  assert.equal(failed.getSnapshot().conversations[0].messages[0].content, 'Keep this in memory');
});

test('conversations automatically rename according to topic and respect manual renames', async () => {
  assert.equal(deriveTopicTitle([{ role: 'user', content: 'hi' }]), 'New conversation');
  assert.equal(
    deriveTopicTitle([
      { role: 'user', content: 'hi' },
      { role: 'assistant', content: 'Hello! How can I help?' },
      { role: 'user', content: 'Can you help me debug a React useEffect infinite loop?' },
    ]),
    'React useEffect infinite loop',
  );

  const storage = memoryStorage();
  const client: ChatClient = {
    configured: true,
    async *stream(request) {
      yield { type: 'delta', text: 'Reply to ' + request.messages.at(-1)?.content };
      if (request.messages.some((m) => m.content.includes('TypeScript'))) {
        yield { type: 'title', title: 'TypeScript Generics Guide' };
      }
      yield { type: 'done' };
    },
  };
  const store = new ChatStore(client, storage);
  const id = store.send(null, 'hi')!;
  assert.equal(store.getSnapshot().conversations[0].title, 'New conversation');
  await until(() => store.getSnapshot().requests[id]?.phase === 'complete');

  store.send(id, 'Explain TypeScript generics');
  await until(() => store.getSnapshot().requests[id]?.phase === 'complete');
  assert.equal(store.getSnapshot().conversations[0].title, 'TypeScript Generics Guide');

  // Manual rename sets customTitle and prevents subsequent auto-renaming.
  assert.equal(store.rename(id, 'My Custom Notes'), true);
  assert.equal(store.getSnapshot().conversations[0].customTitle, true);
  store.send(id, 'Write a Python CSV parser');
  await until(() => store.getSnapshot().requests[id]?.phase === 'complete');
  assert.equal(store.getSnapshot().conversations[0].title, 'My Custom Notes');
  assert.equal(new ChatStore(client, storage).getSnapshot().conversations[0].customTitle, true);
});
