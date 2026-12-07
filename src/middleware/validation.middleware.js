import { ValidationError } from '../utils/errors.js';

// validator(data) must return { value, errors }.
// source: 'body' or 'params'
export function validate(validator, source = 'body') {
  return (req, res, next) => {
    const { value, errors } = validator(req[source] ?? {});
    if (errors.length > 0) {
      return next(new ValidationError(errors));
    }
    req[source] = value;
    next();
  };
}