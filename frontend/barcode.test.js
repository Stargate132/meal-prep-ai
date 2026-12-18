import test from "node:test";
import assert from "node:assert/strict";
import { validCode, productDraft } from "./src/barcode.js";
import { scanLine } from "./src/readPhoto.js";

test("Lecture locale de bandes EAN-13, UPC-A et EAN-8", () => {
  const black = "0001101 0011001 0010011 0111101 0100011 0110001 0101111 0111011 0110111 0001011".split(" ");
  const invert = bits => bits.replace(/[01]/g, bit => bit === "0" ? "1" : "0");
  for (const [code, parity] of [["3017620422003","LLGGGL"], ["0036000291452","LLLLLL"], ["96385074","LLLL"]]) {
    const digits = code.slice(-2 * parity.length);
    let bits = "0000000000101";
    for (const [i, digit] of [...digits].entries()) {
      if (i === parity.length) bits += "01010";
      const value = black[digit];
      bits += parity[i] === "L" ? value : parity[i] === "G" ? invert([...value].reverse().join("")) : invert(value);
    }
    const line = [...bits + "1010000000000"].flatMap(bit => Array(4).fill(bit === "1" ? 25 : 230));
    assert.equal(scanLine(line, 125), code);
  }
});

test("Contrôle des chiffres UPC et EAN, y compris les zéros initiaux", () => {
  for (const code of ["3017620422003", "036000291452", "96385074"]) assert.ok(validCode(code));
  for (const code of ["3017620422004", "00000000", "abc", "123"]) assert.ok(!validCode(code));
});

test("Nom français et format de l’emballage sans supposer le poids d’un lot", () => {
  assert.deepEqual(productDraft({ product_name_fr: "Lait", product_name: "Milk", quantity: "1,5 L" }),
    { name: "Lait", amount: 1500, unit: "ml" });
  assert.equal(productDraft({ quantity: "0.5 kg" }).amount, 500);
  assert.equal(productDraft({ quantity: "400 g e" }).amount, 400);
  assert.equal(productDraft({ quantity: "6 x 100 g" }).amount, "");
});
