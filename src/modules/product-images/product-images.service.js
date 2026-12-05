// Product image business rules.
import { AppError } from "../../utils/errors.js";
import { withTransaction } from "../../config/database.js";
import { deleteImage as removeFile, saveImage } from "../../config/storage.js";
import * as repo from "./product-images.repository.js";
import { detectImageType, validateImageUpdate, validateUploadFields } from "./product-images.validation.js";

export async function uploadImages(productId, files, body) {
  const fields = validateUploadFields(body);

  const product = await repo.findProduct(productId);
  if (!product) throw AppError.notFound("Product not found");
  if (fields.colorId && !(await repo.findColorById(fields.colorId))) {
    throw AppError.badRequest("Validation failed", { color_id: "Colour does not exist" });
  }
  if (!files?.length) throw AppError.badRequest("Choose at least one photo");

  // Check every file before saving any of them.
  const types = files.map((file) => detectImageType(file.buffer));
  const invalid = files.filter((file, index) => !types[index]).map((file) => file.originalname);
  if (invalid.length) {
    throw AppError.badRequest("Validation failed", { images: `Not a JPG, PNG or WebP photo: ${invalid.join(", ")}` });
  }

  const urls = [];
  try {
    for (const [index, file] of files.entries()) {
      urls.push(await saveImage(file.buffer, types[index], { productId }));
    }
    await withTransaction(async (client) => {
      const state = await repo.getImageState(productId, client);
      for (const [index, url] of urls.entries()) {
        await repo.insertImage(
          {
            product_id: productId,
            color_id: fields.colorId,
            url,
            alt_text: fields.altText ?? product.name,
            sort_order: state.nextSort + index,
            is_primary: !state.hasPrimary && index === 0, // first ever photo becomes the main one
          },
          client
        );
      }
    });
  } catch (error) {
    await Promise.all(urls.map((url) => removeFile(url).catch(() => {}))); // do not leave orphan files
    throw error;
  }
  return repo.listImages(productId);
}

export async function updateImage(imageId, body) {
  const data = validateImageUpdate(body);
  if (!Object.keys(data).length) throw AppError.badRequest("Nothing to update");

  const image = await repo.findImage(imageId);
  if (!image) throw AppError.notFound("Image not found");
  if (data.color_id && !(await repo.findColorById(data.color_id))) {
    throw AppError.badRequest("Validation failed", { color_id: "Colour does not exist" });
  }

  return withTransaction(async (client) => {
    if (data.is_primary) await repo.clearPrimary(image.product_id, client);
    return repo.updateImage(imageId, data, client);
  });
}

export async function deleteImage(imageId) {
  const image = await repo.findImage(imageId);
  if (!image) throw AppError.notFound("Image not found");

  await withTransaction(async (client) => {
    await repo.deleteImageRow(imageId, client);
    if (image.is_primary) await repo.promoteFirstImage(image.product_id, client);
  });
  await removeFile(image.url).catch(() => {}); // the record is gone; a leftover file is harmless
  return { id: imageId };
}