import type { Conversation } from '../../src/chat/types.ts';

export const codeSample =
  'const moments = ["a question", "a thought", "a possibility"];\n\nfor (const moment of moments) {\n  console.log(`Make room for ${moment}.`);\n}\n';
export const markdownSample = [
  'A little structure can make a new idea feel much more approachable. Here’s a simple place to start.',
  '## Start small, leave room to grow',
  'Choose **one meaningful outcome**. Keep the first version focused, and give yourself permission to learn as you go.',
  '1. Name the problem in one sentence.\n2. Sketch a small, useful first step.\n3. Make time to reflect on what worked.',
  '### A few things to keep in mind',
  '- Make it clear before making it clever.\n- Keep a little space for *unexpected ideas*.\n  - Capture them with a short note.\n- Use `smallSteps()` to build momentum.',
  '```javascript\n' + codeSample + '```',
  '> Progress often starts with a small, thoughtful experiment.',
  '| Focus | First step |\n| --- | --- |\n| Clarity | Write one sentence |\n| Momentum | Try one small change |',
  'You can return to the plan whenever you need a fresh perspective.',
].join('\n\n');

const date = '2026-11-15T09:00:00.000Z';
export const messageFixture: Conversation = {
  id: 'message-presentation',
  title: 'A little room for a new idea',
  createdAt: date,
  updatedAt: date,
  messages: [
    {
      id: 'sample-user-1',
      role: 'user',
      content:
        'I have an idea I’d love to explore. Can you help me turn it into a simple, thoughtful plan?',
      createdAt: date,
      delivery: 'sent',
    },
    {
      id: 'sample-ai-1',
      role: 'assistant',
      content: markdownSample,
      createdAt: date,
      delivery: 'sent',
      model: 'standard',
    },
    {
      id: 'sample-user-2',
      role: 'user',
      content: 'That feels like a good place to start. Let’s keep it simple.',
      createdAt: date,
      delivery: 'sent',
    },
    {
      id: 'sample-ai-2',
      role: 'assistant',
      content: 'Absolutely. What’s the **one thing** you’d like your idea to make easier?',
      createdAt: date,
      delivery: 'sent',
      model: 'standard',
    },
  ],
};
