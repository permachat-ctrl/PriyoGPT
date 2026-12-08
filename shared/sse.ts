export type ServerEvent = { event: string; data: string };

/** Bounded, incremental SSE decoding, including split UTF-8 and CRLF boundaries. */
export async function* serverEvents(
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal,
): AsyncIterable<ServerEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let line = '';
  let data: string[] = [];
  let event = '';
  let size = 0;
  let previousWasCR = false;
  const processLine = (): ServerEvent | null => {
    const current = line;
    line = '';
    if (!current) {
      const result = data.length ? { event: event || 'message', data: data.join('\n') } : null;
      data = [];
      event = '';
      size = 0;
      return result;
    }
    if (current.startsWith(':')) return null;
    const split = current.indexOf(':');
    const field = split < 0 ? current : current.slice(0, split);
    const value = split < 0 ? '' : current.slice(split + 1).replace(/^ /, '');
    if (field === 'data') data.push(value);
    if (field === 'event') event = value;
    return null;
  };
  const abort = () => {
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener('abort', abort, { once: true });
  try {
    while (true) {
      signal.throwIfAborted();
      const { value, done } = await reader.read();
      signal.throwIfAborted();
      const text = decoder.decode(value, { stream: !done });
      for (const character of text) {
        if (character === '\n' && previousWasCR) {
          previousWasCR = false;
          continue;
        }
        previousWasCR = character === '\r';
        if (character === '\n' || character === '\r') {
          const emitted = processLine();
          if (emitted) yield emitted;
        } else {
          line += character;
          if (++size > 1024 * 1024)
            throw new Error('Provider stream event exceeded the supported size.');
        }
      }
      if (done) break;
    }
    // An unterminated event at EOF is intentionally discarded per the SSE framing rules.
  } finally {
    signal.removeEventListener('abort', abort);
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
