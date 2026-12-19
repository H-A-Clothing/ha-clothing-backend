// Access rules for admin order routes.
import { query } from "../../config/database.js";
import { ForbiddenError, UnauthorizedError } from "../../utils/errors.js";

// Use after authenticate. Passes if the user is an admin or has ANY of the listed permissions.
export function requireAnyPermission(...allowedPermissions) {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return next(new UnauthorizedError("Authentication required"));
      }

      if (req.user.role === "admin") {
        return next();
      }

      // Load the role if auth middleware did not attach permissions.
      if (!Array.isArray(req.user.permissions) && (req.user.role_id || req.user.role)) {
        const { rows } = req.user.role_id
          ? await query("SELECT name, permissions FROM roles WHERE id = $1", [req.user.role_id])
          : await query("SELECT name, permissions FROM roles WHERE name = $1", [req.user.role]);

        if (rows[0]) {
          req.user.role = rows[0].name;
          req.user.permissions = rows[0].permissions || [];
        }
      }

      const { role, permissions } = req.user;
      const isAllowed =
        role === "admin" ||
        (Array.isArray(permissions) &&
          (permissions.includes("*") ||
            allowedPermissions.some((permission) => permissions.includes(permission))));

      if (!isAllowed) {
        return next(new ForbiddenError("You do not have permission to perform this action"));
      }

      return next();
    } catch (error) {
      return next(error);
    }
  };
}
