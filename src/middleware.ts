import NextAuth from "next-auth";
import { authConfig } from "./auth.config";

// Turns away signed-out visitors before any staff page renders.
export default NextAuth(authConfig).auth;

export const config = { matcher: ["/studio/:path*", "/print/:path*"] };
