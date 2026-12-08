import test from "node:test";
import assert from "node:assert/strict";
import { validateProduct } from "../src/modules/products/products.validation.js";

test("product validation accepts the new-arrival flag on create and update", () => {
  assert.deepEqual(validateProduct({ is_new_arrival: true }, { partial: true }), { is_new_arrival: true });
  assert.deepEqual(validateProduct({ is_new_arrival: false }, { partial: true }), { is_new_arrival: false });
});

test("product validation rejects a non-boolean new-arrival flag", () => {
  assert.throws(
    () => validateProduct({ is_new_arrival: "true" }, { partial: true }),
    { status: 400, message: "Validation failed" }
  );
});
