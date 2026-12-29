import type { NextAuthConfig } from "next-auth";

/**
 * Edge-safe Auth.js settings shared by the middleware and the server.
 * The token carries only the user id and session version; every staff page
 * re-reads the user from the database (src/lib/session.ts), so role changes
 * and deactivations take effect immediately.
 */
export const authConfig = {
  pages: { signIn: "/staff" },
  session: { strategy: "jwt", maxAge: 60 * 60 * 12 },
  providers: [],
  callbacks: {
    authorized({ auth, request }) {
      if (/^\/(studio|print)(\/|$)/.test(request.nextUrl.pathname)) return !!auth?.user;
      return true;
    },
    jwt({ token, user }) {
      if (user) {
        token.uid = user.id;
        token.sv = user.sessionVersion;
      }
      return token;
    },
    session({ session, token }) {
      session.user.id = token.uid as string;
      session.user.sessionVersion = token.sv as number;
      return session;
    },
  },
} satisfies NextAuthConfig;
