import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';
import { badRequest } from '../errors.js';
import { ALLOWED_TYPES } from '../middleware/upload.js';

// Content must match the claimed type, not just the name / header (SPEC 5.7, 9).
const SIGNATURES = {
  'image/png': [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  'image/jpeg': [0xff, 0xd8, 0xff],
  'application/pdf': [0x25, 0x50, 0x44, 0x46, 0x2d], // %PDF-
};

function contentMatchesType(buffer, mimeType) {
  if (mimeType === 'text/plain') return !buffer.includes(0); // binary files contain NUL bytes
  const sig = SIGNATURES[mimeType];
  return Boolean(sig) && sig.every((byte, i) => buffer[i] === byte);
}

/** Keep only the base name, drop control characters, cap the length for the DB column. */
export function cleanOriginalName(name) {
  const base = path.basename(String(name).replaceAll('\\', '/'));
  // eslint-disable-next-line no-control-regex
  const cleaned = base.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return (cleaned || 'file').slice(-255);
}

/** Reject files whose bytes do not match their declared type, or that are empty. */
export function validateFiles(files) {
  for (const file of files) {
    const message = `「${cleanOriginalName(file.originalname)}」`;
    if (file.size === 0) throw badRequest('INVALID_FILE_TYPE', `${message}是空檔案`, { files: `${message}是空檔案` });
    const ext = path.extname(file.originalname).toLowerCase();
    if (ALLOWED_TYPES[ext] !== file.mimetype || !contentMatchesType(file.buffer, file.mimetype)) {
      const msg = `${message}的內容和檔案類型不符`;
      throw badRequest('INVALID_FILE_TYPE', msg, { files: msg });
    }
  }
}

/**
 * Write files to the upload folder under random names (UUID + allowed extension).
 * Returns metadata rows and a cleanup() that deletes the written files.
 */
export async function storeFiles(files) {
  await mkdir(config.uploadDir, { recursive: true });
  const written = [];
  const cleanup = () => Promise.all(written.map((p) => unlink(p).catch(() => {})));
  try {
    const stored = [];
    for (const file of files) {
      const ext = path.extname(file.originalname).toLowerCase();
      const storedName = `${randomUUID()}${ext}`;
      const fullPath = path.join(config.uploadDir, storedName);
      await writeFile(fullPath, file.buffer, { flag: 'wx' });
      written.push(fullPath);
      stored.push({
        original_name: cleanOriginalName(file.originalname),
        stored_name: storedName,
        mime_type: file.mimetype,
        size_bytes: file.size,
      });
    }
    return { stored, cleanup };
  } catch (err) {
    await cleanup();
    throw err;
  }
}

/** Absolute path of a stored file. stored_name comes from our DB, never from the request. */
export function storedFilePath(storedName) {
  return path.join(config.uploadDir, path.basename(storedName));
}
