export function validPhrase(value) {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    /^[^\p{Cc}\p{Cs}\p{Zl}\p{Zp}]{12,128}$/u.test(value) &&
    new TextEncoder().encode(value).length < 512
  );
}

// Two independent five-bit choices per word, all generated in the browser.
const starts =
  "Mond Wald See Gold Stern Berg Wind Eis Regen Licht Moos Stein Sand Schnee Nacht Wolken Nebel Feuer Wasser Rosen Sommer Winter Herbst Morgen Abend Silber Sonnen Fluss Nord Süd West Ost".split(
    " ",
  );
const ends =
  "fuchs bär vogel baum blume wolke stern licht traum stein weg tal berg hafen brücke turm garten schloss insel bach welle meer rose ufer krone tor wald katze haus burg schiff falke".split(
    " ",
  );
export function generatePhrase() {
  const random = crypto.getRandomValues(new Uint16Array(7));
  return Array.from(random, (n) => starts[n & 31] + ends[(n >> 5) & 31]).join(
    " ",
  );
}
