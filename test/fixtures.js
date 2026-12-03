"use strict";
const examples = {
  A: "acqua",
  B: "bocca",
  C: "casa",
  D: "dente",
  E: "erba",
  F: "fuoco",
  G: "gatto",
  H: "hotel",
  I: "isola",
  L: "luce",
  M: "mano",
  N: "notte",
  O: "oggetto",
  P: "pane",
  Q: "quadro",
  R: "ramo",
  S: "sole",
  T: "terra",
  U: "uovo",
  V: "vento",
  Z: "zaino",
};
function italianFor(card) {
  if (card.italian) return card.italian;
  const word = examples[card.letter];
  if (!word) throw Error(`Iniziale di test non prevista: ${card.letter}`);
  return word;
}
module.exports = { italianFor, examples };
