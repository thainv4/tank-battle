import { expect, it } from "vitest";
import { readConfig } from "./config.ts";

const env = {
  DATABASE_URL: "postgresql://localhost/tank",
  JWT_SECRET: "j".repeat(32),
  SERVICE_TOKEN: "s".repeat(32),
};

it("reads the environment", () => {
  expect(readConfig(env)).toMatchObject({ port: 3000, googleClientId: "", corsOrigins: [] });
  expect(readConfig({ ...env, CORS_ORIGINS: "http://a,http://b" }).corsOrigins).toHaveLength(2);
});

it("refuses missing and weak secrets", () => {
  expect(() => readConfig({ ...env, DATABASE_URL: "" })).toThrow("DATABASE_URL");
  expect(() => readConfig({ ...env, JWT_SECRET: "short" })).toThrow("JWT_SECRET");
  expect(() => readConfig({ ...env, SERVICE_TOKEN: undefined })).toThrow("SERVICE_TOKEN");
});
