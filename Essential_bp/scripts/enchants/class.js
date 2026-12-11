import { EnchantmentTypes, ItemStack, world } from "@minecraft/server";
import { templates } from "./templates.js";

const itemKey = "es:enchantments";
const bookKey = "es:book";
const configKey = "es:enchantConfig";
const loreMarker = "§e§n§c§r";
const glintKey = "es:glint";
const baseNameKey = "es:baseName";
const nameKey = "es:nameTag";
export const bookId = "es:enchanted_book";

const tagged = (item, tag) => {
	try {
		return item.hasTag(tag);
	} catch (e) {
		return false;
	}
};
const ends = (item, suffix) => item.typeId.endsWith(suffix);

export const itemGroups = {
	helmet: { label: "Helmets", test: (item) => ends(item, "_helmet") },
	chestplate: { label: "Chestplates", test: (item) => ends(item, "_chestplate") },
	leggings: { label: "Leggings", test: (item) => ends(item, "_leggings") },
	boots: { label: "Boots", test: (item) => ends(item, "_boots") },
	elytra: { label: "Elytra", test: (item) => item.typeId === "minecraft:elytra" },
	sword: { label: "Swords", test: (item) => tagged(item, "minecraft:is_sword") || ends(item, "_sword") },
	axe: { label: "Axes", test: (item) => tagged(item, "minecraft:is_axe") || ends(item, "_axe") },
	pickaxe: { label: "Pickaxes", test: (item) => tagged(item, "minecraft:is_pickaxe") || ends(item, "_pickaxe") },
	shovel: { label: "Shovels", test: (item) => tagged(item, "minecraft:is_shovel") || ends(item, "_shovel") },
	hoe: { label: "Hoes", test: (item) => tagged(item, "minecraft:is_hoe") || ends(item, "_hoe") },
	spear: { label: "Spears", test: (item) => ends(item, "_spear") },
	mace: { label: "Maces", test: (item) => item.typeId === "minecraft:mace" },
	trident: { label: "Tridents", test: (item) => item.typeId === "minecraft:trident" },
	bow: { label: "Bows", test: (item) => item.typeId === "minecraft:bow" },
	crossbow: { label: "Crossbows", test: (item) => item.typeId === "minecraft:crossbow" },
	shield: { label: "Shields", test: (item) => item.typeId === "minecraft:shield" },
	shears: { label: "Shears", test: (item) => item.typeId === "minecraft:shears" },
	fishing_rod: { label: "Fishing Rods", test: (item) => item.typeId === "minecraft:fishing_rod" },
	any: { label: "Any Item", test: () => true },
};

export const rarities = [
	{ name: "Common", weight: 10, color: "§f" },
	{ name: "Uncommon", weight: 5, color: "§e" },
	{ name: "Rare", weight: 2, color: "§b" },
	{ name: "Very Rare", weight: 1, color: "§d" },
];

const editable = ["enabled", "name", "maxLevel", "rarity", "applicable", "conflicts", "description"];

class EnchantmentSystem {
	static maxSlots = 3;

	static registry = {};

	static _config;
	static _merged = new Map();

	static registerEnchantment(id, config) {
		this.registry[id] = {
			id,
			builtIn: true,
			name: config.name || id,
			maxLevel: Math.max(1, Math.min(10, config.maxLevel || 1)),
			applicable: config.applicable || [],
			conflicts: config.conflicts || [],
			rarity: config.rarity ?? 1,
			description: config.description || "",
			enabled: config.enabled ?? true,
			hooks: Object.fromEntries(Object.entries(config).filter(([key, value]) => key.startsWith("on") && typeof value === "function")),
			flags: config.flags || {},
		};
		this._merged.clear();
	}

	static config() {
		if (!this._config) {
			try {
				const raw = world.getDynamicProperty(configKey);
				this._config = typeof raw === "string" ? JSON.parse(raw) : { overrides: {}, custom: {} };
			} catch (e) {
				this._config = { overrides: {}, custom: {} };
			}
			this._config.overrides ??= {};
			this._config.custom ??= {};
		}
		return this._config;
	}

	static saveConfig() {
		world.setDynamicProperty(configKey, JSON.stringify(this.config()));
		this._merged.clear();
	}

	static get(id) {
		if (this._merged.has(id)) return this._merged.get(id);
		let definition;
		const config = this.config();
		const base = this.registry[id];
		if (base) {
			definition = { ...base, ...pick(config.overrides[id] ?? {}) };
		} else if (config.custom[id]) {
			const custom = config.custom[id];
			const template = templates[custom.template];
			if (template) {
				definition = {
					id,
					builtIn: false,
					template: custom.template,
					params: custom.params ?? {},
					conflicts: [],
					rarity: 1,
					enabled: true,
					...pick(custom),
					hooks: template.build(custom.params ?? {}),
					flags: {},
				};
			}
		}
		if (definition) definition.maxLevel = Math.max(1, Math.min(10, Number(definition.maxLevel) || 1));
		this._merged.set(id, definition);
		return definition;
	}

	static ids() {
		return [...new Set([...Object.keys(this.registry), ...Object.keys(this.config().custom)])].filter((id) => this.get(id));
	}

	static active(id) {
		return this.get(id)?.enabled === true;
	}

	static fits(id, item) {
		const definition = this.get(id);
		return !!definition && definition.applicable.some((group) => itemGroups[group]?.test(item));
	}

	static getCompatibleEnchantments(item) {
		if (!item) return [];
		return this.ids().filter((id) => this.active(id) && this.fits(id, item));
	}

	static override(id, values) {
		const config = this.config();
		if (config.custom[id]) Object.assign(config.custom[id], pick(values));
		else config.overrides[id] = { ...(config.overrides[id] ?? {}), ...pick(values) };
		this.saveConfig();
	}

	static resetOverride(id) {
		delete this.config().overrides[id];
		this.saveConfig();
	}

	static createCustom(id, data) {
		this.config().custom[id] = data;
		this.saveConfig();
	}

	static deleteCustom(id) {
		delete this.config().custom[id];
		this.saveConfig();
	}

	static canHold(item) {
		return !!item && item.maxAmount === 1 && item.typeId !== bookId;
	}

	constructor(item) {
		this.item = item;
		this.lastConflict = null;
		this.loadEnchantments();
	}

	loadEnchantments() {
		let data = {};
		try {
			const raw = this.item?.getDynamicProperty(itemKey);
			if (typeof raw === "string") data = JSON.parse(raw);
		} catch (e) {}
		this._enchantments = new Map(Object.entries(data).filter(([id, level]) => EnchantmentSystem.get(id) && level > 0));
		return this._enchantments;
	}

	saveEnchantments() {
		const data = Object.fromEntries(this._enchantments);
		this.item.setDynamicProperty(itemKey, this._enchantments.size ? JSON.stringify(data) : undefined);
		EnchantmentSystem.updateEnchantmentLore(this.item);
	}

	static glintState(item) {
		const enchantable = item?.getComponent("minecraft:enchantable");
		if (!enchantable) return { enchantable };
		const wanted = item.getDynamicProperty(itemKey) !== undefined;
		const added = item.getDynamicProperty(glintKey) === true;
		let vanilla = [];
		try {
			vanilla = enchantable.getEnchantments();
		} catch (e) {}
		return { enchantable, wanted, added, vanilla };
	}

	static needsGlintUpdate(item) {
		const { enchantable, wanted, added, vanilla } = this.glintState(item);
		if (!enchantable) return false;
		if (wanted) {
			if (added || vanilla.length) return false;
			try {
				const type = EnchantmentTypes.get("minecraft:unbreaking");
				return !!type && enchantable.canAddEnchantment({ type, level: 1 });
			} catch (e) {
				return false;
			}
		}
		return added;
	}

	static updateGlint(item) {
		const { enchantable, wanted, added, vanilla } = this.glintState(item);
		if (!enchantable) return;
		try {
			if (wanted && !added && !vanilla.length) {
				const enchantment = { type: EnchantmentTypes.get("minecraft:unbreaking"), level: 1 };
				if (enchantment.type && enchantable.canAddEnchantment(enchantment)) {
					enchantable.addEnchantment(enchantment);
					item.setDynamicProperty(glintKey, true);
				}
			} else if (!wanted && added) {
				const unbreaking = enchantable.getEnchantment("minecraft:unbreaking");
				if (unbreaking?.level === 1) enchantable.removeEnchantment("minecraft:unbreaking");
				item.setDynamicProperty(glintKey, undefined);
			}
		} catch (e) {}
	}

	getEnchantments() {
		return new Map(this._enchantments);
	}

	activeEnchantments() {
		return [...this._enchantments].filter(([id]) => EnchantmentSystem.active(id));
	}

	hasEnchantment(id) {
		return this._enchantments.has(id);
	}

	getLevel(id) {
		return this._enchantments.get(id) ?? 0;
	}

	findConflict(id) {
		const definition = EnchantmentSystem.get(id);
		for (const [other] of this._enchantments) {
			if (other === id) continue;
			if (definition?.conflicts.includes(other) || EnchantmentSystem.get(other)?.conflicts.includes(id)) return other;
		}
		return undefined;
	}

	setEnchantment(id, level, maxSlots = EnchantmentSystem.maxSlots) {
		const definition = EnchantmentSystem.get(id);
		if (!definition) return "unknown";
		if (!this._enchantments.has(id) && this._enchantments.size >= maxSlots) return "max";
		const conflict = this.findConflict(id);
		if (conflict) {
			this.lastConflict = { new: id, existing: conflict };
			return "conflict";
		}
		this._enchantments.set(id, Math.max(1, Math.min(level, definition.maxLevel)));
		this.saveEnchantments();
		definition.hooks.onApply?.({ item: this.item, level });
		return "ok";
	}

	addEnchantment(id, level = 1, maxSlots) {
		return this.setEnchantment(id, this.getLevel(id) + level, maxSlots) === "ok";
	}

	removeEnchantment(id) {
		if (!this._enchantments.delete(id)) return false;
		this.saveEnchantments();
		EnchantmentSystem.get(id)?.hooks.onRemove?.({ item: this.item });
		return true;
	}

	clearEnchantments() {
		for (const id of [...this._enchantments.keys()]) this.removeEnchantment(id);
	}

	getLastConflict() {
		return this.lastConflict;
	}

	static label(id, level) {
		const definition = this.get(id);
		if (!definition) return id;
		const color = definition.enabled ? rarities[definition.rarity]?.color ?? "§7" : "§8";
		return `${color}${definition.name}${definition.maxLevel > 1 || level > 1 ? ` ${this.toRoman(level)}` : ""}`;
	}

	static enchantText(item) {
		const lines = [];
		let nameTag;
		if (item.typeId === bookId) {
			const book = this.readBook(item);
			if (book) {
				nameTag = `§rEnchanted Book\n${this.label(book.id, book.level)}`;
				const description = this.get(book.id)?.description;
				for (const line of wrapText(description, 36)) lines.push(`${loreMarker}§8${line}`);
			}
		} else {
			const labels = [...new EnchantmentSystem(item).getEnchantments()].map(([id, level]) => this.label(id, level));
			if (labels.length) nameTag = `§r§b${this.baseName(item) ?? defaultName(item)}§r\n${labels.map((label) => `§r${label}`).join("\n")}`;
		}
		return { nameTag, lines };
	}

	static baseName(item) {
		const generated = item.getDynamicProperty(nameKey);
		if (item.nameTag && item.nameTag !== generated) return item.nameTag;
		const base = item.getDynamicProperty(baseNameKey);
		return typeof base === "string" ? base : undefined;
	}

	static updateEnchantmentLore(item) {
		if (!item) return item;
		const { nameTag, lines } = this.enchantText(item);
		const lore = item.getLore().filter((line) => !line.startsWith(loreMarker));
		item.setLore([...lines, ...lore]);
		if (item.typeId === bookId) {
			if (nameTag) item.nameTag = nameTag;
			return item;
		}
		const base = this.baseName(item);
		if (nameTag) {
			item.setDynamicProperty(baseNameKey, base);
			item.setDynamicProperty(nameKey, nameTag);
			item.nameTag = nameTag;
		} else if (item.getDynamicProperty(nameKey) !== undefined) {
			item.nameTag = base;
			item.setDynamicProperty(baseNameKey, undefined);
			item.setDynamicProperty(nameKey, undefined);
		}
		this.updateGlint(item);
		return item;
	}

	static isOutdated(item) {
		if (!item || (item.typeId !== bookId && !this.canHold(item))) return false;
		const { nameTag, lines } = this.enchantText(item);
		if (nameTag && item.nameTag !== nameTag) return true;
		if (!nameTag && item.typeId !== bookId && item.getDynamicProperty(nameKey) !== undefined) return true;
		if (item.typeId !== bookId && this.needsGlintUpdate(item)) return true;
		const current = item.getLore().filter((line) => line.startsWith(loreMarker));
		return current.length !== lines.length || current.some((line, i) => line !== lines[i]);
	}

	static createBook(id, level) {
		const book = new ItemStack(bookId, 1);
		book.setDynamicProperty(bookKey, JSON.stringify({ id, level }));
		return this.updateEnchantmentLore(book);
	}

	static readBook(item) {
		if (item?.typeId !== bookId) return undefined;
		try {
			const data = JSON.parse(String(item.getDynamicProperty(bookKey) ?? ""));
			return this.get(data.id) ? { id: data.id, level: Math.max(1, Number(data.level) || 1) } : undefined;
		} catch (e) {
			return undefined;
		}
	}

	static toRoman(num) {
		const numerals = [
			[10, "X"],
			[9, "IX"],
			[5, "V"],
			[4, "IV"],
			[1, "I"],
		];
		let result = "";
		for (const [value, symbol] of numerals) {
			while (num >= value) {
				result += symbol;
				num -= value;
			}
		}
		return result;
	}
}

function defaultName(item) {
	try {
		return CTsAPI.utils.formatIdToText(item.typeId);
	} catch (e) {
		return item.typeId
			.replace(/^.*:/, "")
			.split("_")
			.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
			.join(" ");
	}
}

function wrapText(text, width) {
	const lines = [];
	let line = "";
	for (const word of String(text ?? "").split(/\s+/).filter(Boolean)) {
		if (line && line.length + 1 + word.length > width) {
			lines.push(line);
			line = word;
		} else line = line ? `${line} ${word}` : word;
	}
	if (line) lines.push(line);
	return lines;
}

function pick(values) {
	return Object.fromEntries(Object.entries(values).filter(([key]) => editable.includes(key)));
}

export { EnchantmentSystem };
