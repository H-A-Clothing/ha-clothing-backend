// Product image request and response handling.
import multer from "multer";
import { AppError } from "../../utils/errors.js";
import * as service from "./product-images.service.js";
import { MAX_FILE_BYTES, MAX_FILES, parseId } from "./product-images.validation.js";

// Express 4 does not catch errors from async handlers, so pass them to next().
const handle = (fn) => (req, res, next) => fn(req, res, next).catch(next);

// Photos are kept in memory, checked, and then saved by config/storage.js.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_FILE_BYTES, files: MAX_FILES } }).array("images", MAX_FILES);

const UPLOAD_ERRORS = {
  LIMIT_FILE_SIZE: `Each photo must be ${MAX_FILE_BYTES / 1024 / 1024} MB or smaller`,
  LIMIT_FILE_COUNT: `Upload at most ${MAX_FILES} photos at a time`,
  LIMIT_UNEXPECTED_FILE: 'Send the photos in a form field named "images"',
};

const readUpload = (req, res) =>
  new Promise((resolve, reject) => {
    upload(req, res, (error) => {
      if (!error) return resolve();
      if (error instanceof multer.MulterError) return reject(AppError.badRequest(UPLOAD_ERRORS[error.code] ?? error.message));
      return reject(error);
    });
  });

export const uploadImages = handle(async (req, res) => {
  const productId = parseId(req.params.id);
  await readUpload(req, res);
  res.status(201).json({ data: await service.uploadImages(productId, req.files, req.body) });
});

export const updateImage = handle(async (req, res) => {
  res.json({ data: await service.updateImage(parseId(req.params.imageId), req.body) });
});

export const deleteImage = handle(async (req, res) => {
  res.json({ data: await service.deleteImage(parseId(req.params.imageId)) });
});