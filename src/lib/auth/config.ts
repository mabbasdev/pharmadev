import "server-only";
import { betterAuth } from "better-auth";
import { localDatabaseUrl,localPostgresEnabled } from "@/lib/db/local-postgres";
import { Pool } from "pg";
import nodemailer from "nodemailer";
import { alertMailSettings } from "@/lib/inventory/alert-mail";

export function adminEmail() {
  return process.env.PHARMADEV_ADMIN_EMAIL?.trim().toLowerCase() ?? "";
}

export function authOrigin() {
  const url = process.env.BETTER_AUTH_URL;
  if (!url) throw new Error("BETTER_AUTH_URL is required.");
  return new URL(url).origin;
}

let instance: ReturnType<typeof createAuth> | undefined;

function createAuth() {
  const secret = process.env.BETTER_AUTH_SECRET;
  const connectionString = localPostgresEnabled()?localDatabaseUrl():process.env.DATABASE_URL;
  if (!secret || secret.length < 32 || !connectionString) {
    throw new Error("Configure BETTER_AUTH_SECRET and DATABASE_URL.");
  }
  const database = new Pool({ connectionString, max: 3, connectionTimeoutMillis: 5000, idleTimeoutMillis: 10000 });
  database.on("error", () => console.error("An idle authentication database connection closed unexpectedly."));
  return betterAuth({
    baseURL: authOrigin(),
    secret,
    database,
    user: { modelName: "pharmadev_auth_user" },
    session: { modelName: "pharmadev_auth_session", expiresIn: 8 * 60 * 60, cookieCache: { enabled: false } },
    account: { modelName: "pharmadev_auth_account" },
    verification: { modelName: "pharmadev_auth_verification" },
    rateLimit: {
      enabled: true,
      storage: "database",
      modelName: "pharmadev_auth_rate_limit",
      customRules: {
        "/request-password-reset": { window: 300, max: 3 },
        "/reset-password": { window: 300, max: 5 },
      },
    },
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: 12,
      resetPasswordTokenExpiresIn: 20 * 60,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, token }) => {
        if (user.email !== adminEmail()) return;
        const settings = alertMailSettings();
        if (!settings?.sender) throw new Error("Configure the admin recovery mail sender.");
        const url = new URL("/superAdmin", authOrigin());
        url.searchParams.set("reset", token);
        await nodemailer.createTransport(settings.options).sendMail({
          from: settings.sender,
          to: user.email,
          subject: "Reset your PharmaDev administrator password",
          text: `Open your private admin activation link first, then open this password reset link in the same browser:\n\n${url}\n\nThis link expires in 20 minutes. If you did not request it, you can ignore this email.`,
        });
      },
    },
  });
}

export function getAuth() {
  return instance ??= createAuth();
}
