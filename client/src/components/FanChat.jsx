import { useState, useRef, useEffect } from 'react';
import { useAuth } from '../hooks/useAuth.jsx';

function initials(name) {
  if (!name) return '?';
  return name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
}

export default function FanChat({ messages, sendChat }) {
  const { user } = useAuth();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef(null);
  const MAX = 280;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  async function handleSend(e) {
    e.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true);
    setError('');
    try {
      await sendChat(text.trim());
      setText('');
    } catch (err) {
      setError(err.data?.error || err.message);
    } finally {
      setSending(false);
    }
  }

  function handleKey(e) {
    if (e.key === 'Enter' && !e.shiftKey) handleSend(e);
  }

  return (
    <div className="fan-chat card" role="region" aria-label="Fan chat">
      <h3>💬 Fan Chat</h3>
      <div className="chat-messages" role="log" aria-live="polite" aria-label="Chat messages">
        {messages.length === 0 && <p className="muted">Be the first to chat!</p>}
        {messages.map((m) => {
          const isOwn = m.user_id === user?.id;
          return (
            <div key={m.id} className={`chat-bubble ${isOwn ? 'own' : ''}`}>
              <div className="bubble-avatar">{initials(m.user_name)}</div>
              <div className="bubble-body">
                {!isOwn && <span className="bubble-name">{m.user_name}</span>}
                <div className="bubble-text">{m.text}</div>
                <span className="bubble-time">
                  {new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      {user ? (
        <form className="chat-form" onSubmit={handleSend} aria-label="Send message">
          <div className="chat-input-wrap">
            <input
              type="text"
              className="chat-input"
              value={text}
              onChange={(e) => setText(e.target.value.slice(0, MAX))}
              onKeyDown={handleKey}
              placeholder="Say something… (5 per 10s)"
              aria-label="Chat message"
              disabled={sending}
            />
            <span className="chat-char-count" aria-live="polite">
              {text.length > 0 ? `${text.length}/${MAX}` : ''}
            </span>
          </div>
          <button
            type="submit"
            className="chat-send-btn"
            disabled={!text.trim() || sending}
            aria-label="Send message"
          >
            {sending ? '…' : '➤'}
          </button>
        </form>
      ) : (
        <p className="muted" style={{ marginTop: 10 }}>Log in to join the chat</p>
      )}
      {error && <p className="chat-error" role="alert">{error}</p>}
    </div>
  );
}
