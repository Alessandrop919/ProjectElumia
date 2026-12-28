import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluateSubagentCall } from "./hook-pre-invoke-subagent.mjs";

const makePayload = (args, modelName = "Gemini Neon (Medium)") => ({
  conversationId: "test-conv",
  modelName,
  toolCall: {
    name: "invoke_subagent",
    args,
  },
});

test("denies missing or blank Model in enforce mode", () => {
  for (const Model of [undefined, "", "   "]) {
    const res = evaluateSubagentCall(makePayload({ TypeName: "self", Role: "Area Implementer", Model }), true);
    assert.equal(res.decision, "deny");
    assert.match(res.reason, /explicit Model parameter is required/i);
  }
});

test("denies Carbon models for implementers, reviewers, and EGM personas in enforce mode", () => {
  const cases = [
    { TypeName: "self", Role: "Area Implementer", Model: "Gemini Carbon (Medium)" },
    { TypeName: "self", Role: "Area Implementer", Model: "Gemini Carbon (High)" },
    { TypeName: "self", Role: "Independent Reviewer", Model: "Gemini Carbon (Medium)" },
    { TypeName: "self", Role: "Independent Reviewer", Model: "Orchestrator (Carbon)" },
    { TypeName: "egm-design", Role: "Design Critic", Model: "Gemini Carbon (Medium)" },
  ];
  for (const args of cases) {
    const res = evaluateSubagentCall(makePayload(args), true);
    assert.equal(res.decision, "deny", `${args.Role}/${args.Model}`);
    assert.match(res.reason, /Carbon models are prohibited for subagents/i);
  }
});

test("denies inherit for any subagent when parent session runs on Carbon", () => {
  for (const Role of ["Area Implementer", "Independent Reviewer"]) {
    const res = evaluateSubagentCall(
      makePayload({ TypeName: "self", Role, Model: "inherit" }, "Gemini Carbon (Medium)"),
      true,
    );
    assert.equal(res.decision, "deny", Role);
    assert.match(res.reason, /Carbon models are prohibited for subagents/i);
  }
});

test("allows Neon, flash, flash_lite, and inherit (from Neon parent) for implementers and reviewers", () => {
  for (const Role of ["Area Implementer", "Independent Reviewer"]) {
    for (const Model of ["Gemini Neon (High)", "Gemini Neon (Medium)", "flash", "flash_lite", "inherit"]) {
      const res = evaluateSubagentCall(
        makePayload({ TypeName: "self", Role, Model }, "Gemini Neon (Medium)"),
        true,
      );
      assert.equal(res.decision, "allow", `${Role}/${Model}`);
    }
  }
});

test("warning mode allows with warning reason instead of denying", () => {
  const res = evaluateSubagentCall(
    makePayload({ TypeName: "self", Role: "Area Implementer", Model: "Gemini Carbon (Medium)" }),
    false,
  );
  assert.equal(res.decision, "allow");
  assert.match(res.reason, /cap subagents at Gemini Neon/i);
});
