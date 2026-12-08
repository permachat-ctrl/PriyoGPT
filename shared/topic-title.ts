const DEFAULT_TITLE = 'New conversation';

const GREETING_ONLY =
  /^(?:hi+|hello+|hey+|heya|yo|hola|greetings|good\s+(?:morning|afternoon|evening|night)|howdy|sup|what'?s\s+up|thanks|thank\s+you|thx|ok|okay|sure|yes|no|yep|nope|cool|nice|great|awesome|test(?:ing)?|ping)(?:\s+(?:there|priyogpt|bot|ai|assistant|friend|mate|bro))?$/i;

const LEAD_IN_PATTERNS = [
  /^(?:hi+|hello+|hey+|please|kindly|priyogpt)\b[,!:\s-]*/i,
  /^(?:can|could|would|will)\s+you\s+(?:please\s+)?/i,
  /^(?:i\s+(?:want|need|would\s+like)\s+(?:you\s+)?to|i'?m\s+trying\s+to|i\s+am\s+trying\s+to)\s+/i,
  /^(?:help\s+me\s+(?:with|to|understand|fix|debug|write|build|create)?|please\s+help\s+(?:me\s+)?(?:with|to)?)\s+/i,
  /^(?:tell\s+me\s+(?:about|how\s+to|what)?|explain\s+(?:to\s+me\s+)?(?:how|what|why)?|show\s+me\s+(?:how\s+to)?|teach\s+me\s+(?:about|how\s+to)?)\s+/i,
  /^(?:write|create|build|make|generate|draft|give)\s+(?:me\s+)?(?:a|an|the)?\s*/i,
  /^(?:what\s+(?:is|are)|what's|how\s+(?:do\s+i|can\s+i|to)|why\s+(?:does|is|are))\s+(?:a|an|the)?\s*/i,
];

const TRAILING_FILLER =
  /\s+(?:please|in\s+detail|step\s+by\s+step|for\s+me|right\s+now|asap|thanks|thank\s+you)$/i;

function stripFormatting(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, (block) => {
      const firstLine = block
        .replace(/^```[^\n]*\n?/, '')
        .replace(/```$/, '')
        .split('\n')
        .map((line) => line.trim())
        .find(Boolean);
      return firstLine ? ` ${firstLine} ` : ' ';
    })
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/([^\s/]+)[^\s]*/gi, '$1')
    .replace(/^[#>*\-\s]+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanCandidate(raw: string): string {
  let text = stripFormatting(raw);
  text = text.replace(/^["'“‘([]+|["'”’)\]]+$/g, '').trim();

  // Strip up to three chained conversational lead-ins (e.g. "Hi, can you help me debug ...")
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    for (const pattern of LEAD_IN_PATTERNS) {
      const next = text.replace(pattern, '').trim();
      if (next && next.length < text.length) {
        text = next;
        changed = true;
        break;
      }
    }
    if (!changed) break;
  }

  text = text.replace(TRAILING_FILLER, '').trim();
  text = text.replace(/^[,\s:;.\-?!]+|[,\s:;.\-?!]+$/g, '').trim();

  // Drop a leading indefinite article only when enough descriptive words remain.
  // A definite article often carries the subject ("The first conversation").
  const withoutArticle = text.replace(/^(?:a|an)\s+/i, '').trim();
  if (withoutArticle.split(/\s+/).length >= 2) {
    text = withoutArticle;
  }

  return text;
}

function formatTopic(text: string, maxLength: number): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return DEFAULT_TITLE;
  const capitalized = normalized[0].toUpperCase() + normalized.slice(1);
  if (capitalized.length <= maxLength) return capitalized;
  const sliced = capitalized.slice(0, maxLength);
  const lastSpace = sliced.lastIndexOf(' ');
  const bounded = lastSpace >= Math.floor(maxLength * 0.5) ? sliced.slice(0, lastSpace) : sliced;
  return bounded.replace(/[,\s:;.\-?!]+$/g, '').trim() || DEFAULT_TITLE;
}

function extractAssistantHeading(messages: ReadonlyArray<{ role: 'user' | 'assistant'; content: string }>): string {
  for (const message of messages) {
    if (message.role !== 'assistant') continue;
    const match = message.content.match(/^\s{0,3}#{1,3}\s+([^\n]+)/m);
    if (match?.[1]) {
      const cleaned = stripFormatting(match[1]);
      if (cleaned && !GREETING_ONLY.test(cleaned)) return cleaned;
    }
  }
  return '';
}

/**
 * Derives a concise, topic-focused conversation title from the messages so far.
 * Skips pure greetings when substantive follow-up messages exist.
 */
export function deriveTopicTitle(
  messages: ReadonlyArray<{ role: 'user' | 'assistant'; content: string }>,
  maxLength = 48,
): string {
  const userMessages = messages
    .filter((message) => message.role === 'user')
    .map((message) => stripFormatting(message.content))
    .filter(Boolean);

  for (const content of userMessages) {
    const bare = content.replace(/[!?.]+$/g, '').trim();
    if (!bare || GREETING_ONLY.test(bare)) continue;
    const topic = cleanCandidate(content);
    if (topic && !GREETING_ONLY.test(topic)) {
      return formatTopic(topic, maxLength);
    }
    return formatTopic(bare, maxLength);
  }

  const heading = extractAssistantHeading(messages);
  if (heading) return formatTopic(heading, maxLength);

  return DEFAULT_TITLE;
}
