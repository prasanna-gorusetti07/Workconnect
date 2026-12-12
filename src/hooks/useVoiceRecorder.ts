import { useCallback, useEffect, useRef, useState } from 'react';
import type { VoiceContextMode, VoiceExtractionResult } from '../types';

export type SpeechLanguageOption = 'te-IN' | 'en-IN' | 'en-US';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionInstance) | null {
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

export function useVoiceRecorder(mode: VoiceContextMode) {
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [language, setLanguage] = useState<SpeechLanguageOption>('te-IN');
  const [liveText, setLiveText] = useState('');
  const [interimText, setInterimText] = useState('');
  const [result, setResult] = useState<VoiceExtractionResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const lastAudioBlobRef = useRef<Blob | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const isRecordingRef = useRef(false);

  const stopCleanup = useCallback(() => {
    isRecordingRef.current = false;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore stop errors
      }
      recognitionRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopCleanup();
    };
  }, [stopCleanup]);

  const languageLabel =
    language === 'te-IN'
      ? 'Telugu and Tenglish'
      : language === 'en-IN'
        ? 'Indian English and Tenglish'
        : 'English';

  const processAudioBlob = useCallback(
    async (blob: Blob) => {
      if (blob.size < 400) {
        return;
      }
      lastAudioBlobRef.current = blob;
      setIsProcessing(true);
      setError(null);
      try {
        const audioBase64 = await blobToBase64(blob);
        const res = await fetch('/api/voice/transcribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audioBase64,
            mimeType: blob.type || 'audio/webm',
            languageHint: languageLabel,
            mode,
          }),
        });
        const data = (await res.json()) as VoiceExtractionResult & { error?: string };
        if (!res.ok) {
          throw new Error(data.error || 'Voice transcription failed.');
        }
        lastAudioBlobRef.current = null;
        if (data.cleanedText || data.transcript) {
          const textOut = data.cleanedText || data.transcript;
          setLiveText(textOut);
          setInterimText('');
          setResult(data);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to transcribe audio.');
      } finally {
        setIsProcessing(false);
      }
    },
    [languageLabel, mode]
  );

  const retryLastAudio = useCallback(async () => {
    if (!lastAudioBlobRef.current) return;
    await processAudioBlob(lastAudioBlobRef.current);
  }, [processAudioBlob]);

  const startRecording = useCallback(async () => {
    setError(null);
    setInterimText('');
    chunksRef.current = [];

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : 'audio/webm';

      const recorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const recordedBlob = new Blob(chunksRef.current, { type: mimeType });
        stopCleanup();
        void processAudioBlob(recordedBlob);
      };

      recorder.start(500);
      isRecordingRef.current = true;
      setIsRecording(true);

      // Start browser live SpeechRecognition alongside MediaRecorder for instant live text feedback
      const SpeechCtor = getSpeechRecognitionCtor();
      if (SpeechCtor) {
        const recognition = new SpeechCtor();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = language;
        recognition.onresult = (event) => {
          let finalAddition = '';
          let interim = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const res = event.results[i];
            const piece = res[0]?.transcript || '';
            if (res.isFinal) {
              finalAddition += piece + ' ';
            } else {
              interim += piece;
            }
          }
          if (finalAddition.trim()) {
            setLiveText((prev) => (prev ? `${prev.trim()} ${finalAddition.trim()}` : finalAddition.trim()));
          }
          setInterimText(interim);
        };
        recognition.onerror = () => {
          // MediaRecorder + Gemini transcription remains active even if browser SpeechRecognition errors
        };
        recognition.onend = () => {
          if (isRecordingRef.current && recognitionRef.current === recognition) {
            try {
              recognition.start();
            } catch {
              // ignore restart race
            }
          }
        };
        recognitionRef.current = recognition;
        try {
          recognition.start();
        } catch {
          // ignore if already started
        }
      }
    } catch (err) {
      stopCleanup();
      setIsRecording(false);
      setError(
        err instanceof Error
          ? err.message
          : 'Microphone permission denied. Please allow microphone access.'
      );
    }
  }, [language, processAudioBlob, stopCleanup]);

  const stopRecording = useCallback(() => {
    setIsRecording(false);
    isRecordingRef.current = false;
    setInterimText('');
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      stopCleanup();
    }
  }, [stopCleanup]);

  const formatAndExtractText = useCallback(
    async (textOverride?: string) => {
      const target = (textOverride ?? liveText).trim();
      if (!target) return null;
      setIsProcessing(true);
      setError(null);
      try {
        const res = await fetch('/api/voice/structure', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            transcript: target,
            mode,
            languageHint: languageLabel,
          }),
        });
        const data = (await res.json()) as VoiceExtractionResult & { error?: string };
        if (!res.ok) {
          throw new Error(data.error || 'Failed to format spoken text.');
        }
        setLiveText(data.cleanedText || target);
        setResult(data);
        return data;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to structure text.');
        return null;
      } finally {
        setIsProcessing(false);
      }
    },
    [languageLabel, liveText, mode]
  );

  const clearText = useCallback(() => {
    lastAudioBlobRef.current = null;
    setLiveText('');
    setInterimText('');
    setResult(null);
    setError(null);
  }, []);

  return {
    isRecording,
    isProcessing,
    language,
    setLanguage,
    liveText,
    setLiveText,
    interimText,
    result,
    error,
    hasRetryableAudio: Boolean(lastAudioBlobRef.current),
    retryLastAudio,
    startRecording,
    stopRecording,
    formatAndExtractText,
    clearText,
  };
}
