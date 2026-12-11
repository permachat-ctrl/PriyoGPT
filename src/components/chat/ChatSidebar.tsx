import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Home,
  MessageCircle,
  Palette,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import { AppLink } from '../ui/AppLink';
import { GlassButton } from '../ui/GlassButton';
import { Logo } from '../ui/Logo';
import { ThemeToggle } from '../ui/ThemeToggle';
import type { Conversation } from '../../chat/types';
import { useAccount } from '../../account/context';
import { UsageIndicator } from '../account/UsageIndicator';

type Props = {
  conversations: Conversation[];
  activeId: string | null;
  open: boolean;
  modalOpen?: boolean;
  onClose: () => void;
  onNewChat: () => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
};

function groupConversations(conversations: Conversation[]) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const week = new Date(today);
  week.setDate(today.getDate() - 6);
  const groups = [
    { label: 'Today', since: today.getTime(), conversations: [] as Conversation[] },
    { label: 'Yesterday', since: yesterday.getTime(), conversations: [] as Conversation[] },
    { label: 'Previous 7 days', since: week.getTime(), conversations: [] as Conversation[] },
    { label: 'Earlier', since: -Infinity, conversations: [] as Conversation[] },
  ];
  for (const conversation of conversations) {
    const group = groups.find((item) => Date.parse(conversation.updatedAt) >= item.since)!;
    group.conversations.push(conversation);
  }
  return groups.filter((group) => group.conversations.length);
}

export const ChatSidebar = memo(function ChatSidebar({
  conversations,
  activeId,
  open,
  modalOpen = false,
  onClose,
  onNewChat,
  onRename,
  onDelete,
}: Props) {
  const { user, usage } = useAccount();
  const panel = useRef<HTMLElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const searchToggle = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const renameInput = useRef<HTMLInputElement>(null);
  const deleteCancel = useRef<HTMLButtonElement>(null);
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 900px)').matches);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const normalizedQuery = query.trim().toLowerCase();
  const visibleConversations = useMemo(
    () =>
      normalizedQuery
        ? conversations.filter((conversation) =>
            conversation.title.toLowerCase().includes(normalizedQuery),
          )
        : conversations,
    [conversations, normalizedQuery],
  );
  const groupedConversations = useMemo(
    () => groupConversations(visibleConversations),
    [visibleConversations],
  );
  const visibleCount = visibleConversations.length;

  useEffect(() => {
    const breakpoint = window.matchMedia('(max-width: 900px)');
    const resize = () => setMobile(breakpoint.matches);
    breakpoint.addEventListener('change', resize);
    return () => breakpoint.removeEventListener('change', resize);
  }, []);

  const dismiss = useCallback(() => {
    setSearchOpen(false);
    setQuery('');
    setRenamingId(null);
    setDeletingId(null);
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    closeButton.current?.focus();
    const keydown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (renamingId) {
          setRenamingId(null);
          return;
        }
        if (deletingId) {
          setDeletingId(null);
          return;
        }
        if (searchOpen) {
          setSearchOpen(false);
          setQuery('');
          return;
        }
        dismiss();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = Array.from(
        panel.current?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), [tabindex="0"]',
        ) ?? [],
      ).filter((element) => element.getClientRects().length > 0);
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', keydown);
    return () => {
      document.removeEventListener('keydown', keydown);
      if (previous?.isConnected) previous.focus();
    };
  }, [open, dismiss, renamingId, deletingId, searchOpen]);

  useEffect(() => {
    panel.current
      ?.querySelector('.history-link[aria-current="page"]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [activeId, open]);

  useEffect(() => {
    if (!searchOpen) return;
    searchInput.current?.focus();
  }, [searchOpen]);

  useEffect(() => {
    if (!renamingId) return;
    renameInput.current?.focus();
    renameInput.current?.select();
  }, [renamingId]);

  useEffect(() => {
    if (deletingId) deleteCancel.current?.focus();
  }, [deletingId]);

  const closeSearch = (restoreFocus = false) => {
    setSearchOpen(false);
    setQuery('');
    setRenamingId(null);
    setDeletingId(null);
    if (restoreFocus) requestAnimationFrame(() => searchToggle.current?.focus());
  };

  const beginRename = (conversation: Conversation) => {
    setDeletingId(null);
    setRenamingId(conversation.id);
    setRenameValue(conversation.title);
  };

  const saveRename = () => {
    if (!renamingId) return;
    const title = renameValue.trim();
    if (!title) {
      renameInput.current?.focus();
      return;
    }
    const id = renamingId;
    onRename(id, title);
    setRenamingId(null);
    requestAnimationFrame(() =>
      panel.current?.querySelector<HTMLElement>(`.history-link[href="/chat/${id}"]`)?.focus(),
    );
  };

  const confirmDelete = () => {
    if (!deletingId) return;
    onDelete(deletingId);
    setDeletingId(null);
    requestAnimationFrame(() => document.getElementById('new-chat-trigger')?.focus());
  };

  const searchActive = searchOpen || Boolean(query);

  return (
    <>
      <button
        type="button"
        className={`sidebar-backdrop ${open ? 'is-open' : ''}`}
        aria-label="Close chat history"
        aria-hidden={!open}
        disabled={!open}
        onClick={dismiss}
        tabIndex={-1}
      />
      <aside
        ref={panel}
        id="chat-sidebar"
        className={`chat-sidebar ${open ? 'is-open' : ''}`}
        aria-label="Chat sidebar"
        role={open ? 'dialog' : undefined}
        aria-modal={open ? true : undefined}
        inert={modalOpen || (mobile && !open) ? true : undefined}
      >
        <div className="chat-brand-row">
          <AppLink href="/" className="brand" aria-label="PriyoGPT home">
            <Logo />
            <span>
              Priyo<span className="brand-light">GPT</span>
              <span className="brand-dot">.</span>
            </span>
          </AppLink>
          <div className="sidebar-brand-actions">
            {open && <ThemeToggle />}
            <button
              ref={closeButton}
              type="button"
              className="icon-button sidebar-close"
              onClick={dismiss}
              aria-label="Close sidebar"
            >
              <X size={17} />
            </button>
          </div>
        </div>
        <GlassButton
          id="new-chat-trigger"
          className="new-chat-button"
          onClick={() => {
            closeSearch();
            onNewChat();
          }}
        >
          <Plus size={18} strokeWidth={1.7} /> New chat
          <span className="new-chat-dot" aria-hidden="true" />
        </GlassButton>
        <div className="history-heading">
          <span className="history-heading-label">YOUR CONVERSATIONS</span>
          <div className="history-heading-tools">
            {conversations.length > 0 && (
              <button
                ref={searchToggle}
                type="button"
                className={`history-search-toggle ${searchActive ? 'is-active' : ''}`}
                aria-label={searchOpen ? 'Close conversation search' : 'Search conversations'}
                aria-expanded={searchOpen}
                aria-controls="chat-history-search"
                onClick={() => {
                  if (searchOpen) closeSearch(true);
                  else {
                    setSearchOpen(true);
                    setRenamingId(null);
                    setDeletingId(null);
                  }
                }}
              >
                {searchOpen ? <X size={13} /> : <Search size={13} />}
              </button>
            )}
            <span className="history-count">
              {normalizedQuery
                ? `${visibleCount}/${conversations.length}`
                : conversations.length
                  ? String(conversations.length).padStart(2, '0')
                  : '—'}
            </span>
          </div>
        </div>
        {searchOpen && (
          <div id="chat-history-search" className="history-search" role="search">
            <Search size={13} aria-hidden="true" />
            <input
              ref={searchInput}
              type="search"
              value={query}
              placeholder="Search conversations"
              aria-label="Search conversations"
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.preventDefault();
                  event.stopPropagation();
                  closeSearch(true);
                }
              }}
            />
            {query && (
              <button
                type="button"
                className="history-search-clear"
                aria-label="Clear search"
                onClick={() => {
                  setQuery('');
                  searchInput.current?.focus();
                }}
              >
                <X size={12} />
              </button>
            )}
          </div>
        )}
        <nav
          className="chat-history"
          aria-label="Conversation history"
          tabIndex={visibleConversations.length ? undefined : 0}
        >
          {visibleConversations.length ? (
            groupedConversations.map((group) => (
              <section
                key={group.label}
                className="history-group"
                aria-labelledby={`history-${group.label.replaceAll(' ', '-')}`}
              >
                <h2
                  id={`history-${group.label.replaceAll(' ', '-')}`}
                  className="history-group-label"
                >
                  {group.label}
                </h2>
                {group.conversations.map((conversation) => (
                  <div
                    key={conversation.id}
                    className={`history-item ${activeId === conversation.id ? 'is-active' : ''}`}
                  >
                    {renamingId === conversation.id ? (
                      <form
                        className="history-rename"
                        onSubmit={(event) => {
                          event.preventDefault();
                          saveRename();
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'Escape') {
                            event.preventDefault();
                            event.stopPropagation();
                            setRenamingId(null);
                            requestAnimationFrame(() =>
                              panel.current
                                ?.querySelector<HTMLElement>(
                                  `.history-link[href="/chat/${conversation.id}"]`,
                                )
                                ?.focus(),
                            );
                          }
                        }}
                      >
                        <input
                          ref={renameInput}
                          value={renameValue}
                          maxLength={70}
                          aria-label={`Rename ${conversation.title}`}
                          onChange={(event) => setRenameValue(event.target.value)}
                        />
                        <button
                          type="submit"
                          className="history-row-action"
                          aria-label="Save title"
                        >
                          <Check size={14} />
                        </button>
                        <button
                          type="button"
                          className="history-row-action"
                          aria-label="Cancel rename"
                          onClick={() => {
                            setRenamingId(null);
                            requestAnimationFrame(() =>
                              panel.current
                                ?.querySelector<HTMLElement>(
                                  `.history-link[href="/chat/${conversation.id}"]`,
                                )
                                ?.focus(),
                            );
                          }}
                        >
                          <X size={14} />
                        </button>
                      </form>
                    ) : deletingId === conversation.id ? (
                      <div
                        className="history-delete"
                        role="group"
                        aria-label={`Delete conversation: ${conversation.title}`}
                        onKeyDown={(event) => {
                          if (event.key === 'Escape') {
                            event.preventDefault();
                            event.stopPropagation();
                            setDeletingId(null);
                          }
                        }}
                      >
                        <span>Delete this chat?</span>
                        <button
                          type="button"
                          className="history-delete-confirm"
                          onClick={confirmDelete}
                        >
                          Delete
                        </button>
                        <button
                          ref={deleteCancel}
                          type="button"
                          className="history-delete-cancel"
                          onClick={() => setDeletingId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <>
                        <AppLink
                          href={`/chat/${conversation.id}`}
                          className={`history-link ${activeId === conversation.id ? 'is-active' : ''}`}
                          aria-current={activeId === conversation.id ? 'page' : undefined}
                          onClick={onClose}
                          title={conversation.title}
                        >
                          <MessageCircle size={15} strokeWidth={1.6} aria-hidden="true" />
                          <span>{conversation.title}</span>
                          <span className="history-active-dot" aria-hidden="true" />
                        </AppLink>
                        <span className="history-actions">
                          <button
                            type="button"
                            className="history-action"
                            aria-label={`Rename ${conversation.title}`}
                            title="Rename conversation"
                            onClick={() => beginRename(conversation)}
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            className="history-action history-action--delete"
                            aria-label={`Delete ${conversation.title}`}
                            title="Delete conversation"
                            onClick={() => {
                              setRenamingId(null);
                              setDeletingId(conversation.id);
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </span>
                      </>
                    )}
                  </div>
                ))}
              </section>
            ))
          ) : normalizedQuery ? (
            <div className="empty-history empty-history--search">
              <span className="empty-history-mark" aria-hidden="true">
                <Search size={20} strokeWidth={1.3} />
              </span>
              <p>
                No conversations match.
                <br />
                <span>Try a different word or clear the search.</span>
              </p>
              <button
                type="button"
                className="history-clear-search"
                onClick={() => {
                  setQuery('');
                  searchInput.current?.focus();
                }}
              >
                Clear search
              </button>
            </div>
          ) : (
            <div className="empty-history">
              <span className="empty-history-mark" aria-hidden="true">
                <MessageCircle size={21} strokeWidth={1.3} />
              </span>
              <p>
                A fresh start.
                <br />
                <span>
                  Your conversations will find
                  <br />a home here.
                </span>
              </p>
            </div>
          )}
        </nav>
        <div className="sidebar-footer">
          {user && usage && <UsageIndicator usage={usage} compact />}
          <nav aria-label="Workspace navigation">
            <AppLink href="/">
              <Home size={16} strokeWidth={1.6} aria-hidden="true" /> Back to home
            </AppLink>
            <AppLink href="/appearance">
              <Palette size={16} strokeWidth={1.6} aria-hidden="true" /> Make it yours
            </AppLink>
            <AppLink href="/account" className="sidebar-account-link" onClick={onClose}>
              <span className="sidebar-account-icon" aria-hidden="true">
                <UserRound size={16} strokeWidth={1.6} />
              </span>
              {user ? 'Your account' : 'Sign in / Create account'}
            </AppLink>
          </nav>
          <div className="sidebar-credit">
            <span className="creator-avatar">PS</span>
            <div>
              <span>Made with a little care.</span>
              <AppLink href="/about">
                By Priyojit Sarkar <span aria-hidden="true">↗</span>
              </AppLink>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
});
