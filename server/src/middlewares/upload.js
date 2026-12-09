import multer from 'multer';
import { httpError } from '../utils/httpError.js';

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'application/pdf'];

// Dummy licence upload: the file is kept in memory only so we can read its metadata.
// It is never written to disk or stored.
export const uploadLicence = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (ALLOWED_TYPES.includes(file.mimetype)) return cb(null, true);
    cb(httpError(400, 'INVALID_FILE', 'Licence must be a JPG, PNG or PDF file'));
  },
}).single('licence');
