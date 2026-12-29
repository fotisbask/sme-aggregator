import { type Static, Type } from "typebox";

const Email = Type.String({ format: "email", maxLength: 254 });
const NewPassword = Type.String({ minLength: 12, maxLength: 128 });
const AnyPassword = Type.String({ minLength: 1, maxLength: 128 });

export const Registration = Type.Object({ email: Email, password: NewPassword });
export const Credentials = Type.Object({ email: Email, password: AnyPassword });
export const PasswordChange = Type.Object({ currentPassword: AnyPassword, newPassword: NewPassword });
export const PasswordConfirmation = Type.Object({ password: AnyPassword });

export const UserRole = Type.Union([Type.Literal("user"), Type.Literal("admin")]);
export const User = Type.Object({ id: Type.String(), email: Type.String(), role: UserRole });
export const CurrentUser = Type.Object({ user: Type.Union([User, Type.Null()]) });

export type User = Static<typeof User>;
