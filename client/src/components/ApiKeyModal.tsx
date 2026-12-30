import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { ExternalLink, Eye, EyeOff, KeyRound, Loader2, ShieldCheck, Sparkles, X } from 'lucide-react';
import { testGeminiApiKey } from '../localEngine';

interface ApiKeyModalProps {
  initialKey?: string;
  canClose?: boolean;
  onSave: (apiKey: string) => void;
  onClose?: () => void;
}

export const ApiKeyModal: React.FC<ApiKeyModalProps> = ({
  initialKey = '',
  canClose = false,
  onSave,
  onClose,
}) => {
  const [value, setValue] = useState(initialKey);
  const [show, setShow] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = value.trim();
    if (cleaned.length < 15) {
      setError('Cole uma chave da API do Gemini válida.');
      return;
    }
    setError(null);
    setTesting(true);
    try {
      await testGeminiApiKey(cleaned);
      onSave(cleaned);
    } catch (err) {
      setError((err as Error).message || 'Não foi possível validar essa chave.');
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={() => canClose && onClose?.()}>
      <motion.div
        className="glass-card modal-card"
        style={{ maxWidth: 500 }}
        initial={{ opacity: 0, scale: 0.94, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            marginBottom: 16,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 46,
                height: 46,
                borderRadius: 14,
                background: 'linear-gradient(135deg, #f59e0b, #6366f1)',
                display: 'grid',
                placeItems: 'center',
                color: '#fff',
              }}
            >
              <KeyRound size={22} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: 23 }}>
                {canClose ? 'Sua Chave da API Gemini' : 'Bem-vindo ao Daigaku no Benkyō'}
              </h2>
              <small style={{ color: 'var(--text-muted)' }}>
                Ative o Prof. Daigaku direto no seu aparelho
              </small>
            </div>
          </div>
          {canClose && onClose && (
            <button className="icon-btn" onClick={onClose}>
              <X size={18} />
            </button>
          )}
        </div>

        <p style={{ margin: '0 0 14px', fontSize: 13.5, lineHeight: 1.55, color: 'var(--text-muted)' }}>
          Para transformar seus PDFs em trilhas, corrigir dissertações e gerar a voz neural do
          Professor sem depender de servidores externos, informe sua <strong>chave gratuita do Google Gemini</strong>.
        </p>

        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 12 }}>
          <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
            Gemini API Key
            <div style={{ position: 'relative', marginTop: 6 }}>
              <input
                type={show ? 'text' : 'password'}
                className="input-field mono"
                style={{ paddingRight: 42 }}
                placeholder="AIza... ou AQ...."
                value={value}
                onChange={(e) => setValue(e.target.value)}
                autoFocus
              />
              <button
                type="button"
                onClick={() => setShow((v) => !v)}
                style={{
                  position: 'absolute',
                  right: 8,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                  color: 'var(--text-muted)',
                  padding: 4,
                }}
                title={show ? 'Ocultar' : 'Mostrar'}
              >
                {show ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </label>

          <a
            href="https://aistudio.google.com/apikey"
            target="_blank"
            rel="noreferrer"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12.5,
              color: '#38bdf8',
              textDecoration: 'none',
              fontWeight: 600,
            }}
          >
            <ExternalLink size={13} /> Criar uma chave gratuita no Google AI Studio
          </a>

          <div
            style={{
              display: 'flex',
              gap: 8,
              alignItems: 'flex-start',
              padding: '10px 12px',
              borderRadius: 12,
              background: 'rgba(16, 185, 129, 0.1)',
              border: '1px solid rgba(16, 185, 129, 0.28)',
              fontSize: 12,
              lineHeight: 1.45,
            }}
          >
            <ShieldCheck size={16} color="#10b981" style={{ flexShrink: 0, marginTop: 2 }} />
            <span>
              Sua chave fica salva <strong>somente neste aparelho</strong> e é enviada apenas
              diretamente para a API oficial do Google Gemini.
            </span>
          </div>

          {error && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 12,
                background: 'rgba(251,113,133,0.16)',
                border: '1px solid rgba(251,113,133,0.45)',
                color: '#fda4af',
                fontSize: 12.5,
              }}
            >
              {error}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
            {canClose && onClose && (
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Cancelar
              </button>
            )}
            <button type="submit" className="btn btn-primary" disabled={testing}>
              {testing ? (
                <>
                  <Loader2 size={16} className="spin" /> Validando chave...
                </>
              ) : (
                <>
                  <Sparkles size={16} /> Conectar e Estudar
                </>
              )}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
};
