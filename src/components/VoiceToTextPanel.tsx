import { useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { Check, Copy, Mic, RotateCcw, Save, Square, Wand2 } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useVoiceRecorder, type SpeechLanguageOption } from '../hooks/useVoiceRecorder';
import type { VoiceContextMode, VoiceExtractionResult } from '../types';

interface VoiceToTextPanelProps {
  uid: string | null;
  mode: VoiceContextMode;
  title?: string;
  subtitle?: string;
  onApplyExtraction?: (result: VoiceExtractionResult, rawText: string) => void;
  applyButtonLabel?: string;
}

export function VoiceToTextPanel({
  uid,
  mode,
  title = 'Voice to Text',
  subtitle = 'మాట్లాడినది టెక్స్ట్‌గా మారుతుంది · Speak in Telugu, English, or Tenglish',
  onApplyExtraction,
  applyButtonLabel = 'Use in Form',
}: VoiceToTextPanelProps) {
  const {
    isRecording,
    isProcessing,
    language,
    setLanguage,
    liveText,
    setLiveText,
    interimText,
    result,
    error,
    hasRetryableAudio,
    retryLastAudio,
    startRecording,
    stopRecording,
    formatAndExtractText,
    clearText,
  } = useVoiceRecorder(mode);

  const [copied, setCopied] = useState(false);
  const [savingLog, setSavingLog] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const combinedText = interimText
    ? `${liveText}${liveText ? ' ' : ''}${interimText}`
    : liveText;

  const handleCopy = async () => {
    if (!combinedText.trim()) return;
    await navigator.clipboard.writeText(combinedText.trim());
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleSaveTranscript = async () => {
    const clean = liveText.trim();
    if (!clean || !uid) return;
    setSavingLog(true);
    setSavedNotice(false);
    try {
      await addDoc(collection(db, 'voice_logs'), {
        ownerUid: uid,
        rawTranscript: clean.slice(0, 4000),
        cleanedText: (result?.cleanedText || clean).slice(0, 4000),
        language,
        contextMode: mode,
        createdAt: serverTimestamp(),
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'voice_logs');
    } finally {
      setSavingLog(false);
    }
  };

  const handleFormatAndApply = async () => {
    const target = liveText.trim();
    if (!target) return;
    const structured = result?.cleanedText === target ? result : await formatAndExtractText(target);
    if (structured && onApplyExtraction) {
      onApplyExtraction(structured, structured.cleanedText || target);
    } else if (onApplyExtraction) {
      onApplyExtraction(
        {
          transcript: target,
          cleanedText: target,
          englishSummary: '',
          teluguText: '',
          extracted: { notes: target },
        },
        target
      );
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Spoken Language"
            value={language}
            onChange={(e) => setLanguage(e.target.value as SpeechLanguageOption)}
            disabled={isRecording}
            className="h-9 px-3 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="te-IN">Telugu (తెలుగు)</option>
            <option value="en-IN">English / Tenglish (IN)</option>
            <option value="en-US">English (US)</option>
          </select>

          {!isRecording ? (
            <button
              type="button"
              onClick={() => void startRecording()}
              disabled={isProcessing}
              className="h-9 px-4 inline-flex items-center gap-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Mic className="w-3.5 h-3.5" />
              <span>Speak Now</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={stopRecording}
              className="h-9 px-4 inline-flex items-center gap-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Stop & Convert</span>
            </button>
          )}
        </div>
      </div>

      {isRecording && (
        <div className="flex items-center justify-between px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
          <span className="font-medium">Listening to microphone... Speak clearly in Telugu or English.</span>
          <span className="font-mono-tabular">REC</span>
        </div>
      )}

      {isProcessing && (
        <div className="px-3 py-2 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-800 font-medium">
          Converting speech to text and extracting details...
        </div>
      )}

      {error && (
        <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex flex-wrap items-center justify-between gap-2">
          <span>{error}</span>
          {hasRetryableAudio && (
            <button
              type="button"
              onClick={() => void retryLastAudio()}
              disabled={isProcessing}
              className="px-2.5 py-1 text-xs font-semibold text-red-800 bg-white border border-red-200 hover:bg-red-100 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              Retry Audio
            </button>
          )}
        </div>
      )}

      <div className="space-y-2">
        <label htmlFor={`voice-text-${mode}`} className="block text-xs font-medium text-slate-600">
          Spoken Text Output (Editable)
        </label>
        <textarea
          id={`voice-text-${mode}`}
          rows={4}
          value={combinedText}
          onChange={(e) => setLiveText(e.target.value)}
          placeholder="Press 'Speak Now' and talk (e.g., 'Naa peru Ramesh, phone 9876543210, Madhapur lo AC repair kavali')..."
          className="w-full p-3 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600 resize-y"
        />
      </div>

      {(result?.teluguText || result?.englishSummary) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
          {result.teluguText && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="text-xs font-medium text-slate-500 mb-1">Telugu Script</div>
              <p className="text-sm text-slate-800">{result.teluguText}</p>
            </div>
          )}
          {result.englishSummary && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="text-xs font-medium text-slate-500 mb-1">English Summary</div>
              <p className="text-sm text-slate-800">{result.englishSummary}</p>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void formatAndExtractText()}
            disabled={isProcessing || !liveText.trim()}
            className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>Clean & Format</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopy()}
            disabled={!combinedText.trim()}
            className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy Text'}</span>
          </button>

          {uid && (
            <button
              type="button"
              onClick={() => void handleSaveTranscript()}
              disabled={savingLog || !liveText.trim()}
              className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingLog ? 'Saving...' : savedNotice ? 'Saved' : 'Save Log'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={clearText}
            disabled={!combinedText.trim()}
            className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>
        </div>

        {onApplyExtraction && (
          <button
            type="button"
            onClick={() => void handleFormatAndApply()}
            disabled={isProcessing || !liveText.trim()}
            className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <span>{applyButtonLabel}</span>
          </button>
        )}
      </div>
    </section>
  );
}
