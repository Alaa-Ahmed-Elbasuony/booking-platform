import argon2 from "argon2";
import { z } from "zod";
import { db } from "../db.js";
import { HttpError } from "../errors.js";
import { Prisma, type User } from "../generated/prisma/client.js";
import { canSendMail } from "../mail.js";

const password = z.string().min(8).max(128);
const email = z.string().trim().toLowerCase().pipe(z.email().max(254));

export const registerSchema = z.object({
  email,
  password,
  name: z.string().trim().min(2).max(80),
  // ADMIN is deliberately missing: nobody can sign up as an admin.
  role: z.enum(["PLAYER", "OWNER"]).default("PLAYER"),
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1).max(128),
});

export const forgotPasswordSchema = z.object({ email });
const token = z.string().min(1).max(100);
export const verifyEmailSchema = z.object({ token });
export const resetPasswordSchema = z.object({ token, password });

// OWASP's argon2id minimum. The library default uses 64 MB per login, and a
// few at once would fill a small server's memory.
export const hashPassword = (password: string) =>
  argon2.hash(password, { memoryCost: 19456, timeCost: 2, parallelism: 1 });

// Verified when the email is unknown, so both failures take the same time
// and response time does not reveal which emails are registered.
const dummyHash = hashPassword("not-a-real-password");

export async function register(input: z.infer<typeof registerSchema>): Promise<User> {
  const { password, ...data } = input;
  const passwordHash = await hashPassword(password);
  try {
    return await db.user.create({ data: { ...data, passwordHash } });
  } catch (err) {
    // Rely on the unique index. Checking first would leave a race.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new HttpError(409, "EMAIL_TAKEN", "This email is already registered");
    }
    throw err;
  }
}

export async function login(input: z.infer<typeof loginSchema>): Promise<User> {
  const user = await db.user.findUnique({ where: { email: input.email } });
  const valid = await argon2.verify(user?.passwordHash ?? (await dummyHash), input.password);
  if (!user || !valid) {
    throw new HttpError(401, "INVALID_CREDENTIALS", "Wrong email or password");
  }
  return user;
}

/** The only shape of a user that may leave the server. */
export const toPublicUser = ({ id, email, name, role, emailVerifiedAt }: User) => ({
  id,
  email,
  name,
  role,
  // Without email there is no link to open, so do not ask for it.
  needsVerification: canSendMail && !emailVerifiedAt,
});
