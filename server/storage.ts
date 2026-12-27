import { getApps } from 'firebase-admin/app';
import { getStorage } from 'firebase-admin/storage';

export async function uploadDocumentToStorage(params: {
  uid: string;
  fileId: string;
  fileName: string;
  buffer: Buffer;
  mimeType: string;
}): Promise<string> {
  const bucketName = process.env.FIREBASE_STORAGE_BUCKET?.trim();
  if (!bucketName || !getApps().length) {
    throw new Error('Firebase Storage bucket is not configured.');
  }
  const storagePath = `users/${params.uid}/documents/${params.fileId}/${params.fileName}`;
  const bucket = getStorage().bucket(bucketName);
  const file = bucket.file(storagePath);
  await file.save(params.buffer, {
    contentType: params.mimeType,
    metadata: {
      metadata: {
        uid: params.uid,
        fileId: params.fileId,
      },
    },
  });
  return storagePath;
}

export async function deleteDocumentFromStorage(storagePath: string): Promise<void> {
  const bucketName = process.env.FIREBASE_STORAGE_BUCKET?.trim();
  if (!bucketName || !getApps().length) return;
  const bucket = getStorage().bucket(bucketName);
  await bucket.file(storagePath).delete({ ignoreNotFound: true });
}
