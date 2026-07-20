import { useState } from 'react';
import './SupportPage.css';
import { useLanguage } from '../i18n';

function SupportPage({ user, tickets, setTickets, showToast }) {
  const { t } = useLanguage();
  const TICKET_CATS = t('support.cats');
  const [view, setView] = useState('list');
  const [active, setActive] = useState(null);
  const [form, setForm] = useState({ title:'', category:TICKET_CATS[0], message:'' });
  const [reply, setReply] = useState('');
  const [loading, setLoading] = useState(false);

  function statusLabel(s) {
    return s === 'open' ? t('support.open') : s === 'progress' ? t('support.inProgress') : t('support.resolved');
  }

  async function createTicket() {
    if (!form.title || !form.message) return showToast(t('support.fillFields'));
    setLoading(true);
    try {
      const res = await fetch('/api/tickets', {
        method:'POST', headers:{ 'Content-Type':'application/json' },
        body: JSON.stringify({ userId: user.id, title: form.title, category: form.category, message: form.message })
      });
      const ticket = await res.json();
      setTickets(p => [ticket, ...p]);
      setForm({ title:'', category:TICKET_CATS[0], message:'' });
      setView('list');
      showToast(t('support.ticketCreated'));
    } catch { showToast(t('support.error')); }
    setLoading(false);
  }

  async function sendReply(ticketId) {
    if (!reply.trim()) return;
    const text = reply; setReply('');
    try {
      const res = await fetch(`/api/tickets/${ticketId}/messages`, {
        method:'POST', headers:{ 'Content-Type':'application/json' },
        body: JSON.stringify({ sender:'user', text })
      });
      const msg = await res.json();
      setTickets(p => p.map(t2 => t2.id === ticketId ? { ...t2, status:'progress', messages:[...t2.messages, msg] } : t2));
      showToast(t('support.messageSent'));

      // Simulate support auto-reply
      setTimeout(async () => {
        const autoRes = await fetch(`/api/tickets/${ticketId}/messages`, {
          method:'POST', headers:{ 'Content-Type':'application/json' },
          body: JSON.stringify({ sender:'support', text: t('support.autoReply') })
        });
        const autoMsg = await autoRes.json();
        setTickets(p => p.map(t2 => t2.id === ticketId ? { ...t2, messages:[...t2.messages, autoMsg] } : t2));
      }, 1500);
    } catch { showToast(t('support.error')); }
  }

  const ticket = tickets.find(tk => tk.id === active);

  return (
    <>
      <div className="page-title">{t('support.title')}</div>
      <div className="page-subtitle">{t('support.subtitle')}</div>
      <div className="support-tabs">
        <button className={`support-tab ${view === 'list' ? 'active' : ''}`} onClick={() => setView('list')}>{t('support.myTickets')(tickets.length)}</button>
        <button className={`support-tab ${view === 'new' ? 'active' : ''}`} onClick={() => setView('new')}>{t('support.newTicket')}</button>
      </div>

      {view === 'list' && (
        tickets.length === 0
          ? <div className="empty-state"><div className="empty-icon">🎧</div><div className="empty-text">{t('support.emptyText')}</div></div>
          : <div className="ticket-list">
              {tickets.map(tk => (
                <div key={tk.id} className="ticket-card" onClick={() => { setActive(tk.id); setView('detail'); }}>
                  <div className="ticket-header">
                    <div className="ticket-title">{tk.title}</div>
                    <span className={`ticket-status status-${tk.status}`}>{statusLabel(tk.status)}</span>
                  </div>
                  <div className="ticket-meta">{tk.category} · {new Date(tk.created_at).toLocaleDateString()} · {(tk.messages||[]).length} messages</div>
                </div>
              ))}
            </div>
      )}

      {view === 'new' && (
        <div className="support-panel">
          <div className="support-panel-title">{t('support.createNewTicket')}</div>
          <div className="field"><label>{t('support.ticketTitle')}</label><input value={form.title} onChange={e => setForm(p => ({ ...p, title:e.target.value }))} placeholder={t('support.titlePh')} /></div>
          <div className="field"><label>{t('support.category')}</label>
            <select value={form.category} onChange={e => setForm(p => ({ ...p, category:e.target.value }))}>
              {TICKET_CATS.map(c => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div className="field"><label>{t('support.message')}</label><textarea value={form.message} onChange={e => setForm(p => ({ ...p, message:e.target.value }))} placeholder={t('support.messagePh')} /></div>
          <div className="support-actions">
            <button className="btn-cancel-s" onClick={() => setView('list')}>{t('support.cancel')}</button>
            <button className="btn-submit" onClick={createTicket} disabled={loading}>{loading ? t('support.sending') : t('support.submit')}</button>
          </div>
        </div>
      )}

      {view === 'detail' && ticket && (
        <div>
          <button onClick={() => setView('list')} className="btn-back">{t('support.back')}</button>
          <div className="support-panel">
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:16 }}>
              <div style={{ fontFamily:"'Playfair Display',serif", fontSize:18 }}>{ticket.title}</div>
              <span className={`ticket-status status-${ticket.status}`}>{statusLabel(ticket.status)}</span>
            </div>
            <div style={{ fontSize:12, color:'var(--muted)', marginBottom:20 }}>{ticket.category}</div>
            <div className="chat-messages">
              {(ticket.messages || []).map((m, i) => (
                <div key={i} className={`msg ${m.sender}`}>
                  <div className="msg-bubble">{m.text}</div>
                  <div className="msg-time">{m.sender === 'support' ? `${t('support.support')} · ` : ''}{new Date(m.created_at).toLocaleTimeString()}</div>
                </div>
              ))}
            </div>
            {ticket.status !== 'resolved' && (
              <div className="msg-input-row">
                <input className="msg-input" value={reply} onChange={e => setReply(e.target.value)} placeholder={t('support.typeMessage')} onKeyDown={e => e.key === 'Enter' && sendReply(ticket.id)} />
                <button className="btn-send" onClick={() => sendReply(ticket.id)}>{t('support.send')}</button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

export default SupportPage;
