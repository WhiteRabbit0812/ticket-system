import path from 'node:path';
import multer from 'multer';
import { badRequest } from '../errors.js';

// SPEC 5.7: 0–5 files, 5 MB each, PNG / JPEG / PDF / TXT, checked by extension + MIME type.
export const MAX_FILES = 5;
export const MAX_FILE_BYTES = 5 * 1024 * 1024;

export const ALLOWED_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
};

const TYPE_ERROR = '只能上傳 PNG、JPG、PDF 或 TXT 檔案';

const multerInstance = multer({
  storage: multer.memoryStorage(), // files are checked, then written with random names by the service
  defParamCharset: 'utf8', // keep 中文 filenames intact
  limits: { fileSize: MAX_FILE_BYTES, files: MAX_FILES, fields: 20, parts: 30 },
  fileFilter(req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ALLOWED_TYPES[ext] && ALLOWED_TYPES[ext] === file.mimetype) return cb(null, true);
    return cb(badRequest('INVALID_FILE_TYPE', TYPE_ERROR, { files: TYPE_ERROR }));
  },
});

const MULTER_MESSAGES = {
  LIMIT_FILE_SIZE: '每個檔案不能超過 5 MB',
  LIMIT_FILE_COUNT: `最多只能上傳 ${MAX_FILES} 個檔案`,
  LIMIT_UNEXPECTED_FILE: `最多只能上傳 ${MAX_FILES} 個檔案`,
};

/**
 * Parse multipart/form-data with up to MAX_FILES files under `files` (or `files[]`).
 * Puts the files on req.files as an array.
 */
export function ticketFilesUpload(req, res, next) {
  const handler = multerInstance.fields([
    { name: 'files', maxCount: MAX_FILES },
    { name: 'files[]', maxCount: MAX_FILES },
  ]);
  handler(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      const message = MULTER_MESSAGES[err.code] ?? '上傳的資料格式不正確';
      return next(badRequest('INVALID_UPLOAD', message, { files: message }));
    }
    if (err) return next(err);
    const files = [...(req.files?.files ?? []), ...(req.files?.['files[]'] ?? [])];
    if (files.length > MAX_FILES) {
      const message = MULTER_MESSAGES.LIMIT_FILE_COUNT;
      return next(badRequest('INVALID_UPLOAD', message, { files: message }));
    }
    req.files = files;
    next();
  });
}
