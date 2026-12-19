import { createStart } from "@tanstack/react-start";
import {
  authMiddleware,
  authRequestMiddleware,
  securityHeadersMiddleware,
} from "@/lib/auth-middleware";

// Every request gets security headers + isolated store context; every server
// function runs through session auth middleware.
export const startInstance = createStart(() => ({
  requestMiddleware: [securityHeadersMiddleware, authRequestMiddleware],
  functionMiddleware: [authMiddleware],
}));
