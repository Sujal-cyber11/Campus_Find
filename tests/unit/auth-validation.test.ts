import { describe, expect, it } from "vitest";
import { loginSchema, signupSchema } from "@/lib/auth/validation";

describe("auth validation schemas", () => {
  it("accepts valid signup and login inputs", () => {
    const signup = signupSchema.safeParse({
      displayName: "  Aarav Sharma  ",
      email: "student@example.com",
      password: "a".repeat(10),
    });
    expect(signup.success).toBe(true);
    if (signup.success) {
      expect(signup.data.displayName).toBe("Aarav Sharma");
    }

    const login = loginSchema.safeParse({
      email: "student@example.com",
      password: "b".repeat(72),
    });
    expect(login.success).toBe(true);
  });

  it("enforces password boundary lengths 9, 10, 72, and 73", () => {
    expect(loginSchema.safeParse({ email: "a@b.com", password: "x".repeat(9) }).success).toBe(false);
    expect(loginSchema.safeParse({ email: "a@b.com", password: "x".repeat(10) }).success).toBe(true);
    expect(loginSchema.safeParse({ email: "a@b.com", password: "x".repeat(72) }).success).toBe(true);
    expect(loginSchema.safeParse({ email: "a@b.com", password: "x".repeat(73) }).success).toBe(false);

    expect(
      signupSchema.safeParse({
        displayName: "Student",
        email: "a@b.com",
        password: "x".repeat(9),
      }).success,
    ).toBe(false);
    expect(
      signupSchema.safeParse({
        displayName: "Student",
        email: "a@b.com",
        password: "x".repeat(73),
      }).success,
    ).toBe(false);
  });

  it("rejects invalid emails and invalid display names", () => {
    expect(
      loginSchema.safeParse({ email: "not-an-email", password: "validpassword" }).success,
    ).toBe(false);

    const longEmail = `${"a".repeat(245)}@example.com`;
    expect(longEmail.length).toBeGreaterThan(254);
    expect(loginSchema.safeParse({ email: longEmail, password: "validpassword" }).success).toBe(
      false,
    );

    expect(
      signupSchema.safeParse({
        displayName: "A",
        email: "a@b.com",
        password: "validpassword",
      }).success,
    ).toBe(false);

    expect(
      signupSchema.safeParse({
        displayName: "A".repeat(61),
        email: "a@b.com",
        password: "validpassword",
      }).success,
    ).toBe(false);
  });
});
