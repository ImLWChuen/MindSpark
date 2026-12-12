/**
 * client/src/data/sync_queue
 * Responsibility: Persistent on-device queues of data awaiting server synchronization
 * (offline learning attempts and educator observation notes).
 */
export const CLIENT_SYNC_QUEUE_PACKAGE = 'data.sync_queue';

export {
  clearPendingNotes,
  enqueuePendingNote,
  getPendingNotes,
  removePendingNote,
  type PendingNote,
} from './noteQueue.js';
