import { useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import type { CapexAttachment } from '../../types';

export function formatAttachmentSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 Б';
  const units = ['Б', 'КБ', 'МБ', 'ГБ'];
  const index = Math.min(
    units.length - 1,
    Math.floor(Math.log(bytes) / Math.log(1024)),
  );
  const value = bytes / 1024 ** index;
  return `${value.toLocaleString('ru-RU', {
    maximumFractionDigits: index === 0 ? 0 : 1,
  })} ${units[index]}`;
}

export function readCapexAttachment(file: File): Promise<CapexAttachment> {
  return new Promise((resolve) => {
    const base: CapexAttachment = {
      id:
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      name: file.name,
      size: file.size,
      type: file.type || 'application/octet-stream',
      uploaded_at: new Date().toISOString(),
    };
    const reader = new FileReader();
    reader.onload = () =>
      resolve({
        ...base,
        data_url: typeof reader.result === 'string' ? reader.result : undefined,
      });
    reader.onerror = () => resolve(base);
    reader.readAsDataURL(file);
  });
}

export function CapexAttachmentsModal({
  item,
  title,
  eyebrow = 'Вложения CAPEX',
  onClose,
  onAdd,
  onRemove,
}: {
  item: {
    id: string;
    asset?: string;
    attachments?: CapexAttachment[];
  };
  title?: string;
  eyebrow?: string;
  onClose: () => void;
  onAdd: (attachments: CapexAttachment[]) => void;
  onRemove: (attachmentId: string) => void;
}) {
  const [isDragging, setIsDragging] = useState(false);

  const addFiles = async (files: File[]) => {
    if (files.length === 0) return;
    const uploaded = await Promise.all(files.map(readCapexAttachment));
    onAdd(uploaded);
  };

  const onSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    await addFiles(files);
  };

  const hasFiles = (event: DragEvent<HTMLElement>) =>
    Array.from(event.dataTransfer?.types ?? []).includes('Files');

  const onDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(true);
  };

  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'copy';
    if (!isDragging) setIsDragging(true);
  };

  const onDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (!hasFiles(event)) return;
    const nextTarget = event.relatedTarget as Node | null;
    if (nextTarget && event.currentTarget.contains(nextTarget)) return;
    setIsDragging(false);
  };

  const onDrop = async (event: DragEvent<HTMLDivElement>) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    await addFiles(Array.from(event.dataTransfer?.files ?? []));
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className={`capex-attachments-modal${isDragging ? ' is-dragover' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label="Вложения актива"
        onDragEnter={onDragEnter}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        {isDragging && (
          <div className="capex-attachments-dropzone" aria-hidden="true">
            <svg
              width="28"
              height="28"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 16V4" />
              <path d="M7 9l5-5 5 5" />
              <path d="M20 16v3a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-3" />
            </svg>
            <span>Отпустите файлы, чтобы прикрепить их к активу</span>
          </div>
        )}
        <div className="capex-attachments-head">
          <div>
            <div className="eyebrow">{eyebrow}</div>
            <h3>{title || item.asset || item.id}</h3>
          </div>
          <button
            type="button"
            className="capex-attachments-close"
            onClick={onClose}
            aria-label="Закрыть"
          >
            ×
          </button>
        </div>
        <div className="capex-attachments-body">
          <label className="capex-attachments-add">
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
            Добавить вложения
            <input type="file" multiple onChange={onSelected} />
          </label>

          {(item.attachments ?? []).length > 0 ? (
            <ul className="document-list capex-attachments-list">
              {(item.attachments ?? []).map((attachment) => (
                <li key={attachment.id}>
                  {attachment.data_url ? (
                    <a
                      href={attachment.data_url}
                      download={attachment.name}
                      className="capex-attachment-name"
                    >
                      {attachment.name}
                    </a>
                  ) : (
                    <span className="capex-attachment-name">
                      {attachment.name}
                    </span>
                  )}
                  <span className="doc-size">
                    {formatAttachmentSize(attachment.size)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemove(attachment.id)}
                  >
                    Удалить
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small capex-attachments-empty">
              Вложений пока нет. Перетащите файлы сюда или нажмите «Добавить
              вложения», чтобы прикрепить их к активу.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
