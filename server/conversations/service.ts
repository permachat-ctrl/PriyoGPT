import { randomUUID } from 'node:crypto';
import type { Database } from '../db/database.ts';
import { ApiError, notFound } from '../errors.ts';
import type { ModelId } from '../models/catalog.ts';

type Conversation = {
  id: string;
  user_id: string;
  title: string;
  model: ModelId;
  created_at: number;
  updated_at: number;
  custom_title: number;
};
type Message = {
  id: string;
  sequence: number;
  role: 'user' | 'assistant';
  content: string;
  model: ModelId | null;
  created_at: number;
};
const present = (row: Conversation) => ({
  id: row.id,
  title: row.title,
  model: row.model,
  createdAt: new Date(row.created_at).toISOString(),
  updatedAt: new Date(row.updated_at).toISOString(),
});

export class ConversationService {
  private db: Database;
  private now: () => number;
  constructor(db: Database, now: () => number) {
    this.db = db;
    this.now = now;
  }

  private async owned(userId: string, id: string) {
    const row = await this.db.get<Conversation>(
      'SELECT * FROM conversations WHERE id=? AND user_id=?',
      id,
      userId,
    );
    if (!row) throw notFound();
    return row;
  }

  private async idle(id: string) {
    if (
      await this.db.get(
        "SELECT id FROM generation_jobs WHERE conversation_id=? AND state IN ('running','pending')",
        id,
      )
    )
      throw new ApiError(
        409,
        'AI_REQUEST_PENDING',
        'This conversation has a request running or pending usage review.',
      );
  }

  async list(userId: string) {
    return (
      await this.db.all<Conversation>(
        'SELECT * FROM conversations WHERE user_id=? ORDER BY updated_at DESC,id DESC LIMIT 100',
        userId,
      )
    ).map(present);
  }

  async create(userId: string, title: string, model: ModelId) {
    const row: Conversation = {
      id: randomUUID(),
      user_id: userId,
      title: title.trim() || 'New conversation',
      model,
      created_at: this.now(),
      updated_at: this.now(),
      custom_title: 0,
    };
    await this.db.run(
      'INSERT INTO conversations(id,user_id,title,model,created_at,updated_at,custom_title) VALUES(?,?,?,?,?,?,?)',
      row.id,
      userId,
      row.title,
      model,
      row.created_at,
      row.updated_at,
      row.custom_title,
    );
    return present(row);
  }

  async load(userId: string, id: string) {
    const row = await this.owned(userId, id);
    const messages = await this.db.all<Message>(
      'SELECT * FROM messages WHERE conversation_id=? ORDER BY sequence',
      id,
    );
    return {
      ...present(row),
      messages: messages.map((message) => ({
        id: message.id,
        sequence: message.sequence,
        role: message.role,
        content: message.content,
        model: message.model,
        createdAt: new Date(message.created_at).toISOString(),
      })),
    };
  }

  async update(userId: string, id: string, patch: { title?: string; model?: ModelId }) {
    return this.db.transaction(async () => {
      const row = await this.owned(userId, id);
      await this.idle(id);
      const title = patch.title === undefined ? row.title : patch.title.trim();
      if (!title) throw new ApiError(400, 'INVALID_TITLE', 'Enter a conversation title.');
      await this.db.run(
        'UPDATE conversations SET title=?,model=?,updated_at=?,custom_title=? WHERE id=? AND user_id=?',
        title,
        patch.model || row.model,
        this.now(),
        patch.title !== undefined ? 1 : row.custom_title,
        id,
        userId,
      );
      return present(await this.owned(userId, id));
    });
  }

  async delete(userId: string, id: string) {
    await this.db.transaction(async () => {
      await this.owned(userId, id);
      await this.idle(id);
      await this.db.run('DELETE FROM conversations WHERE id=? AND user_id=?', id, userId);
      await this.db.run(
        'INSERT INTO audit_events VALUES(?,?,?,?,?)',
        randomUUID(),
        userId,
        'conversation_deleted',
        id,
        this.now(),
      );
    });
  }

  async appendUserMessage(userId: string, id: string, content: string) {
    if (!content.trim()) throw new ApiError(400, 'EMPTY_MESSAGE', 'Enter a message first.');
    return this.db.transaction(async () => {
      await this.owned(userId, id);
      await this.idle(id);
      const sequence = (await this.db.get<{ next: number }>(
        'SELECT COALESCE(MAX(sequence),0)+1 AS next FROM messages WHERE conversation_id=?',
        id,
      ))!.next;
      const messageId = randomUUID();
      await this.db.run(
        "INSERT INTO messages(id,conversation_id,sequence,role,content,created_at) VALUES(?,?,?,'user',?,?)",
        messageId,
        id,
        sequence,
        content,
        this.now(),
      );
      await this.db.run('UPDATE conversations SET updated_at=? WHERE id=?', this.now(), id);
      return this.load(userId, id);
    });
  }
}
