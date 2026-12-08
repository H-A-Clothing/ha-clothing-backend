import { systemService } from "./system.service.js";

export function createSystemController(service = systemService) {
  return {
    async getSettings(req, res, next) {
      try {
        const settings = await service.getAllSettings();
        res.json({ status: "success", data: settings });
      } catch (err) {
        next(err);
      }
    },

    async updateSettingsSection(req, res, next) {
      try {
        const { section } = req.params;
        const result = await service.updateSectionSettings(
          section,
          req.body,
          req.user,
          req.ip
        );
        res.json({ status: "success", data: result });
      } catch (err) {
        next(err);
      }
    },

    async getAuditLogs(req, res, next) {
      try {
        const logs = await service.getAuditLogs(req.query);
        res.json({ status: "success", data: logs });
      } catch (err) {
        next(err);
      }
    },

    async createAuditLog(req, res, next) {
      try {
        const created = await service.logCustomEvent(req.body, req.user, req.ip);
        res.status(201).json({ status: "success", data: created });
      } catch (err) {
        next(err);
      }
    },
  };
}

export const systemController = createSystemController();