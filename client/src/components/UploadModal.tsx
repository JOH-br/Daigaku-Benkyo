import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { FileText, Loader2, Sparkles, UploadCloud, X } from 'lucide-react';
import { api } from '../api';
import { Professor3D } from './Professor3D';
import type { AppState, Badge, Course, InspectedPdf, LocalPdfInfo } from '../types';

interface UploadModalProps {
  onClose: () => void;
  onCreated: (course: Course, state: AppState, badges: Badge[]) => void;
}

export const UploadModal: React.FC<UploadModalProps> = ({ onClose, onCreated }) => {
  const [localPdfs, setLocalPdfs] = useState<LocalPdfInfo[]>([]);
  const [selectedLocal, setSelectedLocal] = useState<InspectedPdf | null>(null);
  const [title, setTitle] = useState('');
  const [startPage, setStartPage] = useState<number>(1);
  const [endPage, setEndPage] = useState<number>(16);
  const [focusHint, setFocusHint] = useState('');
  const [density, setDensity] = useState<string>('auto');
  const [dragFile, setDragFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const [inspecting, setInspecting] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getLocalPdfs()
      .then((r) => setLocalPdfs(r.pdfs))
      .catch(() => {});
  }, []);

  async function handleInspectLocal(pdf: LocalPdfInfo) {
    setError(null);
    setDragFile(null);
    setInspecting(true);
    try {
      const info = await api.inspectLocalPdf(pdf.fileName);
      setSelectedLocal(info);
      setTitle(info.title);
      setStartPage(info.firstContentPage);
      setEndPage(Math.min(info.totalPages, info.firstContentPage + 15));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setInspecting(false);
    }
  }

  async function handleGenerate() {
    setError(null);
    setGenerating(true);
    try {
      if (selectedLocal) {
        const resp = await api.createFromLocalPdf({
          fileName: selectedLocal.fileName,
          title: title.trim() || selectedLocal.title,
          startPage,
          endPage,
          focusHint,
          density,
        });
        onCreated(resp.course, resp.state, resp.newlyUnlockedBadges);
      } else if (dragFile) {
        const fd = new FormData();
        fd.append('pdf', dragFile);
        if (title.trim()) fd.append('title', title.trim());
        if (startPage) fd.append('startPage', String(startPage));
        if (endPage) fd.append('endPage', String(endPage));
        fd.append('density', density);
        const resp = await api.uploadPdf(fd);
        onCreated(resp.course, resp.state, resp.newlyUnlockedBadges);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={() => !generating && onClose()}>
      <motion.div
        className="glass-card modal-card"
        initial={{ opacity: 0, scale: 0.94, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 18,
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: 24 }}>
              Novo PATH a partir de PDF
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
              O Professor lê o material e cria unidades, ensinamentos e questões cronometradas.
            </p>
          </div>
          {!generating && (
            <button className="icon-btn" onClick={onClose}>
              <X size={18} />
            </button>
          )}
        </div>

        {generating ? (
          <div style={{ textAlign: 'center', padding: '10px 0' }}>
            <Professor3D
              expression="writing"
              height={240}
              message="Estou folheando seu PDF e anotando no caderno lições caprichadas com questões fáceis, medianas e difíceis!"
            />
            <div
              style={{
                marginTop: 18,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 10,
                fontWeight: 700,
                color: 'var(--gold-light)',
              }}
            >
              <Loader2 size={18} className="spin" /> Gerando Unidade 1 com Gemini AI...
            </div>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
              Costuma levar de 8 a 20 segundos.
            </p>
          </div>
        ) : (
          <>
            {/* Local PDFs found in project folder */}
            {localPdfs.length > 0 && (
              <div style={{ marginBottom: 18 }}>
                <div className="section-label">PDFs encontrados na pasta Daigaku-Benkyo</div>
                <div style={{ display: 'grid', gap: 8 }}>
                  {localPdfs.map((pdf) => {
                    const active = selectedLocal?.fileName === pdf.fileName;
                    return (
                      <button
                        key={pdf.fileName}
                        className={`course-chip ${active ? 'active' : ''}`}
                        onClick={() => handleInspectLocal(pdf)}
                        style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 12 }}
                      >
                        <FileText size={22} color="#f59e0b" />
                        <div style={{ flex: 1 }}>
                          <strong>{pdf.fileName}</strong>
                          <small>
                            {(pdf.sizeBytes / (1024 * 1024)).toFixed(1)} MB · Clique para importar em 1 passo
                          </small>
                        </div>
                        {inspecting && !active && <Loader2 size={15} className="spin" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Drag & drop upload */}
            <label
              className={`dropzone ${dragOver ? 'dragover' : ''}`}
              style={{ display: 'block', marginBottom: 16 }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const f = e.dataTransfer.files?.[0];
                if (f && f.name.toLowerCase().endsWith('.pdf')) {
                  setSelectedLocal(null);
                  setDragFile(f);
                  setTitle(f.name.replace(/\.pdf$/i, ''));
                }
              }}
            >
              <input
                type="file"
                accept="application/pdf"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    setSelectedLocal(null);
                    setDragFile(f);
                    setTitle(f.name.replace(/\.pdf$/i, ''));
                  }
                }}
              />
              <UploadCloud size={32} color="#f59e0b" style={{ marginBottom: 6 }} />
              <div style={{ fontWeight: 700, fontSize: 14 }}>
                {dragFile ? dragFile.name : 'Ou envie outro PDF do seu PC'}
              </div>
              <small style={{ color: 'var(--text-muted)' }}>
                Arraste e solte aqui ou clique para selecionar (até 100 MB)
              </small>
            </label>

            {inspecting && (
              <div style={{ textAlign: 'center', padding: 10, color: 'var(--text-muted)', fontSize: 13 }}>
                <Loader2 size={16} className="spin" style={{ verticalAlign: 'middle', marginRight: 6 }} />
                Analisando páginas e sumário do PDF...
              </div>
            )}

            {(selectedLocal || dragFile) && (
              <div style={{ display: 'grid', gap: 12, marginTop: 10 }}>
                <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Nome da Disciplina / Trilha
                  <input
                    className="input-field"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    style={{ marginTop: 4 }}
                  />
                </label>

                {selectedLocal && (
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 12,
                      background: 'rgba(16, 185, 129, 0.1)',
                      border: '1px solid rgba(16, 185, 129, 0.3)',
                      fontSize: 12,
                    }}
                  >
                    <strong>{selectedLocal.totalPages} páginas</strong> detectadas ·{' '}
                    {selectedLocal.hasSelectableText ? (
                      <>
                        texto selecionável a partir da pág.{' '}
                        <strong>{selectedLocal.firstContentPage}</strong>
                      </>
                    ) : (
                      <>
                        PDF em imagem/escaneado — o Professor usará{' '}
                        <strong>Gemini Vision (OCR automático)</strong>!
                      </>
                    )}
                    {selectedLocal.outline.length > 0 &&
                      ` · ${selectedLocal.outline.length} capítulos no sumário`}
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    Página inicial (Unidade 1)
                    <input
                      type="number"
                      className="input-field"
                      min={1}
                      max={selectedLocal?.totalPages || 9999}
                      value={startPage}
                      onChange={(e) => setStartPage(Number(e.target.value))}
                      style={{ marginTop: 4 }}
                    />
                  </label>
                  <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    Página final (Unidade 1)
                    <input
                      type="number"
                      className="input-field"
                      min={startPage}
                      max={selectedLocal?.totalPages || 9999}
                      value={endPage}
                      onChange={(e) => setEndPage(Number(e.target.value))}
                      style={{ marginTop: 4 }}
                    />
                  </label>
                </div>

                <div>
                  <div className="section-label">Quantidade de passos na trilha</div>
                  <div className="density-pills" style={{ justifyContent: 'flex-start', marginBottom: 0 }}>
                    {[
                      { id: 'auto', label: 'Auto (pelo volume)' },
                      { id: 'curta', label: 'Curta (2+1)' },
                      { id: 'media', label: 'Média (5+1)' },
                      { id: 'completa', label: 'Completa (9+1)' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`density-pill ${density === opt.id ? 'active' : ''}`}
                        onClick={() => setDensity(opt.id)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {selectedLocal && selectedLocal.outline.length > 0 && (
                  <div>
                    <div className="section-label">Atalho pelo Sumário</div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', maxHeight: 100, overflowY: 'auto' }}>
                      {selectedLocal.outline.slice(0, 12).map((o, idx) => (
                        <button
                          key={idx}
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => {
                            if (o.page) {
                              setStartPage(o.page);
                              setEndPage(Math.min(selectedLocal.totalPages, o.page + 15));
                            }
                            setFocusHint(o.title);
                          }}
                        >
                          {o.title.slice(0, 28)}
                          {o.page ? ` p.${o.page}` : ''}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {error && (
              <div
                style={{
                  marginTop: 14,
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: 'rgba(251,113,133,0.16)',
                  border: '1px solid rgba(251,113,133,0.45)',
                  color: '#fda4af',
                  fontSize: 13,
                }}
              >
                {error}
              </div>
            )}

            <div style={{ marginTop: 20, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button className="btn btn-ghost" onClick={onClose}>
                Cancelar
              </button>
              <button
                className="btn btn-primary"
                disabled={(!selectedLocal && !dragFile) || inspecting}
                onClick={handleGenerate}
              >
                <Sparkles size={16} /> Gerar PATH de Estudo
              </button>
            </div>
          </>
        )}
      </motion.div>
    </div>
  );
};
