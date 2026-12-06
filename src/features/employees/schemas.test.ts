import { describe, expect, it } from "vitest";
import {
  CreateEmployeeSchema,
  ResetPasswordSchema,
  SetRoleSchema,
} from "./schemas";

const VALID_UUID = "00000000-0000-4000-8000-000000000001";

describe("CreateEmployeeSchema", () => {
  const baseEmployee = {
    full_name: "Anitha Nair",
    job_title: "Production Supervisor",
    phone: "9876543210",
    email: "anitha@kairalifoods.com",
    password: "StrongPassword123",
    role: "accountant" as const,
  };

  it("accepts a valid employee creation payload and trims text fields", () => {
    const parsed = CreateEmployeeSchema.safeParse({
      ...baseEmployee,
      full_name: "  Anitha Nair  ",
      job_title: "  Production Supervisor  ",
      phone: "  9876543210  ",
      email: "  anitha@kairalifoods.com  ",
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toEqual({
        full_name: "Anitha Nair",
        job_title: "Production Supervisor",
        phone: "9876543210",
        email: "anitha@kairalifoods.com",
        password: "StrongPassword123",
        role: "accountant",
      });
    }
  });

  it("accepts optional or null job_title and phone", () => {
    const parsed = CreateEmployeeSchema.safeParse({
      full_name: "Raju",
      job_title: null,
      phone: undefined,
      email: "raju@kairalifoods.com",
      password: "ValidPass10!",
      role: "sales",
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.job_title).toBe("");
      expect(parsed.data.phone).toBe("");
    }
  });

  it("rejects empty full_name, invalid email, short password, and invalid role", () => {
    expect(
      CreateEmployeeSchema.safeParse({ ...baseEmployee, full_name: "   " })
        .success,
    ).toBe(false);
    expect(
      CreateEmployeeSchema.safeParse({ ...baseEmployee, email: "not-an-email" })
        .success,
    ).toBe(false);
    expect(
      CreateEmployeeSchema.safeParse({ ...baseEmployee, password: "short" })
        .success,
    ).toBe(false);
    expect(
      CreateEmployeeSchema.safeParse({ ...baseEmployee, password: "9_chars!!" })
        .success,
    ).toBe(false);
    expect(
      CreateEmployeeSchema.safeParse({ ...baseEmployee, role: "admin" })
        .success,
    ).toBe(false);
  });
});

describe("SetRoleSchema", () => {
  it("accepts valid user_id and role", () => {
    for (const role of ["owner", "accountant", "sales"] as const) {
      expect(
        SetRoleSchema.safeParse({ user_id: VALID_UUID, role }).success,
      ).toBe(true);
    }
  });

  it("rejects invalid UUID or unknown role", () => {
    expect(
      SetRoleSchema.safeParse({ user_id: "not-a-uuid", role: "owner" }).success,
    ).toBe(false);
    expect(
      SetRoleSchema.safeParse({ user_id: VALID_UUID, role: "driver" }).success,
    ).toBe(false);
  });
});

describe("ResetPasswordSchema", () => {
  it("requires valid UUID and new_password of at least 10 characters", () => {
    expect(
      ResetPasswordSchema.safeParse({
        user_id: VALID_UUID,
        new_password: "1234567890",
      }).success,
    ).toBe(true);

    expect(
      ResetPasswordSchema.safeParse({
        user_id: VALID_UUID,
        new_password: "123456789",
      }).success,
    ).toBe(false);

    expect(
      ResetPasswordSchema.safeParse({
        user_id: "bad-id",
        new_password: "ValidPassword10",
      }).success,
    ).toBe(false);
  });
});
