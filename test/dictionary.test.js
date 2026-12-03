"use strict";
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const dictionary = require("../public/dictionary");
const words = [
  { italian: "zucchero", translation: "Àba", author: "Uno" },
  { italian: "acqua", translation: "Zòru", author: "Due" },
  { italian: "caffè", translation: "Mìra", author: "Tre" },
];
test("dizionario bidirezionale, intestazioni e righe coerenti senza mutare lo stato", () => {
  const snapshot = JSON.stringify(words);
  assert.deepEqual(
    dictionary.select(words, "italian").map((d) => d.italian),
    ["acqua", "caffè", "zucchero"],
  );
  assert.deepEqual(
    dictionary.select(words, "language").map((d) => d.translation),
    ["Àba", "Mìra", "Zòru"],
  );
  assert.deepEqual(dictionary.columns("Zarak", "language"), [
    "Zarak",
    "Italiano",
  ]);
  assert.deepEqual(dictionary.cells(words[0], "language"), ["Àba", "zucchero"]);
  assert.equal(JSON.stringify(words), snapshot);
});
test("ricerca parziale in entrambe le lingue, accenti e maiuscole ignorati in entrambe le modalità", () => {
  for (const order of ["italian", "language"]) {
    for (const q of ["CAFFE", "affè", "MiR", "mìra"])
      assert.deepEqual(dictionary.select(words, order, q), [words[2]]);
    assert.deepEqual(dictionary.select(words, order, " ABA "), [words[0]]);
    assert.equal(dictionary.select(words, order, "inesistente").length, 0);
    assert.equal(dictionary.select(words, order, "").length, 3);
  }
});
test("nuovi vocaboli nella posizione corretta e consultazioni indipendenti", () => {
  const updated = [
    ...words,
    { italian: "bocca", translation: "Beta", author: "Quattro" },
  ];
  const first = dictionary.select(updated, "language"),
    second = dictionary.select(updated, "italian");
  assert.deepEqual(
    first.map((d) => d.translation),
    ["Àba", "Beta", "Mìra", "Zòru"],
  );
  assert.deepEqual(
    second.map((d) => d.italian),
    ["acqua", "bocca", "caffè", "zucchero"],
  );
  assert.deepEqual(
    first.map((d) => d.translation),
    ["Àba", "Beta", "Mìra", "Zòru"],
  );
  for (const bad of ["bad", [], {}, null])
    assert.equal(dictionary.validOrder(bad), false);
});
