import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import { premiseClash } from "./symbolic/converse/reason.js";
import { nextQuestion } from "./symbolic/next_question.js";
import { askField } from "./symbolic/phone_field.js";

test("a different subject or compatible property is not a contradiction", () => {
  for (const claim of ["All tents are green. This canoe is blue.", "All tents are green. This tent is dry.", "All tents are green. This tent is green."]) {
    assert.equal(premiseClash(claim), null);
  }
  assert.ok(premiseClash("All tents are green. This tent is blue."));
});

test("water safety precedes bottle advice and a follow-up is optional", () => {
  const passages = JSON.parse(fs.readFileSync("symbolic_memory/books_index.json")).passages;
  const prompt = "Does clear stream water always mean safe drinking water?";
  const answer = askField(prompt, passages);
  assert.match(answer.text, /harmful germs/);
  assert.doesNotMatch(answer.text, /bottle/i);
  const follow = nextQuestion(prompt, answer.text);
  assert.ok(follow);
  assert.match(askField(follow, passages).text, /bottle/i);
  assert.equal(nextQuestion(prompt, null), null);
});

test("compass follow-up has a local answer", () => {
  const passages = JSON.parse(fs.readFileSync("symbolic_memory/books_index.json")).passages;
  const prompt = "How do I use a compass?";
  const follow = nextQuestion(prompt, askField(prompt, passages).text);
  assert.ok(follow);
  assert.match(askField(follow, passages).text, /magnetic north/i);
});
