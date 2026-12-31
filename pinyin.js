// Place a numbered tone on a/e, then ou, otherwise the last vowel.
const marks = ["", "\u0304", "\u0301", "\u030c", "\u0300", ""];
export function accented(text) {
  return text
    .toLowerCase()
    .normalize("NFC")
    .replace(/u:|v/g, "ü")
    .replace(/([a-zü]+)([0-5])/g, (match, syllable, tone) => {
      const vowels = syllable.match(/[aeiouü]/g);
      if (!vowels) return match;
      const i = syllable.search(/[ae]|ou/);
      const at = i < 0 ? syllable.lastIndexOf(vowels.at(-1)) : i;
      return (
        syllable.slice(0, at + 1) +
        marks[tone] +
        syllable.slice(at + 1)
      ).normalize("NFC");
    });
}
function compact(s) {
  return accented(s).replace(/[\s'’\-]/g, "");
}
function plain(s) {
  return s
    .normalize("NFD")
    .replace(/[\u0304\u0301\u030c\u0300]/g, "")
    .normalize("NFC");
}
export function matchesPinyin(input, expected, strict = false) {
  const answer = compact(input),
    target = compact(expected);
  if (!strict && !/\d/.test(input) && answer === plain(answer))
    return answer === plain(target);
  return answer === target;
}
