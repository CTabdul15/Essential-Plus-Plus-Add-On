import { CommandPermissionLevel, GameMode, MolangVariableMap, system } from "@minecraft/server";
import { hasAccess, showInput, showTabbed } from "../ui/essential_ui.js";
import { fit, plain } from "../ui/text.js";
import { bookId, EnchantmentSystem, itemGroups, rarities } from "./class.js";
import { effectIds } from "./helpers.js";
import { templates } from "./templates.js";

export const enchantSettings = { anvilCost: 2, maxPerItem: 3, grindstoneXp: true };

const seedKey = "es:enchantSeed";
const tableCosts = (power) => [Math.max(1, Math.round(power / 2)) + 1, Math.round(5 + power * 0.65), Math.max(8, power * 2)];

const fail = (player, message) => {
	CTsAPI.utils.actionBar(player, message);
	CTsAPI.utils.playSound(player, "note.bass", { pitch: 0.8 });
};

const isCreative = (player) => player.getGameMode() === GameMode.Creative;

const bookIcon = "textures/items/book_enchanted";
const groupIcons = {
	helmet: "textures/items/diamond_helmet",
	chestplate: "textures/items/diamond_chestplate",
	leggings: "textures/items/diamond_leggings",
	boots: "textures/items/diamond_boots",
	elytra: "textures/items/elytra",
	sword: "textures/items/diamond_sword",
	axe: "textures/items/diamond_axe",
	pickaxe: "textures/items/diamond_pickaxe",
	shovel: "textures/items/diamond_shovel",
	hoe: "textures/items/diamond_hoe",
	spear: "textures/items/spear/iron_spear",
	mace: "textures/items/mace",
	trident: "textures/items/trident",
	bow: "textures/items/bow_standby",
	crossbow: "textures/items/crossbow_standby",
	shield: "textures/ui/es_shield_icon",
	shears: "textures/items/shears",
	fishing_rod: "textures/items/fishing_rod_uncast",
	any: bookIcon,
};
const iconOf = (id) => groupIcons[EnchantmentSystem.get(id)?.applicable?.[0]] ?? bookIcon;
const accentOf = (id) => {
	const definition = EnchantmentSystem.get(id);
	return definition?.enabled === false ? 7 : Math.min(4, (definition?.rarity ?? 0) + 1);
};
const colorOf = (text) => String(text).match(/^(§.)+/)?.[0] ?? "";
const nameText = (text) => colorOf(text) + fit(plain(text), 150);
const itemName = (item) => (item?.nameTag ? plain(item.nameTag) : CTsAPI.utils.formatIdToText(item?.typeId ?? ""));
const runesOf = (id) => [...String(id)].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 6;
const enchantCard = (id, level, card = {}) => ({
	icon: card.icon ?? bookIcon,
	accent: card.accent ?? accentOf(id),
	icons: card.icons ?? 0,
	runes: card.runes ?? runesOf(id),
	name: nameText(card.name ?? EnchantmentSystem.label(id, level)),
	sub: ((text) => `${colorOf(text) || "§7"}${plain(text)}`)(card.sub ?? EnchantmentSystem.get(id)?.description ?? ""),
	top: card.top ?? "",
	bottom: card.bottom ?? "",
});

function random(seed) {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function seedOf(player) {
	let seed = player.getDynamicProperty(seedKey);
	if (typeof seed !== "number") {
		seed = Math.floor(Math.random() * 2147483647);
		player.setDynamicProperty(seedKey, seed);
	}
	return seed;
}

function bookshelfPower(block) {
	let power = 0;
	for (let dx = -2; dx <= 2; dx++) {
		for (let dz = -2; dz <= 2; dz++) {
			if (Math.max(Math.abs(dx), Math.abs(dz)) !== 2) continue;
			for (let dy = 0; dy <= 1; dy++) {
				try {
					if (block.offset({ x: dx, y: dy, z: dz })?.typeId === "minecraft:bookshelf") power++;
				} catch (e) {}
			}
		}
	}
	return Math.min(15, power);
}

function tableOffers(player, power) {
	const ids = EnchantmentSystem.ids().filter((id) => EnchantmentSystem.active(id));
	if (!ids.length) return [];
	const next = random(seedOf(player) + power * 7919);
	const costs = tableCosts(power);
	return costs.map((levels, slot) => {
		const weights = ids.map((id) => rarities[EnchantmentSystem.get(id).rarity]?.weight ?? 1);
		let roll = next() * weights.reduce((a, b) => a + b, 0);
		let index = 0;
		while (roll >= weights[index] && index < ids.length - 1) roll -= weights[index++];
		const definition = EnchantmentSystem.get(ids[index]);
		const level = Math.max(1, Math.min(definition.maxLevel, Math.round(definition.maxLevel * 0.34 * (slot + 1) * (0.5 + power / 30))));
		return { id: ids[index], level, levels, lapis: slot + 1 };
	});
}

function countItem(container, typeId) {
	let count = 0;
	for (let slot = 0; slot < container.size; slot++) {
		const item = container.getItem(slot);
		if (item?.typeId === typeId) count += item.amount;
	}
	return count;
}

function takeItem(container, typeId, amount) {
	for (let slot = 0; slot < container.size && amount > 0; slot++) {
		const item = container.getItem(slot);
		if (item?.typeId !== typeId) continue;
		const taken = Math.min(amount, item.amount);
		amount -= taken;
		if (taken === item.amount) container.setItem(slot, undefined);
		else {
			item.amount -= taken;
			container.setItem(slot, item);
		}
	}
}

function sparkle(block) {
	try {
		const { x, y, z } = block.location;
		const center = { x: x + 0.5, y: y + 1, z: z + 0.5 };
		for (let i = 0; i < 16; i++) {
			const angle = Math.random() * Math.PI * 2;
			const distance = 1.2 + Math.random() * 0.9;
			const variables = new MolangVariableMap();
			variables.setVector3("variable.direction", { x: Math.cos(angle) * distance, y: 0.4 + Math.random() * 1.2, z: Math.sin(angle) * distance });
			block.dimension.spawnParticle("minecraft:enchanting_table_particle", center, variables);
		}
	} catch (e) {}
}

export async function openTable(player, block) {
	const container = player.getComponent("inventory")?.container;
	if (!container) return;
	const power = bookshelfPower(block);
	const offers = tableOffers(player, power);
	if (!offers.length) return fail(player, "§7There are no custom enchantments turned on.");
	const lapis = countItem(container, "minecraft:lapis_lazuli");
	const creative = isCreative(player);
	const rows = [
		{ cols: [`§7Bookshelves  §f${power}§7/15`, "", `§a${player.level} §7lvl`, `§9${lapis} §7lapis`] },
		{ line: "§7Pick an offer. The book in your hand becomes a custom enchanted book." },
		{ header: "Offers" },
		...offers.map((offer, slot) => {
			const affordable = creative || (player.level >= offer.levels && lapis >= offer.lapis);
			return {
				card: enchantCard(offer.id, offer.level, {
					accent: affordable ? accentOf(offer.id) : 7,
					icons: 1,
					top: `${player.level >= offer.levels || creative ? "§a" : "§c"}${offer.levels}`,
					bottom: `${lapis >= offer.lapis || creative ? "§9" : "§c"}${offer.lapis}`,
				}),
				id: String(slot),
			};
		}),
	];
	sparkle(block);
	const result = await showTabbed(player, { cards: true, title: "Enchanting", tabs: [], tab: -1, left: "Arcane Enchanting Table", right: `§a${player.level} lvl`, rows });
	if (result?.type !== "row" || !player.isValid) return;
	const offer = offers[Number(result.id)];
	const held = container.getItem(player.selectedSlotIndex);
	if (held?.typeId !== "minecraft:book") return fail(player, "§7Hold a book to enchant it.");
	if (!isCreative(player)) {
		if (player.level < offer.levels) return fail(player, `§cYou need ${offer.levels} levels.`);
		if (countItem(container, "minecraft:lapis_lazuli") < offer.lapis) return fail(player, `§cYou need ${offer.lapis} lapis lazuli.`);
		player.addLevels(-offer.levels);
		takeItem(container, "minecraft:lapis_lazuli", offer.lapis);
		if (held.amount > 1) {
			held.amount -= 1;
			container.setItem(player.selectedSlotIndex, held);
		} else container.setItem(player.selectedSlotIndex, undefined);
	}
	CTsAPI.utils.addItem(player, EnchantmentSystem.createBook(offer.id, offer.level));
	player.setDynamicProperty(seedKey, Math.floor(Math.random() * 2147483647));
	CTsAPI.utils.playSound(player, "block.enchanting_table.use", { volume: 0.8 });
	sparkle(block);
	CTsAPI.utils.actionBar(player, `§7You got §f${EnchantmentSystem.label(offer.id, offer.level)}§7.`);
}

function booksIn(container) {
	const books = [];
	for (let slot = 0; slot < container.size; slot++) {
		const book = EnchantmentSystem.readBook(container.getItem(slot));
		if (book) books.push({ slot, ...book });
	}
	return books;
}

export async function openAnvil(player) {
	const container = player.getComponent("inventory")?.container;
	if (!container) return;
	const handSlot = player.selectedSlotIndex;
	const held = container.getItem(handSlot);
	const heldBook = EnchantmentSystem.readBook(held);
	const books = booksIn(container).filter((book) => book.slot !== handSlot);
	const rows = [];
	const actions = {};
	if (heldBook) {
		const definition = EnchantmentSystem.get(heldBook.id);
		rows.push({ line: "§7Two books with the same enchantment and level make one book of the next level." });
		rows.push({ header: "Combine" });
		const same = books.filter((book) => book.id === heldBook.id && book.level === heldBook.level);
		if (heldBook.level < definition.maxLevel && same.length) {
			const cost = enchantSettings.anvilCost * (heldBook.level + 1);
			rows.push({ card: enchantCard(heldBook.id, heldBook.level + 1, { icons: 2, top: `${isCreative(player) || player.level >= cost ? "§a" : "§c"}${cost}`, bottom: "§7combine" }), id: "combine" });
			actions.combine = { type: "combine", other: same[0], cost };
		} else rows.push({ line: heldBook.level >= definition.maxLevel ? "§8This book is already at the max level." : "§8You need a second book with the same enchantment and level." });
	} else {
		if (!EnchantmentSystem.canHold(held)) return fail(player, "§7Hold a tool, weapon, armor piece or custom book.");
		const enchants = new EnchantmentSystem(held);
		const current = [...enchants.getEnchantments()];
		rows.push({ cols: [`§7Enchantments  §f${current.length}§7/${enchantSettings.maxPerItem}`, "", "", `§a${player.level} §7lvl`] });
		for (const [id, level] of current) rows.push({ cols: [`  ${EnchantmentSystem.label(id, level)}`, "", "", ""] });
		rows.push({ header: "Books in your inventory" });
		const seen = new Set();
		const fitting = books.filter((book) => EnchantmentSystem.fits(book.id, held) && !seen.has(`${book.id}:${book.level}`) && seen.add(`${book.id}:${book.level}`));
		if (!fitting.length) return fail(player, "§8No custom book in your inventory fits this item.");
		for (const book of fitting) {
			const now = enchants.getLevel(book.id);
			const level = Math.min(EnchantmentSystem.get(book.id).maxLevel, now === book.level ? now + 1 : Math.max(now, book.level));
			const cost = enchantSettings.anvilCost * level + current.length;
			const id = `book:${book.slot}`;
			const conflict = enchants.findConflict(book.id);
			const full = !now && current.length >= enchantSettings.maxPerItem;
			const blocked = conflict || full || level === now;
			const sub = conflict ? `§cCan't be combined with ${EnchantmentSystem.get(conflict)?.name ?? conflict}` : full ? "§cThis item has no free enchantment slot" : now ? `§7${EnchantmentSystem.get(book.id).name} ${EnchantmentSystem.toRoman(now)} » ${EnchantmentSystem.toRoman(level)}` : undefined;
			rows.push({
				card: enchantCard(book.id, book.level, {
					accent: blocked ? 6 : accentOf(book.id),
					sub,
					icons: level === now ? 0 : 2,
					top: level === now ? "§8MAX" : `${isCreative(player) || player.level >= cost ? "§a" : "§c"}${cost}`,
					bottom: blocked ? "§cblocked" : now ? "§7upgrade" : "§7apply",
				}),
				id,
			});
			actions[id] = blocked ? { type: "blocked", message: level === now ? "§7This enchantment is already at that level." : sub } : { type: "apply", book, level, cost };
		}
	}
	const result = await showTabbed(player, { cards: true, title: "Anvil", tabs: [], tab: -1, left: fit(itemName(held), 150), right: `§a${player.level} lvl`, rows });
	if (result?.type !== "row" || !player.isValid) return;
	const action = actions[result.id];
	if (!action) return;
	if (action.type === "blocked") return fail(player, action.message);
	const item = container.getItem(handSlot);
	if (!item || item.typeId !== held.typeId || player.selectedSlotIndex !== handSlot) return;
	if (!isCreative(player) && player.level < action.cost) return fail(player, `§cYou need ${action.cost} levels.`);
	if (action.type === "combine") {
		const other = EnchantmentSystem.readBook(container.getItem(action.other.slot));
		if (!other || other.id !== heldBook.id || other.level !== heldBook.level) return;
		container.setItem(action.other.slot, undefined);
		container.setItem(handSlot, EnchantmentSystem.createBook(heldBook.id, heldBook.level + 1));
	} else {
		const book = EnchantmentSystem.readBook(container.getItem(action.book.slot));
		if (!book || book.id !== action.book.id) return;
		const target = new EnchantmentSystem(item);
		const outcome = target.setEnchantment(book.id, action.level, enchantSettings.maxPerItem);
		if (outcome === "max") return fail(player, `§cThis item can't have more than ${enchantSettings.maxPerItem} custom enchantments.`);
		if (outcome === "conflict") return fail(player, `§c${EnchantmentSystem.get(book.id).name} §7can't be combined with §c${EnchantmentSystem.get(target.getLastConflict().existing).name}§7.`);
		if (outcome !== "ok") return;
		container.setItem(action.book.slot, undefined);
		container.setItem(handSlot, item);
	}
	if (!isCreative(player)) player.addLevels(-action.cost);
	CTsAPI.utils.playSound(player, "random.anvil_use", { volume: 0.6 });
	system.run(() => player.isValid && openAnvil(player).catch(() => {}));
}

export async function openGrindstone(player) {
	const container = player.getComponent("inventory")?.container;
	const handSlot = player.selectedSlotIndex;
	const held = container?.getItem(handSlot);
	if (!EnchantmentSystem.canHold(held)) return fail(player, "§7Hold an item with custom enchantments.");
	const current = [...new EnchantmentSystem(held).getEnchantments()];
	if (!current.length) return fail(player, "§7This item has no custom enchantments.");
	const xpFor = (id, level) => (enchantSettings.grindstoneXp ? level * 3 * ((EnchantmentSystem.get(id)?.rarity ?? 0) + 1) : 0);
	const rows = [{ line: "§7Pick a custom enchantment to remove it from the item in your hand." }, { header: "Enchantments" }];
	for (const [id, level] of current) rows.push({ card: enchantCard(id, level, { icons: xpFor(id, level) ? 2 : 0, top: xpFor(id, level) ? `§a+${xpFor(id, level)}` : "", bottom: "§7remove" }), id });
	if (current.length > 1) {
		const total = current.reduce((sum, [id, level]) => sum + xpFor(id, level), 0);
		rows.push({ divider: true });
		rows.push({ card: { icon: "textures/ui/icon_trash", accent: 6, icons: total ? 2 : 0, runes: 2, name: "§cRemove all", sub: `§7Removes all ${current.length} custom enchantments`, top: total ? `§a+${total}` : "", bottom: "" }, id: "*" });
	}
	const result = await showTabbed(player, { cards: true, title: "Grindstone", tabs: [], tab: -1, left: fit(itemName(held), 150), right: `§a${player.level} lvl`, rows });
	if (result?.type !== "row" || !player.isValid) return;
	const item = container.getItem(handSlot);
	if (!item || item.typeId !== held.typeId) return;
	const enchants = new EnchantmentSystem(item);
	let xp = 0;
	for (const [id, level] of [...enchants.getEnchantments()]) {
		if (result.id !== "*" && result.id !== id) continue;
		xp += xpFor(id, level);
		enchants.removeEnchantment(id);
	}
	container.setItem(handSlot, item);
	if (xp) player.addExperience(xp);
	CTsAPI.utils.playSound(player, "block.grindstone.use", { volume: 0.8 });
	system.run(() => player.isValid && new EnchantmentSystem(container.getItem(handSlot)).getEnchantments().size && openGrindstone(player).catch(() => {}));
}

const slug = (text) =>
	String(text)
		.toLowerCase()
		.replace(/§./g, "")
		.replace(/[^a-z0-9]+/g, "_")
		.replace(/^_|_$/g, "");

function definitionFields(form, opts, definition) {
	form.add("enabled", (f) => f.toggle("Enabled", { defaultValue: definition.enabled !== false }));
	form.add("name", (f) => f.textField("Name", "Name", opts({ defaultValue: definition.name ?? "" })));
	form.add("maxLevel", (f) => f.slider("Max Level", 1, 10, { valueStep: 1, defaultValue: definition.maxLevel ?? 1 }));
	form.add("rarity", (f) => f.dropdown("Rarity (how often the enchanting table offers it)", rarities.map((r) => r.name), { defaultValueIndex: definition.rarity ?? 1 }));
	form.add("description", (f) => f.textField("Description", "What it does", opts({ defaultValue: definition.description ?? "" })));
	form.add("conflicts", (f) => f.textField("Can't be combined with (ids, comma separated)", "e.g. frost_aspect", opts({ defaultValue: (definition.conflicts ?? []).join(", ") })));
	form.label(`§8Ids: ${EnchantmentSystem.ids().join(", ")}`);
	form.header("Items");
	for (const [group, info] of Object.entries(itemGroups)) form.add(`group:${group}`, (f) => f.toggle(info.label, { defaultValue: (definition.applicable ?? []).includes(group) }));
}

function paramFields(form, opts, template, params) {
	form.header(`Effect: ${template.label}`);
	for (const param of template.params) {
		const value = params[param.key] ?? param.default;
		const id = `param:${param.key}`;
		if (param.type === "choice") form.add(id, (f) => f.dropdown(param.label, param.labels ?? param.options, { defaultValueIndex: Math.max(0, param.options.indexOf(value)) }));
		else if (param.type === "effect") form.add(id, (f) => f.dropdown(param.label, effectIds.map((e) => CTsAPI.utils.formatIdToText(e)), { defaultValueIndex: Math.max(0, effectIds.indexOf(value)) }));
		else if (param.type === "slider") form.add(id, (f) => f.slider(param.label, param.min, param.max, { valueStep: param.step, defaultValue: Number(value) }));
		else form.add(id, (f) => f.textField(param.label, "", opts({ defaultValue: String(value ?? "") })));
	}
}

function readFields(values, template) {
	const data = {
		enabled: values.enabled === true,
		name: String(values.name ?? "").trim(),
		maxLevel: Number(values.maxLevel) || 1,
		rarity: Number(values.rarity) || 0,
		description: String(values.description ?? "").trim(),
		conflicts: String(values.conflicts ?? "")
			.split(",")
			.map((id) => id.trim())
			.filter(Boolean),
		applicable: Object.keys(itemGroups).filter((group) => values[`group:${group}`] === true),
	};
	if (!template) return { data };
	const params = {};
	for (const param of template.params) {
		const value = values[`param:${param.key}`];
		params[param.key] = param.type === "choice" ? param.options[Number(value) || 0] : param.type === "effect" ? effectIds[Number(value) || 0] : param.type === "slider" ? Number(value) : String(value ?? "").trim();
	}
	return { data, params };
}

async function editEnchant(player, id) {
	const definition = EnchantmentSystem.get(id);
	if (!definition) return;
	const template = definition.template ? templates[definition.template] : undefined;
	const values = await showInput(player, definition.name, (form, opts) => {
		form.label(`§7Id: §f${id}   §7${definition.builtIn ? "Built-in" : "Custom"}`);
		definitionFields(form, opts, definition);
		if (template) paramFields(form, opts, template, definition.params ?? {});
		form.divider();
		form.add("reset", (f) => f.toggle(definition.builtIn ? "§cReset to default" : "§cDelete this enchantment", { defaultValue: false }));
	});
	if (!values || !player.isValid) return;
	if (values.reset === true) {
		if (definition.builtIn) EnchantmentSystem.resetOverride(id);
		else EnchantmentSystem.deleteCustom(id);
		CTsAPI.msg.sendSuccessMessage(player, definition.builtIn ? `§7${definition.name} §7was reset.` : `§7${definition.name} §7was deleted. Items keep it but it does nothing.`);
		return;
	}
	const { data, params } = readFields(values, template);
	if (!data.name) data.name = definition.name;
	if (!data.applicable.length) data.applicable = definition.applicable;
	EnchantmentSystem.override(id, data);
	if (params) {
		EnchantmentSystem.config().custom[id].params = params;
		EnchantmentSystem.saveConfig();
	}
	CTsAPI.msg.sendSuccessMessage(player, `§7Saved §f${data.name}§7.`);
}

async function createEnchant(player, templateId) {
	const template = templates[templateId];
	const defaults = { enabled: true, name: "", maxLevel: 3, rarity: 1, description: template.description, conflicts: [], applicable: ["sword"] };
	const values = await showInput(
		player,
		`New: ${template.label}`,
		(form, opts) => {
			form.label(`§7${template.description}`);
			definitionFields(form, opts, defaults);
			paramFields(form, opts, template, {});
		},
		"Create",
	);
	if (!values || !player.isValid) return;
	const { data, params } = readFields(values, template);
	if (!data.name) return fail(player, "§cGive the enchantment a name.");
	if (!data.applicable.length) return fail(player, "§cPick at least one item type.");
	let id = slug(data.name) || "enchant";
	while (EnchantmentSystem.get(id)) id += "_";
	EnchantmentSystem.createCustom(id, { template: templateId, params, ...data });
	CTsAPI.msg.sendSuccessMessage(player, `§7Created §f${data.name} §7(${id}).`);
}

async function giveBook(player, id) {
	const definition = EnchantmentSystem.get(id);
	const values = await showInput(player, `Give ${definition.name}`, (form) => form.add("level", (f) => f.slider("Level", 1, definition.maxLevel, { valueStep: 1, defaultValue: definition.maxLevel })), "Give");
	if (!values || !player.isValid) return;
	CTsAPI.utils.addItem(player, EnchantmentSystem.createBook(id, Number(values.level) || 1));
}

export async function openManager(player, tab = 0) {
	if (!hasAccess(player)) return CTsAPI.msg.sendErrorMessage(player, "§cOnly admins can manage enchantments.");
	const rows = [];
	const ids = EnchantmentSystem.ids();
	if (tab === 0 || tab === 2) {
		const on = ids.filter((id) => EnchantmentSystem.active(id)).length;
		rows.push({ cols: [tab === 0 ? "§7Pick one to edit, turn on/off or delete" : "§7Pick one to get a book of it", "", `§a${on} §7on`, `§c${ids.length - on} §7off`] });
		for (const id of ids) {
			const definition = EnchantmentSystem.get(id);
			const rarity = rarities[definition.rarity];
			rows.push({
				card: enchantCard(id, 1, {
					icon: iconOf(id),
					name: `${definition.enabled ? rarity?.color ?? "§f" : "§8"}${definition.name}`,
					sub: definition.enabled ? `${definition.builtIn ? "" : "Custom - "}${definition.description}` : `§8Turned off - ${definition.description}`,
					top: `§7MAX §f${EnchantmentSystem.toRoman(definition.maxLevel)}`,
					bottom: tab === 2 ? "§7give" : definition.enabled ? "§aON" : "§cOFF",
				}),
				id,
			});
		}
	} else {
		rows.push({ line: "§7New enchantments are made from these effect types. You can change everything later in the Enchants tab." });
		for (const [templateId, template] of Object.entries(templates)) {
			rows.push({ card: { icon: template.icon, accent: 5, runes: runesOf(templateId), name: nameText(`§f${template.label}`), sub: `§7${template.description}`, top: "§a+", bottom: "§7create" }, id: templateId });
		}
	}
	const result = await showTabbed(player, { cards: true, title: "Custom Enchants", tabs: ["Enchants", "Create", "Give Book"], tab, left: ["Enchants", "Create", "Give Book"][tab], right: `${ids.length} total`, rows });
	if (!result || result.type === "closed" || !player.isValid) return;
	if (result.type === "tab") return openManager(player, result.index > 2 ? tab : result.index);
	if (result.type === "row" && result.id) {
		if (tab === 0) await editEnchant(player, result.id);
		else if (tab === 1) await createEnchant(player, result.id);
		else await giveBook(player, result.id);
	}
	if (player.isValid) return openManager(player, tab);
}

system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
	customCommandRegistry.registerCommand(
		{
			name: "es:enchants",
			description: "Edit, create, turn on or off custom enchantments (admins).",
			permissionLevel: CommandPermissionLevel.Any,
			cheatsRequired: false,
		},
		(origin) => {
			const player = origin.sourceEntity;
			if (player?.typeId !== "minecraft:player") return;
			system.run(() => openManager(player).catch((e) => console.warn(`[Custom Enchants] ${e}`)));
		},
	);
});

const openedAt = new Map();

export const arcaneTableId = "es:arcane_enchanting_table";

function openerFor(player, block, itemStack) {
	if (!block) return undefined;
	const typeId = block.typeId;
	if (typeId === arcaneTableId && !player.isSneaking) {
		if (itemStack?.typeId === "minecraft:book") return () => openTable(player, block);
		return () => fail(player, "§7Hold a book and use the table to get custom enchanted books.");
	}
	if (!player.isSneaking || !itemStack) return undefined;
	if (/anvil$/.test(typeId) && (EnchantmentSystem.canHold(itemStack) || itemStack.typeId === bookId)) return () => openAnvil(player);
	if (typeId === "minecraft:grindstone" && EnchantmentSystem.canHold(itemStack)) return () => openGrindstone(player);
	return undefined;
}

function launch(player, open) {
	if ((openedAt.get(player.id) ?? -10) >= system.currentTick - 5) return;
	openedAt.set(player.id, system.currentTick);
	system.run(() => {
		Promise.resolve()
			.then(open)
			.catch((e) => console.warn(`[Custom Enchants] ${e}`));
	});
}

export function interactBlock(event) {
	const open = openerFor(event.player, event.block, event.itemStack);
	if (!open) return false;
	event.cancel = true;
	if (event.isFirstEvent) launch(event.player, open);
	return true;
}

export function interceptItemUse(event) {
	const player = event.source;
	if (!player?.isSneaking || !event.itemStack) return false;
	let block;
	try {
		block = player.getBlockFromViewDirection({ maxDistance: 6 })?.block;
	} catch (e) {
		return false;
	}
	const open = openerFor(player, block, event.itemStack);
	if (!open) return false;
	event.cancel = true;
	launch(player, open);
	return true;
}
