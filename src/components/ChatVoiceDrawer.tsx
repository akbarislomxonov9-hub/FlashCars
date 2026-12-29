import { useState, useRef, useEffect } from 'react';
import { MessageSquare, Mic, MicOff, PhoneOff, Send, X } from 'lucide-react';
import type { ChatMessage, VoicePeer } from '../shared/types';
import { AvatarBadge } from './AvatarBadge';

interface ChatVoiceDrawerProps {
  open: boolean;
  onToggle: () => void;
  activeRoomId: string | null;
  activeRoomName: string | null;
  globalMessages: ChatMessage[];
  roomMessages: ChatMessage[];
  onSendMessage: (channel: string, text: string) => void;
  voicePeers: VoicePeer[];
  voiceChannel: string | null;
  voiceMuted: boolean;
  voiceError: string | null;
  onJoinVoice: (channel: string) => void;
  onLeaveVoice: () => void;
  onToggleMute: () => void;
}

export function ChatVoiceDrawer({
  open,
  onToggle,
  activeRoomId,
  activeRoomName,
  globalMessages,
  roomMessages,
  onSendMessage,
  voicePeers,
  voiceChannel,
  voiceMuted,
  voiceError,
  onJoinVoice,
  onLeaveVoice,
  onToggleMute,
}: ChatVoiceDrawerProps) {
  const [tab, setTab] = useState<'global' | 'room' | 'voice'>('global');
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement | null>(null);

  const messages = tab === 'room' && activeRoomId ? roomMessages : globalMessages;

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages.length, tab, open]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = text.trim();
    if (!cleaned) return;
    const ch = tab === 'room' && activeRoomId ? activeRoomId : 'global';
    onSendMessage(ch, cleaned);
    setText('');
  };

  if (!open) {
    return (
      <button
        onClick={onToggle}
        className="fixed bottom-4 right-4 z-25 px-3.5 py-2.5 rounded-xl bg-[#0d131f]/95 border border-white/15 text-xs font-semibold text-white hover:border-amber-500/60 inline-flex items-center gap-2 shadow-xl"
      >
        <MessageSquare size={15} className="text-amber-400" />
        Chat va ovoz
        {voiceChannel && <Mic size={13} className="text-emerald-400" />}
      </button>
    );
  }

  const targetVoiceChannel = activeRoomId ?? 'global';

  return (
    <div className="fixed bottom-4 right-4 z-30 w-[min(340px,92vw)] h-[390px] bg-[#0d131f]/96 border border-white/15 rounded-xl shadow-2xl flex flex-col overflow-hidden">
      {/* Header Tabs */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-white/10">
        <div className="flex items-center gap-1">
          <button
            onClick={() => setTab('global')}
            className={`px-2.5 py-1 rounded-md text-xs font-semibold ${
              tab === 'global' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            Umumiy
          </button>
          <button
            disabled={!activeRoomId}
            onClick={() => setTab('room')}
            className={`px-2.5 py-1 rounded-md text-xs font-semibold disabled:opacity-35 ${
              tab === 'room' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            Server
          </button>
          <button
            onClick={() => setTab('voice')}
            className={`px-2.5 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1 ${
              tab === 'voice' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Mic size={12} />
            Ovoz
          </button>
        </div>
        <button onClick={onToggle} className="p-1 text-slate-400 hover:text-white">
          <X size={16} />
        </button>
      </div>

      {/* Text Chat View */}
      {tab !== 'voice' ? (
        <>
          <div ref={listRef} className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {messages.length === 0 ? (
              <div className="text-xs text-slate-500 text-center pt-10">
                Hozircha xabarlar yo‘q. Salom yozing!
              </div>
            ) : (
              messages.map((m) => (
                <div key={m.id} className="text-xs">
                  {m.system ? (
                    <div className="text-[11px] text-amber-300/90 bg-amber-500/10 border border-amber-500/20 rounded-md px-2.5 py-1.5">
                      {m.text}
                    </div>
                  ) : (
                    <div className="flex items-start gap-2">
                      <AvatarBadge avatar={m.senderAvatar} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2">
                          <span className="font-semibold text-white truncate">{m.senderName}</span>
                          <span className="text-[10px] text-slate-500 font-tabular">
                            {new Date(m.timestamp).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <div className="text-slate-300 break-words">{m.text}</div>
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <form onSubmit={submit} className="p-2.5 border-t border-white/10 flex gap-2">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={280}
              placeholder={tab === 'room' ? 'Server xonasiga yozing...' : 'Xabar yozing...'}
              className="flex-1 bg-[#131a26] border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white placeholder:text-slate-500"
            />
            <button
              type="submit"
              className="p-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950"
            >
              <Send size={14} />
            </button>
          </form>
        </>
      ) : (
        /* WebRTC Voice Chat View */
        <div className="flex-1 p-3 flex flex-col justify-between">
          <div className="space-y-3 overflow-y-auto">
            <div className="text-xs text-slate-400">
              Kanal:{' '}
              <span className="text-white font-semibold">
                {activeRoomName ? activeRoomName : 'Umumiy ovozli zal'}
              </span>
            </div>

            {voiceError && (
              <div className="text-[11px] text-rose-300 bg-rose-500/15 border border-rose-500/30 rounded-lg p-2">
                {voiceError}
              </div>
            )}

            <div className="space-y-1.5">
              {voicePeers.length === 0 ? (
                <div className="text-xs text-slate-500 py-8 text-center">
                  Ovozli chatda hozircha hech kim yo‘q. Birinchi bo‘lib ulaning!
                </div>
              ) : (
                voicePeers.map((peer) => (
                  <div
                    key={peer.playerId}
                    className={`flex items-center justify-between px-2.5 py-2 rounded-lg border text-xs ${
                      peer.speaking
                        ? 'bg-emerald-500/15 border-emerald-500/40'
                        : 'bg-[#131a26] border-white/10'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <AvatarBadge avatar={peer.avatar} size="sm" />
                      <span className="text-white font-medium">{peer.name}</span>
                    </div>
                    <span className="text-[11px] text-slate-300">
                      {peer.muted ? "O'chiq" : peer.speaking ? 'Gapirmoqda' : 'Eshitmoqda'}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="pt-3 border-t border-white/10 flex gap-2">
            {!voiceChannel ? (
              <button
                onClick={() => onJoinVoice(targetVoiceChannel)}
                className="flex-1 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-xs font-bold text-slate-950 inline-flex items-center justify-center gap-1.5"
              >
                <Mic size={14} />
                Ovozli chatga ulanish
              </button>
            ) : (
              <>
                <button
                  onClick={onToggleMute}
                  className={`flex-1 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 border ${
                    voiceMuted
                      ? 'bg-rose-500/20 border-rose-500/40 text-rose-200'
                      : 'bg-[#131a26] border-white/15 text-white'
                  }`}
                >
                  {voiceMuted ? <MicOff size={14} /> : <Mic size={14} />}
                  {voiceMuted ? 'Mikrofon yopiq' : 'Mikrofon ochiq'}
                </button>
                <button
                  onClick={onLeaveVoice}
                  className="px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white"
                >
                  <PhoneOff size={14} />
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
