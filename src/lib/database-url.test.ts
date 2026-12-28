import assert from "node:assert/strict";
import test from "node:test";
import { databaseUrl } from "./database-url.mjs";

test("pg verification aliases retain full verification and connection options", () => {
  for (const mode of ["require", "prefer", "verify-ca"]) {
    const base = "postgresql://user:a%40b@db.example.com/db?channel_binding=require";
    assert.equal(databaseUrl(base + "&sslmode=" + mode), base + "&sslmode=verify-full");
  }
});

test("local, explicit and optional database settings remain intact", () => {
  for (const query of ["", "?sslmode=disable", "?sslmode=verify-full", "?sslmode=require&uselibpqcompat=true"]) {
    const url = "postgresql://localhost/test" + query;
    assert.equal(databaseUrl(url), url);
  }
  assert.equal(databaseUrl(undefined), undefined);
});
