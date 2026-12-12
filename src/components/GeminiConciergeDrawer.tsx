import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, X, Zap } from 'lucide-react';
import type { ChatMessage } from '../domain/types';
import { sendConciergeChat } from '../domain/apiClient';

interface GeminiConciergeDrawerProps {
  cartSummary: string;
  open?: boolean;
  onOpenChange?: (nextOpen: boolean) => void;
}

const STARTER_PROMPTS = [
  'Help me pick a gift box under ₹2,000 for my sister’s birthday.',
  'Write a short sweet message for a birthday gift card.',
  'Can I pay cash on delivery, or how does payment work?',
];

export function GeminiConciergeDrawer({
  cartSummary,
  open: controlledOpen,
  onOpenChange,
}: GeminiConciergeDrawerProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setOpen = (next: boolean) => {
    setInternalOpen(next);
    onOpenChange?.(next);
  };

  const [fastMode, setFastMode] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'model',
      text: 'Namaste! Welcome to Maison de Petals. Tell me who you are gifting and your budget in simple words—I will suggest handmade treasures and even write a heartfelt card message for you.',
      modelUsed: 'gemini-3.5-flash-lite',
      timestamp: 'Now',
    },
  ]);

  const threadEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setInternalOpen(false);
        onOpenChange?.(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  const sendMessage = async (textOverride?: string) => {
    const trimmed = (textOverride ?? input).trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
      timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setError(null);
    setLoading(true);

    try {
      const apiMessages = nextHistory
        .filter((m) => m.id !== 'welcome')
        .map((m) => ({ role: m.role, text: m.text }));

      const result = await sendConciergeChat({
        messages: apiMessages,
        fastMode,
        cartContext: cartSummary,
      });
      if (!result.ok) {
        console.error('[Gemini / OpenRouter Concierge API Error]', {
          fastMode,
          error: result.error,
        });
        setError(result.error || 'Could not reach Gift Helper right now.');
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `m-${Date.now()}`,
          role: 'model',
          text: result.reply,
          modelUsed: result.modelUsed,
          timestamp: new Date().toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        },
      ]);
    } catch (err) {
      console.error('[Gemini / OpenRouter Concierge Exception]', {
        fastMode,
        message: err instanceof Error ? err.message : String(err),
      });
      setError('Connection problem while talking to Gift Helper. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open Maison de Petals Gift Concierge Chat"
          className="fixed bottom-4 right-4 z-40 inline-flex items-center justify-center gap-2 p-3 sm:px-4 sm:py-2.5 text-xs font-semibold bg-[#4A3731] dark:bg-[#8B6D62] text-white rounded-full shadow-lg hover:bg-[#8B6D62] dark:hover:bg-[#A38477] transition-colors cursor-pointer"
        >
          <MessageSquare className="w-4 h-4 shrink-0" />
          <span className="hidden sm:inline">Gift Helper</span>
        </button>
      )}

      {open && (
        <aside
          className="fixed bottom-4 right-4 z-50 w-[380px] max-w-[calc(100vw-2rem)] h-[540px] max-h-[calc(100vh-5rem)] bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3D312C] rounded-2xl shadow-2xl flex flex-col overflow-hidden"
          aria-label="Maison de Petals Gift Concierge Chat"
        >
          {/* Header */}
          <div className="px-4 py-3.5 bg-[#F4ECE4] dark:bg-[#2B221E] border-b border-[#E8DDD3] dark:border-[#3D312C] flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                Maison de Petals Concierge
              </h2>
              <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE]">
                {fastMode ? 'Quick short replies' : 'Detailed gift & card ideas'}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setFastMode((v) => !v)}
                aria-label="Toggle quick response mode"
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-full border cursor-pointer ${
                  fastMode
                    ? 'bg-[#8B6D62] text-white border-[#8B6D62]'
                    : 'bg-[#FFFDFB] dark:bg-[#211A17] text-[#786259] dark:text-[#C9B7AE] border-[#E8DDD3] dark:border-[#3D312C]'
                }`}
              >
                <Zap className="w-3 h-3" />
                Quick
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close Gift Concierge"
                className="p-1.5 text-[#786259] dark:text-[#C9B7AE] hover:text-[#4A3731] dark:hover:text-white rounded-full hover:bg-[#FFFDFB] dark:hover:bg-[#3A2E29] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Scrollable Message Thread */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#FAF5F0] dark:bg-[#161110]">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-[#8B6D62] text-white'
                      : 'bg-[#FFFDFB] dark:bg-[#241C19] border border-[#E8DDD3] dark:border-[#3A2E29] text-[#4A3731] dark:text-[#F9F2EC]'
                  }`}
                >
                  {msg.text}
                </div>
                <span className="text-[10px] text-[#9B857B] mt-1 px-1">{msg.timestamp}</span>
              </div>
            ))}

            {messages.length === 1 && (
              <div className="space-y-1.5 pt-2">
                <p className="text-[11px] font-medium text-[#786259] dark:text-[#C9B7AE]">
                  Tap any question to ask:
                </p>
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendMessage(prompt)}
                    className="block w-full text-left text-xs text-[#4A3731] dark:text-[#F9F2EC] bg-[#FFFDFB] dark:bg-[#241C19] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl px-3 py-2 hover:bg-[#F4ECE4] dark:hover:bg-[#2F2521] transition-colors cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}

            {loading && (
              <div className="text-xs text-[#786259] dark:text-[#C9B7AE] italic px-1">
                Thinking of a lovely gift idea for you…
              </div>
            )}

            {error && (
              <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg px-3 py-2">
                {error}
              </div>
            )}

            <div ref={threadEndRef} />
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="p-3 bg-[#FFFDFB] dark:bg-[#211A17] border-t border-[#E8DDD3] dark:border-[#3D312C] flex items-center gap-2"
          >
            <label htmlFor="concierge-input" className="sr-only">
              Ask the Maison de Petals Gift Helper
            </label>
            <input
              id="concierge-input"
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask anything about gifts or delivery…"
              className="flex-1 px-3.5 py-2 text-xs bg-[#FAF5F0] dark:bg-[#161110] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-full focus:outline-none focus:border-[#8B6D62] dark:focus:border-[#D6B8AA]"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Send chat message"
              className="p-2 bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] disabled:opacity-50 shrink-0 cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </aside>
      )}
    </>
  );
}
