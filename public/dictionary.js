/* Shared by the browser and the server: one ordering rule for UI and exports. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.BabilonDictionary = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  const collator = new Intl.Collator("it", {
    sensitivity: "base",
    numeric: true,
  });
  const fold = (value) =>
    String(value)
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLocaleLowerCase("it")
      .trim();
  const validOrder = (order) => order === "italian" || order === "language";
  function select(words, order = "italian", query = "") {
    const field = order === "language" ? "translation" : "italian";
    const other = field === "italian" ? "translation" : "italian";
    const q = fold(query);
    return words
      .filter(
        (d) =>
          !q || [d.italian, d.translation].some((v) => fold(v).includes(q)),
      )
      .sort(
        (a, b) =>
          collator.compare(a[field], b[field]) ||
          collator.compare(a[other], b[other]),
      );
  }
  function columns(languageName, order = "italian") {
    return order === "language"
      ? [languageName, "Italiano"]
      : ["Italiano", languageName];
  }
  function cells(word, order = "italian") {
    return order === "language"
      ? [word.translation, word.italian]
      : [word.italian, word.translation];
  }
  return { fold, validOrder, select, columns, cells };
});
