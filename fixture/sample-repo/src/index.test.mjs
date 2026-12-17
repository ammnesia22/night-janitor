import { test } from "node:test";
import assert from "node:assert/strict";
import { greet } from "./index.mjs";
test("greet", () => assert.match(greet("night"), /hello night/));
