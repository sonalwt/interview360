import type { AppConfig } from '@interview360/config';
import type { PrismaClient } from '@interview360/db';
import { Logger } from '@nestjs/common';
import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import type { RateLimiter } from './common/rate-limiter.js';
import type { Mail, SendMail } from './mailer.js';

export const CLIENT_IP_HEADER = 'x-i360-client-ip';
const logger = new Logger('Auth');

export function createAuth(config: AppConfig, db: PrismaClient, limiter: RateLimiter, sendMail: SendMail) {
  const app = config.APP_NAME;
  // Not awaited: response time must not reveal whether an address has an account.
  const send = (mail: Mail) => {
    sendMail(mail).catch((error: unknown) =>
      logger.error(`Email "${mail.subject}" failed: ${error instanceof Error ? error.message : 'unknown error'}`),
    );
  };
  const strict = { window: 60, max: 5 };

  return betterAuth({
    appName: app,
    baseURL: config.API_URL,
    basePath: '/api/auth',
    secret: config.AUTH_SECRET,
    trustedOrigins: [config.WEB_URL],
    telemetry: { enabled: false },
    database: prismaAdapter(db, { provider: 'postgresql' }),
    user: {
      additionalFields: { role: { type: 'string', input: false, defaultValue: 'CANDIDATE' } },
    },
    session: { modelName: 'authSession', expiresIn: 60 * 60 * 24 * 14, updateAge: 60 * 60 * 24 },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: 10,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: 60 * 30,
      sendResetPassword: async ({ user, url }) =>
        send({
          to: user.email,
          subject: `Reset your ${app} password`,
          text: `Use this link within 30 minutes to choose a new password:\n\n${url}\n\nIf you did not ask for this, you can ignore this email.`,
        }),
      onExistingUserSignUp: async ({ user }) =>
        send({
          to: user.email,
          subject: `You already have an ${app} account`,
          text: `Someone tried to register with this address. If it was you, sign in at ${config.WEB_URL}/login or reset your password there.`,
        }),
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      expiresIn: 60 * 60 * 24,
      sendVerificationEmail: async ({ user, url }) =>
        send({
          to: user.email,
          subject: `Verify your email for ${app}`,
          text: `Confirm your email address to start practising:\n\n${url}\n\nThis link expires in 24 hours.`,
        }),
    },
    socialProviders:
      config.GOOGLE_CLIENT_ID && config.GOOGLE_CLIENT_SECRET
        ? { google: { clientId: config.GOOGLE_CLIENT_ID, clientSecret: config.GOOGLE_CLIENT_SECRET } }
        : {},
    account: { encryptOAuthTokens: true },
    rateLimit: {
      enabled: true,
      window: 60,
      max: 60,
      customStorage: { consume: (key, rule) => limiter.consume(`auth:${key}`, rule) },
      customRules: {
        '/sign-in/email': strict,
        '/sign-up/email': strict,
        '/request-password-reset': strict,
        '/reset-password': strict,
        '/send-verification-email': strict,
      },
    },
    advanced: {
      cookiePrefix: 'i360',
      useSecureCookies: config.NODE_ENV === 'production',
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
    },
  });
}
export type Auth = ReturnType<typeof createAuth>;
