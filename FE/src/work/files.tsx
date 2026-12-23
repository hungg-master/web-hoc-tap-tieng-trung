import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Download,
  ExternalLink,
  FileText,
  Mic,
  Paperclip,
  Square,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { fileUrl, upload, type FileInfo } from '../lib';
import { Dialog, Feedback } from './ui';

export type Attachment = FileInfo | File;
const supported =
  '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png,.webp,.mp3,.wav,.ogg,.m4a,.webm';
const imageTypes = 'image/jpeg,image/png,image/webp';
const audioTypes = 'audio/mpeg,audio/wav,audio/webm,audio/ogg,audio/mp4,.m4a';

export async function sendFiles(files: Attachment[]) {
  const ids: string[] = [];
  for (const file of files) ids.push('id' in file ? file.id : (await upload(file)).id);
  return ids;
}

function ImagePreview({ src, name }: { src: string; name: string }) {
  const [zoom, setZoom] = useState(0);
  return (
    <>
      <button
        className="wk-thumb"
        type="button"
        onClick={() => setZoom(1)}
        aria-label={'Phóng to ' + name}
      >
        <img src={src} alt={name} loading="lazy" />
        <ZoomIn size={17} />
      </button>
      {zoom > 0 && (
        <Dialog title={name} wide onClose={() => setZoom(0)}>
          <div className="row wk-zoom">
            <button
              type="button"
              className="outline"
              aria-label="Thu nhỏ"
              disabled={zoom <= 1}
              onClick={() => setZoom(zoom - 0.5)}
            >
              <ZoomOut size={17} />
            </button>
            <span>{zoom * 100}%</span>
            <button
              type="button"
              className="outline"
              aria-label="Phóng to"
              disabled={zoom >= 5}
              onClick={() => setZoom(zoom + 0.5)}
            >
              <ZoomIn size={17} />
            </button>
          </div>
          <div className="wk-viewport">
            <img src={src} alt={name} style={{ width: zoom * 100 + '%' }} />
          </div>
        </Dialog>
      )}
    </>
  );
}

function AttachmentCard({
  file,
  index,
  controls,
}: {
  file: Attachment;
  index: number;
  controls?: React.ReactNode;
}) {
  const [local, setLocal] = useState('');
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    if ('id' in file) return;
    const src = URL.createObjectURL(file);
    setLocal(src);
    return () => URL.revokeObjectURL(src);
  }, [file]);
  const src = 'id' in file ? fileUrl(file.id) : local;
  const mime = 'id' in file ? file.mime : file.type;
  const image = mime.startsWith('image/');
  const audio = mime.startsWith('audio/');
  const pdf = mime === 'application/pdf';
  return (
    <div className="wk-file">
      {src && image ? (
        <ImagePreview src={src} name={file.name} />
      ) : (
        <div className="wk-file-mark">{audio ? <Mic size={18} /> : <FileText size={18} />}</div>
      )}
      <div className="wk-file-info">
        <div>
          {index + 1}. {file.name}
        </div>
        <small className="muted">
          {file.size > 1048576
            ? (file.size / 1048576).toFixed(1) + ' MB'
            : Math.ceil(file.size / 1024) + ' KB'}
        </small>
        {src && audio && (
          <audio key={src} controls preload="metadata" src={src} aria-label={file.name} />
        )}
      </div>
      <div className="wk-tools">
        {src && pdf && (
          <button className="wk-link" type="button" onClick={() => setOpened(!opened)}>
            {opened ? 'Đóng PDF' : 'Xem PDF'}
          </button>
        )}
        {src && 'id' in file && (
          <a
            href={src}
            download={file.name}
            className="wk-icon"
            title="Tải xuống"
            aria-label={'Tải xuống ' + file.name}
          >
            <Download size={17} />
          </a>
        )}
        {controls}
      </div>
      {opened && src && pdf && (
        <div className="wk-pdf">
          <a className="wk-link" href={src} target="_blank" rel="noopener noreferrer">
            <ExternalLink size={15} /> Mở PDF trong thẻ mới
          </a>
          <iframe title={file.name} src={src} />
        </div>
      )}
    </div>
  );
}

export function Files({ files }: { files: FileInfo[] }) {
  return files.length ? (
    <div className="wk-files">
      {files.map((file, index) => (
        <AttachmentCard key={file.id} file={file} index={index} />
      ))}
    </div>
  ) : null;
}

function Recorder({
  onChoose,
  onBusy,
  hasFile,
}: {
  onChoose: (file: File) => void;
  onBusy: (busy: boolean) => void;
  hasFile: boolean;
}) {
  const recorder = useRef<MediaRecorder | null>(null);
  const active = useRef(true);
  const [mode, setMode] = useState<'idle' | 'waiting' | 'recording' | 'saving'>('idle');
  const [error, setError] = useState('');
  const [duration, setDuration] = useState(0);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      const current = recorder.current;
      if (!current) return;
      current.onstop = null;
      current.onerror = null;
      if (current.state !== 'inactive') current.stop();
      current.stream.getTracks().forEach((track) => track.stop());
    };
  }, []);
  useEffect(() => {
    if (mode !== 'recording') return;
    const start = Date.now();
    const timer = setInterval(() => setDuration(Math.floor((Date.now() - start) / 1000)), 500);
    return () => clearInterval(timer);
  }, [mode]);
  function finish() {
    recorder.current?.stream.getTracks().forEach((track) => track.stop());
    recorder.current = null;
    if (active.current) {
      setMode('idle');
      onBusy(false);
    }
  }
  async function start() {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setError('Trình duyệt này chưa hỗ trợ thu âm. Hãy dùng HTTPS hoặc chọn tệp âm thanh.');
      return;
    }
    setMode('waiting');
    onBusy(true);
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!active.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'].find(
        (type) => MediaRecorder.isTypeSupported(type),
      );
      const current = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const parts: Blob[] = [];
      current.ondataavailable = (event) => {
        if (event.data.size) parts.push(event.data);
      };
      current.onstop = () => {
        if (active.current && parts.length) {
          const type = (current.mimeType || parts[0].type || 'audio/webm').split(';')[0];
          const suffix = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
          onChoose(new File(parts, 'Bai-noi-' + Date.now() + '.' + suffix, { type }));
        } else if (active.current) setError('Bản ghi trống. Hãy thu lại hoặc chọn tệp âm thanh.');
        finish();
      };
      current.onerror = () => {
        current.onstop = null;
        setError('Thu âm bị gián đoạn. Hãy thử lại hoặc chọn tệp có sẵn.');
        finish();
      };
      recorder.current = current;
      current.start();
      setDuration(0);
      setMode('recording');
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      if (active.current)
        setError('Không dùng được micro. Hãy cấp quyền ghi âm hoặc chọn tệp âm thanh có sẵn.');
      finish();
    }
  }
  return (
    <>
      {mode === 'recording' ? (
        <button
          type="button"
          className="primary"
          onClick={() => {
            const current = recorder.current;
            if (current?.state === 'recording') {
              setMode('saving');
              current.stop();
            }
          }}
        >
          <Square size={14} fill="currentColor" />
          Dừng · {Math.floor(duration / 60)}:{String(duration % 60).padStart(2, '0')}
        </button>
      ) : (
        <button type="button" className="outline" disabled={mode !== 'idle'} onClick={start}>
          <Mic size={16} />
          {mode === 'waiting'
            ? 'Đang xin quyền…'
            : mode === 'saving'
              ? 'Đang lưu…'
              : hasFile
                ? 'Thu lại'
                : 'Ghi âm'}
        </button>
      )}
      <Feedback error={error} />
    </>
  );
}

export function FilePicker({
  files,
  change,
  kind = 'file',
  recording = false,
  onRecording,
}: {
  files: Attachment[];
  change: (files: Attachment[]) => void;
  kind?: string;
  recording?: boolean;
  onRecording?: (busy: boolean) => void;
}) {
  const [error, setError] = useState('');
  const photo = kind === 'photo';
  const audio = kind === 'audio';
  const picker = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  function add(input: HTMLInputElement) {
    const next = Array.from(input.files || []);
    input.value = '';
    if (!next.length) return;
    setError('');
    if (!audio && next.length + files.length > 20) {
      setError('Mỗi lần nộp tối đa 20 tệp.');
      return;
    }
    if (photo && next.some((file) => !file.type.startsWith('image/'))) {
      setError('Hãy chọn ảnh bài viết.');
      return;
    }
    if (
      audio &&
      !next[0].type.startsWith('audio/') &&
      !/\.(webm|ogg|mp3|wav|m4a)$/i.test(next[0].name)
    ) {
      setError('Hãy chọn một tệp âm thanh.');
      return;
    }
    change(audio ? [next[0]] : [...files, ...next]);
  }
  function move(from: number, to: number) {
    const ordered = [...files];
    ordered.splice(to, 0, ...ordered.splice(from, 1));
    change(ordered);
  }
  return (
    <div className="wk-files">
      <div className="row">
        {photo && (
          <>
            <input
              hidden
              type="file"
              ref={camera}
              capture="environment"
              accept={imageTypes}
              onChange={(e) => add(e.currentTarget)}
            />
            <button type="button" className="outline" onClick={() => camera.current?.click()}>
              <Camera size={17} />
              Chụp ảnh
            </button>
          </>
        )}
        {audio && onRecording && (
          <Recorder
            hasFile={!!files.length}
            onBusy={onRecording}
            onChoose={(file) => {
              setError('');
              change([file]);
            }}
          />
        )}
        <input
          hidden
          ref={picker}
          type="file"
          multiple={!audio}
          accept={photo ? imageTypes : audio ? audioTypes : supported}
          onChange={(e) => add(e.currentTarget)}
        />
        <button
          type="button"
          disabled={recording}
          className="outline"
          onClick={() => picker.current?.click()}
        >
          <Paperclip size={16} />
          {photo ? 'Chọn ảnh' : audio ? 'Chọn tệp âm thanh' : 'Đính kèm tệp'}
        </button>
      </div>
      <Feedback error={error} />
      {files.map((file, index) => (
        <AttachmentCard
          key={'id' in file ? file.id : file.name + '-' + file.lastModified + '-' + index}
          file={file}
          index={index}
          controls={
            <>
              {files.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label={'Đưa tệp ' + (index + 1) + ' lên'}
                    className="wk-icon"
                    onClick={() => move(index, index - 1)}
                    disabled={index === 0}
                  >
                    <ArrowUp size={16} />
                  </button>
                  <button
                    type="button"
                    aria-label={'Đưa tệp ' + (index + 1) + ' xuống'}
                    className="wk-icon"
                    onClick={() => move(index, index + 1)}
                    disabled={index === files.length - 1}
                  >
                    <ArrowDown size={16} />
                  </button>
                </>
              )}
              <button
                type="button"
                aria-label={'Bỏ ' + file.name}
                className="wk-icon"
                disabled={recording}
                onClick={() => change(files.filter((_, i) => i !== index))}
              >
                <Trash2 size={16} />
              </button>
            </>
          }
        />
      ))}
    </div>
  );
}
