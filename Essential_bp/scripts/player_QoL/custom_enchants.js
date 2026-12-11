import { Module, moduleManager } from "../mainCore.js";
import "../enchants/builtins.js";
import { enchantState } from "../enchants/events.js";
import { enchantSettings, interactBlock, interceptItemUse } from "../enchants/ui.js";

class CustomEnchantsModule extends Module {
	constructor() {
		super(
			"Custom Enchants",
			"New enchantments like Double Jump, Sweeping Edge, Lifesteal and Soulbound, on enchanted books.",
			"Use an Arcane Enchanting Table (crafted like an enchanting table, with crying obsidian) with a book to get custom enchanted books. Sneak and use an anvil with an item to apply them, or with a book to combine two. Sneak and use a grindstone to remove them. Admins can edit, create, turn on or off every enchantment with /es:enchants.",
			false,
			"textures/items/book_enchanted",
		);
		this.settings = {
			anvilCost: { type: "slider", label: "Anvil XP Levels per Level", tooltip: "Applying a book costs this many XP levels times the enchantment level. 0 makes it free.", min: 0, max: 10, step: 1 },
			maxPerItem: { type: "slider", label: "Max Enchantments per Item", tooltip: "How many different custom enchantments one item can have.", min: 1, max: 10, step: 1 },
			grindstoneXp: { type: "toggle", label: "Grindstone Gives XP", tooltip: "Removing a custom enchantment with a grindstone gives some XP back." },
		};
		this.interactPriority = 5;
		this.itemUsePriority = 5;
	}

	get isEnabled() {
		return enchantState.enabled;
	}
	set isEnabled(value) {
		enchantState.enabled = value === true;
	}

	get anvilCost() {
		return enchantSettings.anvilCost;
	}
	set anvilCost(value) {
		enchantSettings.anvilCost = Math.max(0, Number(value) || 0);
	}

	get maxPerItem() {
		return enchantSettings.maxPerItem;
	}
	set maxPerItem(value) {
		enchantSettings.maxPerItem = Math.max(1, Number(value) || 1);
	}

	get grindstoneXp() {
		return enchantSettings.grindstoneXp;
	}
	set grindstoneXp(value) {
		enchantSettings.grindstoneXp = value !== false;
	}

	onPlayerInteract(event) {
		interactBlock(event);
	}

	onItemUse(event) {
		interceptItemUse(event);
	}
}

moduleManager.registerModule(new CustomEnchantsModule());
