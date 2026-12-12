import { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { Trash2 } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { VoiceTranscriptLog } from '../types';

interface VoiceHistoryListProps {
  uid: string;
  isAdmin: boolean;
}

export function VoiceHistoryList({ uid, isAdmin }: VoiceHistoryListProps) {
  const [logs, setLogs] = useState<VoiceTranscriptLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const path = 'voice_logs';
    const q = isAdmin
      ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(20))
      : query(
          collection(db, path),
          where('ownerUid', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(20)
        );

    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        setLogs(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<VoiceTranscriptLog, 'id'>),
          }))
        );
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );

    return unsubscribe;
  }, [uid, isAdmin]);

  const handleDelete = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'voice_logs', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `voice_logs/${id}`);
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200">
        <h3 className="text-base font-semibold text-slate-900">Saved Voice-to-Text Logs</h3>
        <p className="text-xs text-slate-500">
          మాట్లాడి సేవ్ చేసిన టెక్స్ట్ రికార్డులు · Persisted speech-to-text notes
        </p>
      </div>

      {loading ? (
        <div className="p-5 text-sm text-slate-500">Loading voice logs...</div>
      ) : logs.length === 0 ? (
        <div className="p-6 text-center text-xs text-slate-500">
          No saved voice transcripts yet. Click &ldquo;Save Log&rdquo; in the Voice-to-Text box above.
        </div>
      ) : (
        <div className="divide-y divide-slate-200">
          {logs.map((log) => (
            <div key={log.id} className="px-5 py-3 flex items-start justify-between gap-4">
              <div className="space-y-1">
                <p className="text-sm text-slate-900">{log.cleanedText || log.rawTranscript}</p>
                <div className="text-xs text-slate-500 flex items-center gap-2">
                  <span>{log.language}</span>
                  <span aria-hidden="true">·</span>
                  <span>{log.contextMode.replace('_', ' ')}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleDelete(log.id)}
                className="p-1.5 text-slate-400 hover:text-red-600 rounded-md transition-colors shrink-0"
                title="Delete transcript"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
