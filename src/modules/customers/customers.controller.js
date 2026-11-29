import * as service from './customers.service.js';

// Express 4 does not catch async errors by itself.
const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

export const register = handle(async (req, res) => {
  res.status(201).json(await service.register(req.body));
});

export const login = handle(async (req, res) => {
  res.json(await service.login(req.body));
});

export const forgotPassword = handle(async (req, res) => {
  res.json(await service.forgotPassword(req.body.email));
});

export const resetPassword = handle(async (req, res) => {
  res.json(await service.resetPassword(req.body));
});

export const getMe = handle(async (req, res) => {
  res.json({ user: await service.getProfile(req.user.id) });
});

export const updateMe = handle(async (req, res) => {
  res.json({ user: await service.updateProfile(req.user.id, req.body) });
});

export const listAddresses = handle(async (req, res) => {
  res.json({ addresses: await service.listAddresses(req.user.id) });
});

export const createAddress = handle(async (req, res) => {
  res.status(201).json({ address: await service.createAddress(req.user.id, req.body) });
});

export const updateAddress = handle(async (req, res) => {
  res.json({ address: await service.updateAddress(req.user.id, req.params.id, req.body) });
});

export const deleteAddress = handle(async (req, res) => {
  await service.deleteAddress(req.user.id, req.params.id);
  res.status(204).end();
});