const tenAdvance = { " ": 4, I: 3, 1: 5, "!": 2, ".": 2, ",": 2, ":": 2, ";": 2, "'": 2, "|": 2, "(": 4, ")": 4, "[": 4, "]": 4 };
const regularAdvance = { " ": 4, i: 2, l: 3, t: 4, I: 4, "!": 2, ".": 2, ",": 2, ":": 2, ";": 2, "'": 2, "|": 2, f: 5, k: 5, "[": 4, "]": 4, "(": 5, ")": 5, "<": 5, ">": 5, "*": 5, '"': 4, "`": 3 };
const scale = 0.75;

export const plain = (s) => String(s ?? "").replace(/§./g, "");

export function upper(text) {
	let out = "";
	const t = String(text ?? "");
	for (let i = 0; i < t.length; i++) {
		if (t[i] === "§" && i + 1 < t.length) {
			out += t[i] + t[i + 1];
			i++;
		} else out += t[i].toUpperCase();
	}
	return out;
}

export function widthOf(s, font = "ten") {
	const chars = [...(font === "ten" ? upper(plain(s)) : plain(s))];
	const table = font === "ten" ? tenAdvance : regularAdvance;
	return chars.reduce((w, c) => w + (table[c] ?? 6), 0) * scale;
}

export function fit(s, px, font = "ten") {
	const t = plain(s);
	if (widthOf(t, font) <= px) return t;
	let out = t;
	while (out.length > 1 && widthOf(out + "...", font) > px) out = out.slice(0, -1);
	return out.trimEnd() + "...";
}

export function clip(s, n) {
	const t = plain(s);
	return t.length > n ? t.slice(0, n - 3).trimEnd() + "..." : t;
}

export function byteLength(text) {
	let bytes = 0;
	for (const char of String(text)) {
		const code = char.codePointAt(0);
		bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
	}
	return bytes;
}

export function padBytes(text, width) {
	let out = "";
	let bytes = 0;
	for (const char of String(text ?? "").replaceAll("~", "")) {
		const size = byteLength(char);
		if (bytes + size > width) break;
		out += char;
		bytes += size;
	}
	return out + "~".repeat(width - bytes);
}
