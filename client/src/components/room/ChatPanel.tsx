import { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Crown,
  Reply,
  Send,
  Shield,
  Smile,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import type { ChatMessage, ChatReplyRef, RoomPoll } from '@shared/types';
import { useI18n } from '../../i18n/I18nContext';
import { parseTimecodeToSeconds } from '../../lib/identity';
import { CreatePollModal, PollWidget } from './PollWidget';

const EMOJI_BANK = ['😂', '🔥', '❤️', '😱', '👏', '🍿', '🎬', '😮', '😭', '👍', '🙌', '💯', '😎', '🤯', '💀', '✨'];
const TIMECODE_REGEX = /\b(\d{1,2}:\d{2}(?::\d{2})?)\b/g;

interface ChatPanelProps {
  messages: ChatMessage[];
  selfToken: string;
  selfUsername: string;
  isMuted: boolean;
  canClosePoll: boolean;
  typingUsers: Record<string, string>;
  activePoll: RoomPoll | null;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onSendMessage: (content: string, replyTo?: ChatReplyRef) => void;
  onTyping: (isTyping: boolean) => void;
  onSeekTo: (seconds: number) => void;
  onCreatePoll: (question: string, options: string[]) => void;
  onVotePoll: (pollId: string, optionId: string) => void;
  onClosePoll: (pollId: string) => void;
}

export function ChatPanel({
  messages,
  selfToken,
  selfUsername,
  isMuted,
  canClosePoll,
  typingUsers,
  activePoll,
  soundEnabled,
  onToggleSound,
  onSendMessage,
  onTyping,
  onSeekTo,
  onCreatePoll,
  onVotePoll,
  onClosePoll
}: ChatPanelProps) {
  const { t } = useI18n();
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<ChatReplyRef | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [pollModalOpen, setPollModalOpen] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isTypingRef = useRef(false);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages.length]);

  const stopTyping = () => {
    if (isTypingRef.current) {
      isTypingRef.current = false;
      onTyping(false);
    }
    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
  };

  const handleInputChange = (val: string) => {
    setText(val);
    if (!val.trim()) {
      stopTyping();
      return;
    }
    if (!isTypingRef.current) {
      isTypingRef.current = true;
      onTyping(true);
    }
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(stopTyping, 2200);
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean || isMuted) return;
    onSendMessage(clean, replyTo || undefined);
    setText('');
    setReplyTo(null);
    setEmojiOpen(false);
    stopTyping();
  };

  const renderMessageContent = (content: string) => {
    const parts = content.split(TIMECODE_REGEX);
    return parts.map((part, i) => {
      if (i % 2 === 1) {
        const secs = parseTimecodeToSeconds(part);
        if (secs !== null) {
          return (
            <button
              key={i}
              type="button"
              onClick={() => onSeekTo(secs)}
              className="font-mono-code text-xs px-1.5 py-0.5 mx-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] hover:underline"
            >
              {part}
            </button>
          );
        }
      }
      return <span key={i}>{part}</span>;
    });
  };

  const typingNames = Object.values(typingUsers);

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Toolbar */}
      <div className="px-3 py-2 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setPollModalOpen(true)}
          className="btn-ghost px-2.5 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1.5"
        >
          <BarChart3 className="w-3.5 h-3.5 text-[var(--accent)]" />
          <span>{t('createPoll')}</span>
        </button>

        <button
          type="button"
          onClick={onToggleSound}
          className="btn-ghost p-1.5 rounded-lg"
          title={soundEnabled ? 'Mute chat chime' : 'Enable chat chime'}
        >
          {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5 text-[var(--ink-muted)]" />}
        </button>
      </div>

      {/* Active Poll */}
      {activePoll && (
        <div className="p-2.5 border-b border-[var(--border-hairline)]">
          <PollWidget
            poll={activePoll}
            selfToken={selfToken}
            canClose={canClosePoll || activePoll.createdBy === selfUsername}
            onVote={onVotePoll}
            onClosePoll={onClosePoll}
          />
        </div>
      )}

      {/* Messages */}
      <div ref={listRef} className="flex-1 overflow-y-auto p-3 space-y-2.5 min-h-[260px]">
        {messages.map((msg) => {
          if (msg.type === 'system') {
            return (
              <div key={msg.id} className="text-center text-[11px] text-[var(--ink-muted)] py-1">
                <span className="px-2.5 py-0.5 rounded-full bg-[var(--bg-base)] border border-[var(--border-hairline)]">
                  {msg.content}
                </span>
              </div>
            );
          }

          const isOwn = msg.senderToken === selfToken;
          return (
            <div key={msg.id} className={`group flex flex-col ${isOwn ? 'items-end' : 'items-start'}`}>
              <div
                className={`max-w-[88%] rounded-2xl px-3 py-2 text-sm border ${
                  isOwn
                    ? 'bg-[var(--accent-soft)] border-[var(--accent)]/30 rounded-br-sm'
                    : 'bg-[var(--bg-base)] border-[var(--border-hairline)] rounded-bl-sm'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-0.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-xs">{msg.senderAvatar || '🎬'}</span>
                    <span
                      className="text-xs font-bold truncate"
                      style={{ color: msg.senderColor || 'var(--ink-primary)' }}
                    >
                      {msg.senderName}
                    </span>
                    {msg.senderRole === 'host' && <Crown className="w-3 h-3 text-amber-400 shrink-0" />}
                    {msg.senderRole === 'mod' && <Shield className="w-3 h-3 text-sky-400 shrink-0" />}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="text-[10px] font-mono-code text-[var(--ink-muted)]">
                      {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setReplyTo({ id: msg.id, senderName: msg.senderName, content: msg.content.slice(0, 100) })
                      }
                      className="opacity-0 group-hover:opacity-100 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition"
                      title="Reply"
                    >
                      <Reply className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {msg.replyTo && (
                  <div className="mb-1.5 pl-2 border-l-2 border-[var(--accent)] text-[11px] text-[var(--ink-muted)] truncate">
                    <span className="font-semibold text-[var(--ink-secondary)]">{msg.replyTo.senderName}: </span>
                    {msg.replyTo.content}
                  </div>
                )}

                <div className="text-[13px] leading-relaxed break-words text-[var(--ink-primary)]">
                  {renderMessageContent(msg.content)}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Typing Indicator */}
      {typingNames.length > 0 && (
        <div className="px-3 py-1 text-[11px] text-[var(--ink-muted)] italic truncate">
          {typingNames.length === 1
            ? `${typingNames[0]} ${t('typingSingle')}`
            : `${typingNames.length} ${t('typingMulti')}`}
        </div>
      )}

      {/* Reply preview */}
      {replyTo && (
        <div className="mx-3 mb-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg-base)] border border-[var(--border-hairline)] flex items-center justify-between gap-2 text-xs">
          <div className="min-w-0 truncate">
            <span className="text-[var(--accent)] font-semibold mr-1">{t('replyingTo')}</span>
            <span className="font-medium">{replyTo.senderName}:</span>{' '}
            <span className="text-[var(--ink-muted)]">{replyTo.content}</span>
          </div>
          <button type="button" onClick={() => setReplyTo(null)} className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)]">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Emoji Drawer */}
      {emojiOpen && (
        <div className="mx-3 mb-1.5 p-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-hairline)] flex flex-wrap gap-1">
          {EMOJI_BANK.map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => setText((prev) => `${prev}${em}`)}
              className="w-7 h-7 rounded-md hover:bg-[var(--bg-subtle)] text-base flex items-center justify-center"
            >
              {em}
            </button>
          ))}
        </div>
      )}

      {/* Chat Composer */}
      <form onSubmit={handleSend} className="p-2.5 border-t border-[var(--border-hairline)] flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setEmojiOpen((v) => !v)}
          className="btn-ghost p-2 rounded-lg shrink-0"
          aria-label="Emoji"
        >
          <Smile className="w-4 h-4" />
        </button>

        <input
          id="chat-input"
          type="text"
          maxLength={600}
          disabled={isMuted}
          value={text}
          onChange={(e) => handleInputChange(e.target.value)}
          placeholder={isMuted ? t('chatMutedPlaceholder') : t('chatPlaceholder')}
          className="input-field flex-1 rounded-lg px-3 py-2 text-sm min-w-0"
        />

        <button
          id="chat-send-btn"
          type="submit"
          disabled={isMuted || !text.trim()}
          className="btn-primary p-2 rounded-lg shrink-0"
          aria-label="Send message"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>

      {pollModalOpen && (
        <CreatePollModal onCreate={onCreatePoll} onClose={() => setPollModalOpen(false)} />
      )}
    </div>
  );
}
