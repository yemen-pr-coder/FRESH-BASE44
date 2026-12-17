import { createStart } from "@tanstack/react-start";
import {
  authMiddleware,
  base44RequestMiddleware,
  securityHeadersMiddleware,
} from "@/lib/auth-middleware";

// Every request gets security headers + isolated store context; every server
// function runs through session auth middleware.
export const startInstance = createStart(() => ({
  requestMiddleware: [securityHeadersMiddleware, base44RequestMiddleware],
  functionMiddleware: [authMiddleware],
}));
