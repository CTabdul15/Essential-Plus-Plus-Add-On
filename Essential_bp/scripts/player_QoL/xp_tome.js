import { EquipmentSlot, system } from "@minecraft/server";
import { Module, moduleManager } from "../mainCore.js";

const tomeId = "es:xp_tome";
const storedKey = "es:xp";

/** XP points needed to go from a level to the next one. */
const pointsForLevel = (level) => (level >= 30 ? 9 * level - 158 : level >= 15 ? 5 * level - 38 : 2 * level + 7);

function levelsFor(points) {
	let level = 0;
	let rest = points;
	while (rest >= pointsForLevel(level)) {
		rest -= pointsForLevel(level);
		level++;
	}
	return level;
}

function storedOf(item) {
	const value = item?.getDynamicProperty(storedKey);
	return typeof value === "number" && value > 0 ? value : 0;
}

function describe(item, points) {
	item.setDynamicProperty(storedKey, points > 0 ? points : undefined);
	item.setLore([
		points > 0 ? `§7Stored: §a${points.toLocaleString("en-US")} XP §7(${levelsFor(points)} levels)` : "§7Empty",
		"",
		"§8Use: store all your XP",
		"§8Sneak + use: take it back",
	]);
}

class XpTomeModule extends Module {
	constructor() {
		super(
			"Tome of Experience",
			"A craftable book that stores your XP.",
			"Craft a Tome of Experience (book, lapis and gold). Use it to store all your XP in it, sneak and use it to get the XP back. The XP stays in the book, so you can keep it safe or give it to someone else.",
			false,
			"textures/items/xp_tome/xp_tome",
		);
		this.settings = {};
		this.isEnabled = true;
	}

	use(player) {
		const equippable = player.getComponent("equippable");
		const slot = [EquipmentSlot.Mainhand, EquipmentSlot.Offhand].find((entry) => equippable?.getEquipment(entry)?.typeId === tomeId);
		if (!slot) return;
		const item = equippable.getEquipment(slot);
		const stored = storedOf(item);
		if (player.isSneaking) {
			if (!stored) return CTsAPI.utils.actionBar(player, "§7This tome is empty.");
			const added = CTsAPI.utils.addExperience(player, stored);
			describe(item, stored - added);
			equippable.setEquipment(slot, item);
			CTsAPI.utils.playSound(player, "random.levelup", { volume: 0.6, pitch: 1.2 });
			return CTsAPI.utils.actionBar(player, `§aTook back §f${added.toLocaleString("en-US")} XP§a.`);
		}
		const total = player.getTotalXp();
		if (total <= 0) return CTsAPI.utils.actionBar(player, "§7You have no XP to store.");
		describe(item, stored + total);
		equippable.setEquipment(slot, item);
		player.resetLevel();
		const left = player.getTotalXp();
		if (left > 0) CTsAPI.utils.addExperience(player, -left);
		CTsAPI.utils.playSound(player, "random.orb", { volume: 0.7, pitch: 0.8 });
		CTsAPI.utils.actionBar(player, `§aStored §f${total.toLocaleString("en-US")} XP§a. §7The tome now holds ${(stored + total).toLocaleString("en-US")} XP.`);
	}
}

const xpTomeModule = new XpTomeModule();
moduleManager.registerModule(xpTomeModule);

system.beforeEvents.startup.subscribe(({ itemComponentRegistry }) => {
	itemComponentRegistry.registerCustomComponent("es:xp_tome", {
		onUse: ({ source }) => {
			if (source?.typeId !== "minecraft:player") return;
			system.run(() => {
				if (!xpTomeModule.isEnabled) return CTsAPI.msg.sendErrorMessage(source, "§cThe Tome of Experience module is currently disabled.");
				try {
					xpTomeModule.use(source);
				} catch (e) {
					console.warn(`[Tome of Experience] ${e}`);
				}
			});
		},
	});
});
