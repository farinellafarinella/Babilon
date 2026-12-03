/* The same lobby-code contract is enforced in the browser and on the server. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.BabilonLobbyCode = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  const error =
    "Il codice lobby deve contenere da 3 a 20 lettere (A–Z) o numeri, senza spazi o caratteri speciali.";
  const uppercase = (value) => value.replace(/[a-z]/g, (c) => c.toUpperCase());
  function normalize(value) {
    if (
      typeof value !== "string" ||
      value.length < 3 ||
      value.length > 20 ||
      /[^A-Za-z0-9]/.test(value)
    )
      throw Error(error);
    return uppercase(value);
  }
  return { normalize, uppercase };
});
